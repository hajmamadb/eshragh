using System.Collections.Concurrent;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using Eshragh.BuildingBlocks.Contracts.Common;
using Eshragh.BuildingBlocks.Contracts.Events;
using Eshragh.BuildingBlocks.Contracts.SmartDossier;
using Eshragh.BuildingBlocks.Infrastructure.Integrations;
using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Eshragh.BuildingBlocks.Infrastructure.Observability;
using Eshragh.BuildingBlocks.Infrastructure.Persistence;
using Eshragh.BuildingBlocks.Infrastructure.Security;
using Eshragh.SmartDossier.Service.Data;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://localhost:5103");

var storageOptions = builder.Configuration.GetSection(StorageOptions.SectionName).Get<StorageOptions>() ?? new StorageOptions();
var outboxOptions = builder.Services.AddEshraghOutboxRelay<SmartDossierDbContext>(builder.Configuration, storageOptions.IsPostgresEnabled);
ProductionStartupGuard.EnforceOrThrow(builder.Environment, storageOptions, outboxOptions, requireDatabase: true);

if (storageOptions.IsPostgresEnabled)
{
    builder.Services.AddDbContext<SmartDossierDbContext>(o => o.UseNpgsql(storageOptions.PostgresConnectionString));
}
var integrationOptions = builder.Services.AddEshraghIntegrations(builder.Configuration);
builder.Services.AddEshraghAuth(builder.Configuration, builder.Environment, useHttpSessionValidator: true);
builder.Services.AddHttpClient("EshraghProfileActivityInternal", c => c.Timeout = TimeSpan.FromSeconds(5));
builder.AddEshraghObservability("Eshragh.SmartDossier.Service");

var app = builder.Build();
app.UseEshraghCorrelationId();
app.UseEshraghAuth();
app.MapOutboxDiagnostics<SmartDossierDbContext>();

var cases = new ConcurrentDictionary<string, DossierCaseDto>();
var queueItems = new ConcurrentDictionary<string, QueueItemDto>();
var catalog = new ConcurrentDictionary<string, CatalogEntryDto>(StringComparer.OrdinalIgnoreCase);

var initialCatalog = new[]
{
    new CatalogEntryDto("SK-001", "آفرینشگر", "ادبیات و شعر", "شعر آیینی", "سرودن غزل و قصیده", "۳ اثر متنی یا صوتی منتشرشده"),
    new CatalogEntryDto("SK-096", "آفرینشگر", "هنر و اجرا", "مداح و سراینده", "مداحی و اجرای مناسبتی", "نمونه صوتی یا تصویری اجرای زنده"),
    new CatalogEntryDto("SK-114", "آفرینشگر", "رسانه دیجیتال", "تولید پادکست", "گویندگی و تدوین صوت", "لینک ۲ قسمت پادکست + شرح نقش"),
    new CatalogEntryDto("SK-142", "توزیعگر", "رسانه دیجیتال", "مدیریت کانال", "ادمین پیام‌رسان‌های بومی", "اسکرین‌شات پنل ادمین یا تأیید کد بیو"),
    new CatalogEntryDto("SK-178", "توزیعگر", "تبلیغ و شبکه", "پویش‌سازی", "مدیریت کمپین و هم‌افزایی", "گزارش آمار و لینک پویش اجراشده"),
    new CatalogEntryDto("SK-210", "مرجع پاسخ", "پاسخگویی دینی", "مشاوره رسانه‌ای", "پاسخ مستدل به شبهات", "نمونه پاسخ‌های مستند یا تأییدیه گروه علمی"),
    new CatalogEntryDto("SK-245", "آموزشگر", "تعلیم و تربیت", "سواد رسانه", "برگزاری کارگاه آموزشی", "پوستر، سرفصل و گواهی برگزاری"),
    new CatalogEntryDto("SK-289", "فناور", "نرم‌افزار و داده", "توسعه وب", "طراحی سامانه و میکروسرویس", "لینک مخزن یا محصول فعال در تولید"),
};
foreach (var entry in initialCatalog) catalog[entry.Id] = entry;

var skillCodeRegex = new Regex(@"^SK-\d{3,}$", RegexOptions.Compiled | RegexOptions.IgnoreCase);

app.MapGet("/health/live", () => Results.Ok(new { status = "healthy", service = "Eshragh.SmartDossier.Service" }));
app.MapEshraghReadyHealth<SmartDossierDbContext>(storageOptions, outboxOptions);

app.MapPost("/internal/events", async (InternalEventEnvelope envelope, HttpContext ctx) =>
{
    if (!OutboxRelayExtensions.ValidateInternalEventKey(ctx, outboxOptions))
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "کلید رویداد داخلی نامعتبر است.", 403, ctx.TraceIdentifier), statusCode: 403);

    var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
    if (db is null)
        return Results.Ok(new { ok = true, mode = "in-memory", handled = false });

    const string consumerName = "SmartDossier";
    if (await db.InboxMessages.AnyAsync(m => m.ConsumerName == consumerName && m.IdempotencyKey == envelope.IdempotencyKey))
        return Results.Ok(new { ok = true, deduplicated = true });

    var now = DateTimeOffset.UtcNow;
    using var payload = JsonDocument.Parse(string.IsNullOrWhiteSpace(envelope.PayloadJson) ? "{}" : envelope.PayloadJson);
    var root = payload.RootElement;

    if (envelope.EventType == "ActivityCardPublished")
    {
        var cardId = root.TryGetProperty("CardId", out var cid) ? cid.GetString() ?? "" : "";
        var userId = root.TryGetProperty("UserId", out var uid) ? uid.GetString() ?? "" : "";
        var title = root.TryGetProperty("Title", out var tEl) ? tEl.GetString() ?? "" : "";
        var userPhone = userId.StartsWith("usr-", StringComparison.Ordinal) ? userId[4..] : userId;

        if (!string.IsNullOrWhiteSpace(cardId) && !await db.Cases.AnyAsync(c => c.ActivityCardId == cardId))
        {
            var caseId = $"case-{Guid.NewGuid():N}"[..13];
            db.Cases.Add(new DossierCaseEntity
            {
                Id = caseId,
                ActivityCardId = cardId,
                UserId = userId,
                UserPhone = userPhone,
                ActivityTitle = title,
                CaseStatus = "ready_for_human_review",
                PolicyVersion = 1,
                CreatedAtUtc = now,
                UpdatedAtUtc = now,
            });
            foreach (var fieldKey in DossierRules.OfficialFieldKeys)
            {
                db.QueueItems.Add(new VerificationQueueItemEntity
                {
                    FieldItemId = $"{caseId}:{fieldKey}",
                    CaseId = caseId,
                    ActivityCardId = cardId,
                    FieldKey = fieldKey,
                    Status = "ai_inferred",
                    UpdatedAtUtc = now,
                });
            }
        }
    }
    else if (envelope.EventType == "ActivityCardDeleted")
    {
        var cardId = root.TryGetProperty("CardId", out var cid) ? cid.GetString() ?? "" : "";
        if (!string.IsNullOrWhiteSpace(cardId))
        {
            var matchedCases = await db.Cases.Where(c => c.ActivityCardId == cardId).ToListAsync();
            var matchedQueue = await db.QueueItems.Where(q => q.ActivityCardId == cardId).ToListAsync();
            db.QueueItems.RemoveRange(matchedQueue);
            db.Cases.RemoveRange(matchedCases);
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

var api = app.MapGroup("/api/v1/dossiers");

api.MapGet("/ai/status", () => Results.Ok(ApiOkResponse<object>.Success(new
{
    aiConfigured = integrationOptions.IsAiConfigured,
    aiEnabled = integrationOptions.EnableAi,
    model = integrationOptions.AiModel,
    piiMaskingEnabled = true,
    humanOnlyFinalApproval = true,
    maxUnverifiedConfidence = AiPreReviewClient.MaxUnverifiedConfidence,
}, "ai-status"))).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapPost("/pre-review", async (PreReviewRequest req, AiPreReviewClient aiClient, HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
    List<CatalogCandidate> candidates;
    if (db is not null)
    {
        var rows = await db.Catalog.AsNoTracking().OrderBy(e => e.Id).ToListAsync();
        candidates = rows.Select(e => new CatalogCandidate(e.Id, e.Role, e.Domain, e.Specialty, e.SkillTitle, e.RequiredDocs)).ToList();
    }
    else
    {
        candidates = catalog.Values.Select(e => new CatalogCandidate(e.Id, e.Role, e.Domain, e.Specialty, e.Skill, e.RequiredDocs)).ToList();
    }

    var result = await aiClient.PreReviewAsync(
        req.Title ?? "",
        req.Summary ?? "",
        req.Links ?? [],
        candidates,
        ctx.RequestAborted);

    return Results.Ok(ApiOkResponse<object>.Success(new
    {
        proposedStatus = result.ProposedStatus,
        canAutoApprove = result.CanAutoApprove,
        aiConfidence = result.AiConfidence,
        piiMasked = result.PiiMasked,
        matchedSkills = result.MatchedSkills,
        evidenceGaps = result.EvidenceGaps,
        provider = result.Provider,
    }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.Authenticated);

// Official 301 skill catalog read is public.
api.MapGet("/catalog", async (string? q, string? role, HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
    IEnumerable<CatalogEntryDto> results;
    if (db is not null)
    {
        var rows = await db.Catalog.AsNoTracking().OrderBy(e => e.Id).ToListAsync();
        results = rows.Select(e => new CatalogEntryDto(e.Id, e.Role, e.Domain, e.Specialty, e.SkillTitle, e.RequiredDocs));
    }
    else
    {
        results = catalog.Values;
    }

    if (!string.IsNullOrWhiteSpace(role) && role != "همه")
        results = results.Where(e => string.Equals(e.Role, role, StringComparison.OrdinalIgnoreCase));
    if (!string.IsNullOrWhiteSpace(q))
        results = results.Where(e => $"{e.Id} {e.Role} {e.Domain} {e.Specialty} {e.Skill}".Contains(q, StringComparison.OrdinalIgnoreCase));

    return Results.Ok(ApiOkResponse<object>.Success(new
    {
        entries = results.OrderBy(e => e.Id).ToList(),
        officialCatalogTarget = 301,
    }, ctx.TraceIdentifier));
});

api.MapPost("/catalog", async (CatalogEntryDto req, HttpContext ctx) =>
{
    var code = (req.Id ?? "").Trim().ToUpperInvariant();
    if (!skillCodeRegex.IsMatch(code))
        return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "کد مهارت باید با الگوی استاندارد SK-xxx باشد.", 400, ctx.TraceIdentifier));

    var entry = req with { Id = code };
    var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
    if (db is not null)
    {
        if (await db.Catalog.AnyAsync(c => c.Id == code))
            return Results.Conflict(ApiErrorResponse.Create("CONFLICT", $"کد مهارت {code} قبلاً در کاتالوگ ثبت شده است.", 409, ctx.TraceIdentifier));
        db.Catalog.Add(new SkillCatalogEntity { Id = code, Role = req.Role, Domain = req.Domain, Specialty = req.Specialty, SkillTitle = req.Skill, RequiredDocs = req.RequiredDocs, UpdatedAtUtc = DateTimeOffset.UtcNow });
        await db.SaveChangesAsync();
        return Results.Created($"/api/v1/dossiers/catalog/{code}", ApiOkResponse<CatalogEntryDto>.Success(entry, ctx.TraceIdentifier));
    }

    if (!catalog.TryAdd(code, entry))
        return Results.Conflict(ApiErrorResponse.Create("CONFLICT", $"کد مهارت {code} قبلاً در کاتالوگ ثبت شده است.", 409, ctx.TraceIdentifier));
    return Results.Created($"/api/v1/dossiers/catalog/{code}", ApiOkResponse<CatalogEntryDto>.Success(entry, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapDelete("/catalog/{skillId}", async (string skillId, HttpContext ctx) =>
{
    var code = skillId.Trim().ToUpperInvariant();
    var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
    if (db is not null)
    {
        var existing = await db.Catalog.FirstOrDefaultAsync(c => c.Id == code);
        if (existing is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "ردیف مهارت یافت نشد.", 404, ctx.TraceIdentifier));
        db.Catalog.Remove(existing);
        await db.SaveChangesAsync();
        return Results.Ok(ApiOkResponse<object>.Success(new { deleted = true, skillId = code }, ctx.TraceIdentifier));
    }

    if (!catalog.TryRemove(code, out _))
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "ردیف مهارت یافت نشد.", 404, ctx.TraceIdentifier));
    return Results.Ok(ApiOkResponse<object>.Success(new { deleted = true, skillId = code }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapGet("/cases", async (HttpContext ctx) =>
{
    var canViewAll = ctx.User.IsAdminOrDeveloper() || ctx.User.IsReviewerOrAbove();
    var userId = ctx.User.GetUserId();
    var userPhone = ctx.User.GetPhone();

    var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
    if (db is not null)
    {
        var query = db.Cases.AsNoTracking();
        if (!canViewAll) query = query.Where(c => c.UserId == userId || c.UserPhone == userPhone);
        var items = (await query.OrderByDescending(c => c.CreatedAtUtc).ToListAsync())
            .Select(c => new DossierCaseDto(c.Id, c.ActivityCardId, c.UserId, c.UserPhone, c.ActivityTitle, c.CaseStatus, c.CreatedAtUtc)).ToList();
        return Results.Ok(ApiOkResponse<object>.Success(new { items }, ctx.TraceIdentifier));
    }

    var memItems = cases.Values
        .Where(c => canViewAll || c.UserId == userId || c.UserPhone == userPhone)
        .OrderByDescending(c => c.CreatedAt)
        .ToList();
    return Results.Ok(ApiOkResponse<object>.Success(new { items = memItems }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.Authenticated);

api.MapGet("/queue", async (string? status, string? q, HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
    IEnumerable<QueueItemDto> items;
    if (db is not null)
    {
        var rows = await db.QueueItems.AsNoTracking().ToListAsync();
        items = rows.Select(i => new QueueItemDto(i.FieldItemId, i.CaseId, i.ActivityCardId, i.FieldKey, i.Status, i.ReviewerId, i.ReviewerNote));
    }
    else
    {
        items = queueItems.Values;
    }

    if (!string.IsNullOrWhiteSpace(status) && status != "all")
        items = items.Where(i => string.Equals(i.Status, status, StringComparison.OrdinalIgnoreCase));
    if (!string.IsNullOrWhiteSpace(q))
        items = items.Where(i => $"{i.CaseId} {i.ActivityCardId} {i.FieldKey} {i.Status}".Contains(q, StringComparison.OrdinalIgnoreCase));

    return Results.Ok(ApiOkResponse<object>.Success(new { items = items.ToList() }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.ReviewerOrAbove);

api.MapPost("/cases", async (CreateDossierRequest req, IHttpClientFactory httpClientFactory, HttpContext ctx) =>
{
    if (!EshraghUserContext.EnsureMatchesSessionUser(ctx.User, req.UserId, req.UserPhone))
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "ثبت پرونده برای کاربر دیگر مجاز نیست.", 403, ctx.TraceIdentifier), statusCode: 403);

    var ownerUserId = ctx.User.GetUserId();
    var ownerPhone = ctx.User.GetPhone();
    var cardTitle = req.ActivityTitle;

    // Verify ownership against ProfileActivity service when internal key & URL are configured.
    if (!string.IsNullOrWhiteSpace(outboxOptions.InternalEventKey) &&
        outboxOptions.ServiceUrls.TryGetValue("ProfileActivity", out var activityUrl) &&
        !string.IsNullOrWhiteSpace(activityUrl))
    {
        try
        {
            var client = httpClientFactory.CreateClient("EshraghProfileActivityInternal");
            using var cardReq = new HttpRequestMessage(HttpMethod.Get, $"{activityUrl.TrimEnd('/')}/internal/cards/{Uri.EscapeDataString(req.ActivityCardId)}");
            cardReq.Headers.TryAddWithoutValidation("X-Internal-Event-Key", outboxOptions.InternalEventKey);
            using var cardResp = await client.SendAsync(cardReq, ctx.RequestAborted);
            if (cardResp.StatusCode == System.Net.HttpStatusCode.NotFound)
                return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "کارت فعالیت مورد نظر یافت نشد.", 404, ctx.TraceIdentifier));
            if (cardResp.IsSuccessStatusCode)
            {
                var cardData = await cardResp.Content.ReadFromJsonAsync<InternalCardSnapshot>(cancellationToken: ctx.RequestAborted);
                if (cardData is not null)
                {
                    if (!ctx.User.IsAdminOrDeveloper() &&
                        !string.Equals(cardData.UserId, ctx.User.GetUserId(), StringComparison.Ordinal) &&
                        !string.Equals(cardData.OwnerPhone, ctx.User.GetPhone(), StringComparison.Ordinal))
                    {
                        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "این کارت فعالیت متعلق به شما نیست.", 403, ctx.TraceIdentifier), statusCode: 403);
                    }
                    ownerUserId = cardData.UserId;
                    ownerPhone = cardData.OwnerPhone;
                    if (!string.IsNullOrWhiteSpace(cardData.Title)) cardTitle = cardData.Title;
                }
            }
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // Keep session-derived ownership when ProfileActivity is unreachable in standalone tests.
        }
    }

    var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
    if (db is not null)
    {
        var existingEntity = await db.Cases.AsNoTracking().FirstOrDefaultAsync(c => c.ActivityCardId == req.ActivityCardId);
        if (existingEntity is not null)
            return Results.Ok(ApiOkResponse<DossierCaseDto>.Success(new DossierCaseDto(existingEntity.Id, existingEntity.ActivityCardId, existingEntity.UserId, existingEntity.UserPhone, existingEntity.ActivityTitle, existingEntity.CaseStatus, existingEntity.CreatedAtUtc), ctx.TraceIdentifier));

        var id = $"case-{Guid.NewGuid():N}"[..13];
        var now = DateTimeOffset.UtcNow;
        var entity = new DossierCaseEntity { Id = id, ActivityCardId = req.ActivityCardId, UserId = ownerUserId, UserPhone = ownerPhone, ActivityTitle = cardTitle, CaseStatus = "ready_for_human_review", PolicyVersion = 1, CreatedAtUtc = now, UpdatedAtUtc = now };
        db.Cases.Add(entity);
        foreach (var fieldKey in DossierRules.OfficialFieldKeys)
        {
            db.QueueItems.Add(new VerificationQueueItemEntity { FieldItemId = $"{id}:{fieldKey}", CaseId = id, ActivityCardId = req.ActivityCardId, FieldKey = fieldKey, Status = "ai_inferred", UpdatedAtUtc = now });
        }
        await db.SaveChangesAsync();
        return Results.Created($"/api/v1/dossiers/cases/{id}", ApiOkResponse<DossierCaseDto>.Success(new DossierCaseDto(id, req.ActivityCardId, ownerUserId, ownerPhone, cardTitle, entity.CaseStatus, now), ctx.TraceIdentifier));
    }

    var existing = cases.Values.FirstOrDefault(c => c.ActivityCardId == req.ActivityCardId);
    if (existing is not null)
        return Results.Ok(ApiOkResponse<DossierCaseDto>.Success(existing, ctx.TraceIdentifier));

    var caseId = $"case-{Guid.NewGuid():N}"[..13];
    var dto = new DossierCaseDto(caseId, req.ActivityCardId, ownerUserId, ownerPhone, cardTitle, "ready_for_human_review", DateTimeOffset.UtcNow);
    cases[caseId] = dto;
    foreach (var fieldKey in DossierRules.OfficialFieldKeys)
    {
        var itemId = $"{caseId}:{fieldKey}";
        queueItems[itemId] = new QueueItemDto(itemId, caseId, req.ActivityCardId, fieldKey, "ai_inferred", null, null);
    }
    return Results.Created($"/api/v1/dossiers/cases/{caseId}", ApiOkResponse<DossierCaseDto>.Success(dto, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.Authenticated);

// User withdraws a single field from verification without deleting the published card.
api.MapPost("/cases/{caseId}/fields/{fieldKey}/close-by-user", async (string caseId, string fieldKey, FieldUserActionRequest? req, HttpContext ctx) =>
{
    if (!DossierRules.IsOfficialFieldKey(fieldKey))
        return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", $"کلید فیلد «{fieldKey}» در فهرست رسمی ۲۸ مؤلفه وجود ندارد.", 400, ctx.TraceIdentifier));

    var now = DateTimeOffset.UtcNow;
    var note = string.IsNullOrWhiteSpace(req?.Note) ? "مختومه به درخواست کاربر" : req.Note.Trim();
    var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
    if (db is not null)
    {
        var parent = await db.Cases.AsNoTracking().FirstOrDefaultAsync(c => c.Id == caseId);
        if (parent is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "پرونده احراز یافت نشد.", 404, ctx.TraceIdentifier));
        if (!ctx.User.IsAdminOrDeveloper() && parent.UserId != ctx.User.GetUserId() && parent.UserPhone != ctx.User.GetPhone())
            return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "این پرونده متعلق به شما نیست.", 403, ctx.TraceIdentifier), statusCode: 403);

        var item = await db.QueueItems.FirstOrDefaultAsync(i => i.CaseId == caseId && i.FieldKey == fieldKey);
        if (item is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "آیتم فیلد یافت نشد.", 404, ctx.TraceIdentifier));
        item.Status = "closed_by_user";
        item.ReviewerNote = note;
        item.UpdatedAtUtc = now;

        var evt = new VerificationFieldDecidedEvent($"evt-{Guid.NewGuid():N}"[..16], ctx.TraceIdentifier, caseId, parent.ActivityCardId, parent.UserId, fieldKey, "closed_by_user", ctx.User.GetUserId(), note, parent.PolicyVersion, now);
        db.OutboxMessages.Add(new OutboxMessageEntity { Id = evt.EventId, EventType = evt.EventType, CorrelationId = evt.CorrelationId, IdempotencyKey = $"{evt.IdempotencyKey}::closed::{now.ToUnixTimeMilliseconds()}", PayloadJson = JsonSerializer.Serialize(evt), Status = OutboxStatuses.Pending, OccurredAtUtc = now });
        await db.SaveChangesAsync();
        return Results.Ok(ApiOkResponse<QueueItemDto>.Success(new QueueItemDto(item.FieldItemId, item.CaseId, item.ActivityCardId, item.FieldKey, item.Status, item.ReviewerId, item.ReviewerNote), ctx.TraceIdentifier));
    }

    if (!cases.TryGetValue(caseId, out var memParent))
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "پرونده احراز یافت نشد.", 404, ctx.TraceIdentifier));
    if (!ctx.User.IsAdminOrDeveloper() && memParent.UserId != ctx.User.GetUserId() && memParent.UserPhone != ctx.User.GetPhone())
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "این پرونده متعلق به شما نیست.", 403, ctx.TraceIdentifier), statusCode: 403);

    var memKey = $"{caseId}:{fieldKey}";
    if (!queueItems.TryGetValue(memKey, out var memItem))
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "آیتم فیلد یافت نشد.", 404, ctx.TraceIdentifier));
    var updated = memItem with { Status = "closed_by_user", ReviewerNote = note };
    queueItems[memKey] = updated;
    return Results.Ok(ApiOkResponse<QueueItemDto>.Success(updated, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.Authenticated);

// User resubmits evidence or revision for a single field and returns it to human review queue.
api.MapPost("/cases/{caseId}/fields/{fieldKey}/resubmit", async (string caseId, string fieldKey, FieldUserActionRequest req, HttpContext ctx) =>
{
    if (!DossierRules.IsOfficialFieldKey(fieldKey))
        return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", $"کلید فیلد «{fieldKey}» در فهرست رسمی ۲۸ مؤلفه وجود ندارد.", 400, ctx.TraceIdentifier));

    var now = DateTimeOffset.UtcNow;
    var note = string.IsNullOrWhiteSpace(req.Note) ? "ارسال مجدد اطلاعات/مدرک توسط کاربر" : req.Note.Trim();
    var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
    if (db is not null)
    {
        var parent = await db.Cases.AsNoTracking().FirstOrDefaultAsync(c => c.Id == caseId);
        if (parent is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "پرونده احراز یافت نشد.", 404, ctx.TraceIdentifier));
        if (!ctx.User.IsAdminOrDeveloper() && parent.UserId != ctx.User.GetUserId() && parent.UserPhone != ctx.User.GetPhone())
            return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "این پرونده متعلق به شما نیست.", 403, ctx.TraceIdentifier), statusCode: 403);

        var item = await db.QueueItems.FirstOrDefaultAsync(i => i.CaseId == caseId && i.FieldKey == fieldKey);
        if (item is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "آیتم فیلد یافت نشد.", 404, ctx.TraceIdentifier));
        item.Status = "pending_human_review";
        item.ReviewerNote = note;
        item.UpdatedAtUtc = now;
        await db.SaveChangesAsync();
        return Results.Ok(ApiOkResponse<QueueItemDto>.Success(new QueueItemDto(item.FieldItemId, item.CaseId, item.ActivityCardId, item.FieldKey, item.Status, item.ReviewerId, item.ReviewerNote), ctx.TraceIdentifier));
    }

    if (!cases.TryGetValue(caseId, out var memParent))
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "پرونده احراز یافت نشد.", 404, ctx.TraceIdentifier));
    if (!ctx.User.IsAdminOrDeveloper() && memParent.UserId != ctx.User.GetUserId() && memParent.UserPhone != ctx.User.GetPhone())
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "این پرونده متعلق به شما نیست.", 403, ctx.TraceIdentifier), statusCode: 403);

    var memKey = $"{caseId}:{fieldKey}";
    if (!queueItems.TryGetValue(memKey, out var memItem))
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "آیتم فیلد یافت نشد.", 404, ctx.TraceIdentifier));
    var updated = memItem with { Status = "pending_human_review", ReviewerNote = note };
    queueItems[memKey] = updated;
    return Results.Ok(ApiOkResponse<QueueItemDto>.Success(updated, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.Authenticated);

api.MapPatch("/queue/{fieldItemId}/review", async (string fieldItemId, HumanFieldDecisionRequest req, HttpContext ctx) =>
{
    if (string.IsNullOrWhiteSpace(req.Decision) || !DossierRules.AllowedFieldStatuses.Contains(req.Decision))
        return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", $"وضعیت «{req.Decision}» معتبر نیست.", 400, ctx.TraceIdentifier));

    // Reviewer identity and actor type come STRICTLY from authenticated human session (never headers).
    var actorType = ctx.User.GetActorType();
    if (!string.Equals(actorType, "human", StringComparison.OrdinalIgnoreCase) && DossierRules.IsHumanOnlyStatus(req.Decision))
        return Results.Json(ApiErrorResponse.Create("HUMAN_REVIEW_REQUIRED", "هوش مصنوعی مجاز به صدور تأیید یا رد نهایی نیست.", 422, ctx.TraceIdentifier), statusCode: 422);

    var reviewerId = ctx.User.GetUserId();
    var now = DateTimeOffset.UtcNow;

    var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
    if (db is not null)
    {
        var item = await db.QueueItems.FirstOrDefaultAsync(i => i.FieldItemId == fieldItemId);
        if (item is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "آیتم صف بررسی یافت نشد.", 404, ctx.TraceIdentifier));
        if (!DossierRules.IsOfficialFieldKey(item.FieldKey))
            return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "کلید فیلد در فهرست رسمی نیست.", 400, ctx.TraceIdentifier));

        item.Status = req.Decision;
        item.ReviewerId = reviewerId;
        item.ReviewerNote = req.ReviewerNote;
        item.ReviewedAtUtc = now;
        item.UpdatedAtUtc = now;

        var parentCase = await db.Cases.AsNoTracking().FirstOrDefaultAsync(c => c.Id == item.CaseId);
        var evt = new VerificationFieldDecidedEvent($"evt-{Guid.NewGuid():N}"[..16], ctx.TraceIdentifier, item.CaseId, item.ActivityCardId, parentCase?.UserId ?? "", item.FieldKey, req.Decision, reviewerId, req.ReviewerNote ?? "", parentCase?.PolicyVersion ?? 1, now);
        db.OutboxMessages.Add(new OutboxMessageEntity
        {
            Id = evt.EventId,
            EventType = evt.EventType,
            CorrelationId = evt.CorrelationId,
            IdempotencyKey = $"{evt.IdempotencyKey}::{now.ToUnixTimeMilliseconds()}",
            PayloadJson = JsonSerializer.Serialize(evt),
            Status = OutboxStatuses.Pending,
            OccurredAtUtc = now,
        });
        await db.SaveChangesAsync();
        return Results.Ok(ApiOkResponse<QueueItemDto>.Success(new QueueItemDto(item.FieldItemId, item.CaseId, item.ActivityCardId, item.FieldKey, item.Status, item.ReviewerId, item.ReviewerNote), ctx.TraceIdentifier));
    }

    if (!queueItems.TryGetValue(fieldItemId, out var existing))
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "آیتم صف بررسی یافت نشد.", 404, ctx.TraceIdentifier));

    var updated = existing with { Status = req.Decision, ReviewerId = reviewerId, ReviewerNote = req.ReviewerNote };
    queueItems[fieldItemId] = updated;
    return Results.Ok(ApiOkResponse<QueueItemDto>.Success(updated, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.ReviewerOrAbove);

api.MapPost("/cases/{caseId}/final-decision", async (string caseId, FinalCaseDecisionRequest req, HttpContext ctx) =>
{
    // Derive actorType & reviewerId strictly from verified session.
    var actorType = ctx.User.GetActorType();
    var reviewerId = ctx.User.GetUserId();

    var validation = DossierRules.ValidateCaseFinalApproval(
        actorType,
        req.Decision,
        reviewerId,
        req.ReviewedFields,
        req.MandatoryFieldKeys,
        req.ReviewerNote,
        req.EvaluationScore,
        requireNoteAndScore: true);
    if (!validation.IsValid)
    {
        var statusCode = validation.ErrorCode switch { "HUMAN_REVIEW_REQUIRED" => 422, "AUTH_REQUIRED" => 401, _ => 400 };
        return Results.Json(ApiErrorResponse.Create(validation.ErrorCode ?? "VALIDATION_ERROR", validation.MessageFa ?? "درخواست نامعتبر است.", statusCode, ctx.TraceIdentifier), statusCode: statusCode);
    }

    var now = DateTimeOffset.UtcNow;
    var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
    if (db is not null)
    {
        var entity = await db.Cases.FirstOrDefaultAsync(c => c.Id == caseId);
        if (entity is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "پرونده احراز یافت نشد.", 404, ctx.TraceIdentifier));
        entity.CaseStatus = req.Decision;
        entity.UpdatedAtUtc = now;

        var evt = new CaseFinalDecidedEvent($"evt-{Guid.NewGuid():N}"[..16], ctx.TraceIdentifier, caseId, entity.ActivityCardId, entity.UserId, req.Decision, reviewerId, req.ReviewerNote ?? "", req.EvaluationScore, now);
        db.OutboxMessages.Add(new OutboxMessageEntity
        {
            Id = evt.EventId,
            EventType = evt.EventType,
            CorrelationId = evt.CorrelationId,
            IdempotencyKey = evt.IdempotencyKey,
            PayloadJson = JsonSerializer.Serialize(evt),
            Status = OutboxStatuses.Pending,
            OccurredAtUtc = now,
        });
        await db.SaveChangesAsync();
        return Results.Ok(ApiOkResponse<object>.Success(new
        {
            dossier = new DossierCaseDto(entity.Id, entity.ActivityCardId, entity.UserId, entity.UserPhone, entity.ActivityTitle, entity.CaseStatus, entity.CreatedAtUtc),
            reviewerId,
            reviewedAtUtc = now,
            reviewerNote = req.ReviewerNote,
            evaluationScore = req.EvaluationScore,
            correlationId = ctx.TraceIdentifier,
        }, ctx.TraceIdentifier));
    }

    if (!cases.TryGetValue(caseId, out var existingCase))
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "پرونده احراز یافت نشد.", 404, ctx.TraceIdentifier));
    var updatedCase = existingCase with { CaseStatus = req.Decision };
    cases[caseId] = updatedCase;
    return Results.Ok(ApiOkResponse<object>.Success(new { dossier = updatedCase, reviewerId, reviewedAtUtc = now, reviewerNote = req.ReviewerNote, evaluationScore = req.EvaluationScore, correlationId = ctx.TraceIdentifier }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.ReviewerOrAbove);

api.MapDelete("/cards/{cardId}", async (string cardId, HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
    if (db is not null)
    {
        var matchedCases = await db.Cases.Where(c => c.ActivityCardId == cardId).ToListAsync();
        var matchedQueue = await db.QueueItems.Where(q => q.ActivityCardId == cardId).ToListAsync();
        db.QueueItems.RemoveRange(matchedQueue);
        db.Cases.RemoveRange(matchedCases);
        await db.SaveChangesAsync();
        return Results.Ok(ApiOkResponse<object>.Success(new { deletedCasesCount = matchedCases.Count, deletedQueueItemsCount = matchedQueue.Count }, ctx.TraceIdentifier));
    }

    var memCases = cases.Values.Where(c => c.ActivityCardId == cardId).Select(c => c.Id).ToList();
    foreach (var id in memCases) cases.TryRemove(id, out _);
    var memQueue = queueItems.Values.Where(q => q.ActivityCardId == cardId).Select(q => q.FieldItemId).ToList();
    foreach (var id in memQueue) queueItems.TryRemove(id, out _);
    return Results.Ok(ApiOkResponse<object>.Success(new { deletedCasesCount = memCases.Count, deletedQueueItemsCount = memQueue.Count }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

app.Run();

record CatalogEntryDto(string Id, string Role, string Domain, string Specialty, string Skill, string RequiredDocs);
record DossierCaseDto(string Id, string ActivityCardId, string UserId, string UserPhone, string ActivityTitle, string CaseStatus, DateTimeOffset CreatedAt);
record QueueItemDto(string FieldItemId, string CaseId, string ActivityCardId, string FieldKey, string Status, string? ReviewerId, string? ReviewerNote);
record CreateDossierRequest(string ActivityCardId, string ActivityTitle, string? UserPhone = null, string? UserId = null);
record HumanFieldDecisionRequest(string Decision, string? ReviewerNote);
record FieldUserActionRequest(string? Note);
record FinalCaseDecisionRequest(string Decision, IReadOnlyCollection<ReviewedFieldDecision> ReviewedFields, IReadOnlyCollection<string>? MandatoryFieldKeys, string? ReviewerNote, decimal? EvaluationScore = null);
record PreReviewRequest(string? Title, string? Summary, IReadOnlyList<string>? Links);
record InternalCardSnapshot(string Id, string UserId, string OwnerPhone, string Title);
