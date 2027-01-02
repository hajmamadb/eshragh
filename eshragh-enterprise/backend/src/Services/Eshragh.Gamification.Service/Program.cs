using System.Collections.Concurrent;
using System.Text.Json;
using Eshragh.BuildingBlocks.Contracts.Common;
using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Eshragh.BuildingBlocks.Infrastructure.Observability;
using Eshragh.BuildingBlocks.Infrastructure.Persistence;
using Eshragh.BuildingBlocks.Infrastructure.Security;
using Eshragh.Gamification.Service.Data;
using Eshragh.Gamification.Service.Endpoints;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://localhost:5105");

var storageOptions = builder.Configuration.GetSection(StorageOptions.SectionName).Get<StorageOptions>() ?? new StorageOptions();
var outboxOptions = builder.Services.AddEshraghOutboxRelay<GamificationDbContext>(builder.Configuration, storageOptions.IsPostgresEnabled);
ProductionStartupGuard.EnforceOrThrow(builder.Environment, storageOptions, outboxOptions, requireDatabase: true);

if (storageOptions.IsPostgresEnabled)
{
    builder.Services.AddDbContext<GamificationDbContext>(o => o.UseNpgsql(storageOptions.PostgresConnectionString));
}
builder.Services.AddEshraghAuth(builder.Configuration, builder.Environment, useHttpSessionValidator: true);
builder.AddEshraghObservability("Eshragh.Gamification.Service");

var app = builder.Build();
app.UseEshraghCorrelationId();
app.UseEshraghAuth();
app.MapOutboxDiagnostics<GamificationDbContext>();

var ledger = new ConcurrentDictionary<string, PointLedgerDto>();
var processedKeys = new ConcurrentDictionary<string, bool>();

var seedRows = new[]
{
    new PointLedgerDto("led-1", "usr-09112713098", "FirstActivityRegistered", 20, "active", "ثبت اولین کارت فعالیت", "card-101", DateTimeOffset.UtcNow.AddDays(-3)),
    new PointLedgerDto("led-2", "usr-09112713098", "TitleVerified", 10, "active", "تأیید عنوان فعالیت توسط کارشناس", "card-101", DateTimeOffset.UtcNow.AddDays(-1)),
    new PointLedgerDto("led-3", "usr-09112713098", "ProfileCompleted", 10, "active", "تکمیل پروفایل کاربری", null, DateTimeOffset.UtcNow.AddDays(-6)),
    new PointLedgerDto("led-4", "usr-09112713098", "UserRegistered", 5, "active", "ثبت‌نام در سامانه اشراق", null, DateTimeOffset.UtcNow.AddDays(-10)),
};
foreach (var row in seedRows) ledger[row.Id] = row;
processedKeys["Onboarding::FirstActivityRegistered::usr-09112713098"] = true;
processedKeys["Onboarding::ProfileCompleted::usr-09112713098"] = true;
processedKeys["Onboarding::UserRegistered::usr-09112713098"] = true;

app.MapGet("/health/live", () => Results.Ok(new { status = "healthy", service = "Eshragh.Gamification.Service" }));
app.MapEshraghReadyHealth<GamificationDbContext>(storageOptions, outboxOptions);

app.MapPost("/internal/events", async (InternalEventEnvelope envelope, HttpContext ctx) =>
{
    if (!OutboxRelayExtensions.ValidateInternalEventKey(ctx, outboxOptions))
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "کلید رویداد داخلی نامعتبر است.", 403, ctx.TraceIdentifier), statusCode: 403);

    var db = ctx.RequestServices.GetService<GamificationDbContext>();
    if (db is null)
        return Results.Ok(new { ok = true, mode = "in-memory", handled = false });

    const string consumerName = "Gamification";
    if (await db.InboxMessages.AnyAsync(m => m.ConsumerName == consumerName && m.IdempotencyKey == envelope.IdempotencyKey))
        return Results.Ok(new { ok = true, deduplicated = true });

    var now = DateTimeOffset.UtcNow;
    using var payload = JsonDocument.Parse(string.IsNullOrWhiteSpace(envelope.PayloadJson) ? "{}" : envelope.PayloadJson);
    var root = payload.RootElement;

    async Task AwardIfNewAsync(string userId, string eventType, int amount, string reason, string? sourceId, string key)
    {
        if (string.IsNullOrWhiteSpace(userId) || await db.ProcessedKeys.AnyAsync(k => k.IdempotencyKey == key))
            return;
        db.ProcessedKeys.Add(new ProcessedIdempotencyKeyEntity { IdempotencyKey = key, ProcessedAtUtc = now });
        db.PointLedger.Add(new PointLedgerEntity
        {
            Id = $"led-{Guid.NewGuid():N}"[..12],
            UserId = userId,
            EventType = eventType,
            PointType = "xp",
            Amount = amount,
            Status = "active",
            Reason = reason,
            SourceId = sourceId,
            IdempotencyKey = key,
            PayloadJson = envelope.PayloadJson,
            CreatedAtUtc = now,
            UpdatedAtUtc = now,
        });
    }

    switch (envelope.EventType)
    {
        case "UserRegistered":
        {
            var userId = root.TryGetProperty("UserId", out var el) ? el.GetString() ?? "" : "";
            await AwardIfNewAsync(userId, "UserRegistered", 5, "امتیاز ثبت‌نام در سامانه اشراق", null, $"Onboarding::UserRegistered::{userId}");
            break;
        }
        case "ProfileCompleted":
        {
            var userId = root.TryGetProperty("UserId", out var el) ? el.GetString() ?? "" : "";
            await AwardIfNewAsync(userId, "ProfileCompleted", 10, "امتیاز تکمیل پروفایل کاربری", null, $"Onboarding::ProfileCompleted::{userId}");
            break;
        }
        case "ActivityCardPublished":
        {
            var userId = root.TryGetProperty("UserId", out var uEl) ? uEl.GetString() ?? "" : "";
            var cardId = root.TryGetProperty("CardId", out var cEl) ? cEl.GetString() ?? "" : "";
            await AwardIfNewAsync(userId, "FirstActivityRegistered", 20, "امتیاز ثبت اولین فعالیت", cardId, $"Onboarding::FirstActivityRegistered::{userId}");
            break;
        }
        case "ActivityCardDeleted":
        {
            var userId = root.TryGetProperty("UserId", out var uEl) ? uEl.GetString() ?? "" : "";
            var cardId = root.TryGetProperty("CardId", out var cEl) ? cEl.GetString() ?? "" : "";
            var remaining = root.TryGetProperty("RemainingActiveCardsCount", out var rEl) && rEl.TryGetInt32(out var ri) ? ri : 1;
            var rows = await db.PointLedger.Where(l => l.UserId == userId && l.Status == "active" && l.Amount > 0).ToListAsync();
            foreach (var item in rows)
            {
                var matchCard = !string.IsNullOrWhiteSpace(cardId) && ((item.SourceId?.Contains(cardId) == true) || item.Reason.Contains(cardId));
                var matchFirst = remaining <= 0 && item.EventType == "FirstActivityRegistered";
                if (!matchCard && !matchFirst) continue;
                item.Status = "revoked";
                item.UpdatedAtUtc = now;
                if (matchFirst)
                {
                    var key = await db.ProcessedKeys.FirstOrDefaultAsync(k => k.IdempotencyKey == $"Onboarding::FirstActivityRegistered::{userId}");
                    if (key is not null) db.ProcessedKeys.Remove(key);
                }
            }
            break;
        }
        case "VerificationFieldDecided":
        {
            var decision = root.TryGetProperty("Decision", out var dEl) ? dEl.GetString() ?? "" : "";
            if (decision == "verified_by_human")
            {
                var userId = root.TryGetProperty("UserId", out var uEl) ? uEl.GetString() ?? "" : "";
                var caseId = root.TryGetProperty("CaseId", out var csEl) ? csEl.GetString() ?? "" : "";
                var fieldKey = root.TryGetProperty("FieldKey", out var fEl) ? fEl.GetString() ?? "" : "";
                await AwardIfNewAsync(userId, "VerificationItemApproved", 10, $"تأیید مؤلفه «{fieldKey}» توسط کارشناس انسانی", caseId, $"VerificationItemApproved::{caseId}::{fieldKey}");
            }
            break;
        }
        case "PerformanceEvaluated":
        {
            var userId = root.TryGetProperty("UserId", out var uEl) ? uEl.GetString() ?? "" : "";
            var caseId = root.TryGetProperty("CaseId", out var csEl) ? csEl.GetString() ?? "" : "";
            var evalId = root.TryGetProperty("EvaluationId", out var eEl) ? eEl.GetString() ?? "" : "";
            var grade = root.TryGetProperty("Grade", out var gEl) ? gEl.GetString() ?? "" : "";
            var bonus = grade switch { "A" => 50, "B" => 35, "C" => 20, _ => 0 };
            if (bonus > 0)
            {
                await AwardIfNewAsync(userId, "PerformanceEvaluated", bonus, $"پاداش ارزیابی رسمی عملکرد (سطح {grade})", caseId, $"PerformanceEvaluated::{caseId}::{evalId}");
            }
            break;
        }
    }

    db.InboxMessages.Add(new InboxMessageEntity
    {
        ConsumerName = consumerName,
        IdempotencyKey = envelope.IdempotencyKey,
        EventType = envelope.EventType,
        ReceivedAtUtc = now,
        ProcessedAtUtc = now,
    });
    await db.SaveChangesAsync();
    return Results.Ok(new { ok = true, handled = envelope.EventType });
});

var api = app.MapGroup("/api/v1/gamification");

api.MapGet("/ledger", async (string? status, HttpContext ctx) =>
{
    var isAdmin = ctx.User.IsAdminOrDeveloper();
    var currentUserId = ctx.User.GetUserId();

    var db = ctx.RequestServices.GetService<GamificationDbContext>();
    IEnumerable<PointLedgerDto> items;
    if (db is not null)
    {
        var query = db.PointLedger.AsNoTracking();
        if (!isAdmin) query = query.Where(l => l.UserId == currentUserId);
        var rows = await query.OrderByDescending(l => l.CreatedAtUtc).ToListAsync();
        items = rows.Select(l => new PointLedgerDto(l.Id, l.UserId, l.EventType, l.Amount, l.Status, l.Reason, l.SourceId, l.CreatedAtUtc));
    }
    else
    {
        items = ledger.Values
            .Where(l => isAdmin || l.UserId == currentUserId)
            .OrderByDescending(l => l.CreatedAt);
    }

    if (!string.IsNullOrWhiteSpace(status) && status != "all")
        items = items.Where(l => string.Equals(l.Status, status, StringComparison.OrdinalIgnoreCase));

    return Results.Ok(ApiOkResponse<object>.Success(new { entries = items.ToList() }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.Authenticated);

api.MapGet("/ledger/{userId}", async (string userId, string? sort, HttpContext ctx) =>
{
    if (!ctx.User.IsAdminOrDeveloper() && !string.Equals(userId, ctx.User.GetUserId(), StringComparison.Ordinal))
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه مشاهده امتیازات کاربر دیگر را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);

    var db = ctx.RequestServices.GetService<GamificationDbContext>();
    IEnumerable<PointLedgerDto> items;
    if (db is not null)
    {
        var rows = await db.PointLedger.AsNoTracking().Where(l => l.UserId == userId).ToListAsync();
        items = rows.Select(l => new PointLedgerDto(l.Id, l.UserId, l.EventType, l.Amount, l.Status, l.Reason, l.SourceId, l.CreatedAtUtc));
    }
    else
    {
        items = ledger.Values.Where(l => l.UserId == userId);
    }

    items = sort switch
    {
        "oldest" => items.OrderBy(l => l.CreatedAt),
        "amount_desc" => items.OrderByDescending(l => l.Amount),
        "amount_asc" => items.OrderBy(l => l.Amount),
        _ => items.OrderByDescending(l => l.CreatedAt),
    };
    return Results.Ok(ApiOkResponse<object>.Success(new { entries = items.ToList() }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.Authenticated);

api.MapPost("/events", async (PointEventRequest req, HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<GamificationDbContext>();
    if (db is not null)
    {
        if (await db.ProcessedKeys.AnyAsync(k => k.IdempotencyKey == req.IdempotencyKey))
            return Results.Ok(ApiOkResponse<object>.Success(new { awarded = false, reason = "duplicate_idempotency_key" }, ctx.TraceIdentifier));

        var now = DateTimeOffset.UtcNow;
        var id = $"led-{Guid.NewGuid():N}"[..12];
        var entity = new PointLedgerEntity
        {
            Id = id,
            UserId = req.UserId,
            EventType = req.EventType,
            PointType = "xp",
            Amount = req.Amount,
            Status = "active",
            Reason = req.Reason,
            SourceId = req.SourceId,
            IdempotencyKey = req.IdempotencyKey,
            PayloadJson = JsonSerializer.Serialize(req),
            CreatedAtUtc = now,
            UpdatedAtUtc = now,
        };
        db.ProcessedKeys.Add(new ProcessedIdempotencyKeyEntity { IdempotencyKey = req.IdempotencyKey, ProcessedAtUtc = now });
        db.PointLedger.Add(entity);
        await db.SaveChangesAsync();
        return Results.Ok(ApiOkResponse<object>.Success(new { awarded = true, entry = new PointLedgerDto(id, req.UserId, req.EventType, req.Amount, "active", req.Reason, req.SourceId, now) }, ctx.TraceIdentifier));
    }

    if (!processedKeys.TryAdd(req.IdempotencyKey, true))
        return Results.Ok(ApiOkResponse<object>.Success(new { awarded = false, reason = "duplicate_idempotency_key" }, ctx.TraceIdentifier));

    var memId = $"led-{Guid.NewGuid():N}"[..12];
    var entry = new PointLedgerDto(memId, req.UserId, req.EventType, req.Amount, "active", req.Reason, req.SourceId, DateTimeOffset.UtcNow);
    ledger[memId] = entry;
    return Results.Ok(ApiOkResponse<object>.Success(new { awarded = true, entry }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapPost("/ledger/{entryId}/revoke", async (string entryId, HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<GamificationDbContext>();
    if (db is not null)
    {
        var entity = await db.PointLedger.FirstOrDefaultAsync(l => l.Id == entryId);
        if (entity is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "رکورد امتیاز یافت نشد.", 404, ctx.TraceIdentifier));
        entity.Status = "revoked";
        entity.UpdatedAtUtc = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync();
        return Results.Ok(ApiOkResponse<PointLedgerDto>.Success(new PointLedgerDto(entity.Id, entity.UserId, entity.EventType, entity.Amount, entity.Status, entity.Reason, entity.SourceId, entity.CreatedAtUtc), ctx.TraceIdentifier));
    }

    if (!ledger.TryGetValue(entryId, out var existing))
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "رکورد امتیاز یافت نشد.", 404, ctx.TraceIdentifier));
    var updated = existing with { Status = "revoked" };
    ledger[entryId] = updated;
    return Results.Ok(ApiOkResponse<PointLedgerDto>.Success(updated, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapPost("/activity-card-deleted", async (CardDeletedPointRevocationRequest req, HttpContext ctx) =>
{
    var reversedCount = 0;
    var reversedTotal = 0;

    var db = ctx.RequestServices.GetService<GamificationDbContext>();
    if (db is not null)
    {
        var rows = await db.PointLedger.Where(l => l.UserId == req.UserId && l.Status == "active" && l.Amount > 0).ToListAsync();
        var now = DateTimeOffset.UtcNow;
        foreach (var item in rows)
        {
            var matchCard = !string.IsNullOrWhiteSpace(req.CardId) && ((item.SourceId?.Contains(req.CardId) == true) || item.Reason.Contains(req.CardId));
            var matchFirst = req.RemainingActiveCardsCount <= 0 && item.EventType == "FirstActivityRegistered";
            if (!matchCard && !matchFirst) continue;
            item.Status = "revoked";
            item.UpdatedAtUtc = now;
            if (matchFirst)
            {
                var key = await db.ProcessedKeys.FirstOrDefaultAsync(k => k.IdempotencyKey == $"Onboarding::FirstActivityRegistered::{req.UserId}");
                if (key is not null) db.ProcessedKeys.Remove(key);
            }
            reversedCount++;
            reversedTotal += item.Amount;
        }
        await db.SaveChangesAsync();
        return Results.Ok(ApiOkResponse<object>.Success(new { reversedCount, reversedPointsTotal = reversedTotal }, ctx.TraceIdentifier));
    }

    foreach (var kv in ledger.ToArray())
    {
        var item = kv.Value;
        if (item.UserId != req.UserId || item.Status != "active" || item.Amount <= 0) continue;
        var matchCard = !string.IsNullOrWhiteSpace(req.CardId) && ((item.SourceId?.Contains(req.CardId) == true) || item.Reason.Contains(req.CardId));
        var matchFirst = req.RemainingActiveCardsCount <= 0 && item.EventType == "FirstActivityRegistered";
        if (matchCard || matchFirst)
        {
            ledger[kv.Key] = item with { Status = "revoked" };
            if (matchFirst) processedKeys.TryRemove($"Onboarding::FirstActivityRegistered::{req.UserId}", out _);
            reversedCount++;
            reversedTotal += item.Amount;
        }
    }
    return Results.Ok(ApiOkResponse<object>.Success(new { reversedCount, reversedPointsTotal = reversedTotal }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

app.MapGamificationParityEndpoints();
app.Run();

public partial class Program;

record PointLedgerDto(string Id, string UserId, string EventType, int Amount, string Status, string Reason, string? SourceId, DateTimeOffset CreatedAt);
record PointEventRequest(string UserId, string EventType, int Amount, string Reason, string? SourceId, string IdempotencyKey);
record CardDeletedPointRevocationRequest(string UserId, string CardId, int RemainingActiveCardsCount);
