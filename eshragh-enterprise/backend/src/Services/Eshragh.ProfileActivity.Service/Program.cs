using System.Collections.Concurrent;
using System.Text.Json;
using Eshragh.BuildingBlocks.Contracts.Common;
using Eshragh.BuildingBlocks.Contracts.Events;
using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Eshragh.BuildingBlocks.Infrastructure.Observability;
using Eshragh.BuildingBlocks.Infrastructure.Persistence;
using Eshragh.BuildingBlocks.Infrastructure.Security;
using Eshragh.ProfileActivity.Service.Data;
using Eshragh.ProfileActivity.Service.Endpoints;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://localhost:5102");

var storageOptions = builder.Configuration.GetSection(StorageOptions.SectionName).Get<StorageOptions>() ?? new StorageOptions();
var outboxOptions = builder.Services.AddEshraghOutboxRelay<ProfileActivityDbContext>(builder.Configuration, storageOptions.IsPostgresEnabled);
ProductionStartupGuard.EnforceOrThrow(builder.Environment, storageOptions, outboxOptions, requireDatabase: true);

if (storageOptions.IsPostgresEnabled)
{
    builder.Services.AddDbContext<ProfileActivityDbContext>(o => o.UseNpgsql(storageOptions.PostgresConnectionString));
}
builder.Services.AddEshraghAuth(builder.Configuration, builder.Environment, useHttpSessionValidator: true);
builder.AddEshraghObservability("Eshragh.ProfileActivity.Service");

var app = builder.Build();
app.UseEshraghCorrelationId();
app.UseEshraghAuth();
app.MapOutboxDiagnostics<ProfileActivityDbContext>();

var cards = new ConcurrentDictionary<string, ActivityCardDto>();
cards["card-101"] = new ActivityCardDto("card-101", "usr-09112713098", "09112713098", "کانال مداحی آنلاین ایتا", "تولید و انتشار منظم صوت و محتوای مناسبتی مذهبی در پیام‌رسان ایتا با تمرکز بر نواهای اصیل و پوشش مراسم‌های هفتگی.", "آفرینشگر", ["مداحی و اجرای مناسبتی", "سرایش شعر آیینی"], "pending_human_review", null, DateTimeOffset.UtcNow.AddDays(-3));
cards["card-102"] = new ActivityCardDto("card-102", "usr-other-01", "09120001122", "رسانه تصویری روایت روشن", "تولید موشن‌گرافیک، اینفوگرافیک و پادکست‌های آموزشی ویژه نوجوانان و خانواده‌ها.", "توزیعگر", ["موشن‌گرافیک", "مدیریت شبکه اجتماعی"], "verified_by_human", null, DateTimeOffset.UtcNow.AddDays(-7));

static ActivityCardDto ToDto(ActivityCardEntity e)
{
    IReadOnlyList<string> skills;
    try { skills = JsonSerializer.Deserialize<List<string>>(e.SkillsJson) ?? []; }
    catch { skills = []; }
    return new ActivityCardDto(e.Id, e.UserId, e.OwnerPhone, e.Title, e.Summary, e.PrimaryRole, skills, e.PublishStatus, e.ArchivedAtUtc, e.CreatedAtUtc);
}

app.MapGet("/health/live", () => Results.Ok(new { status = "healthy", service = "Eshragh.ProfileActivity.Service" }));
app.MapEshraghReadyHealth<ProfileActivityDbContext>(storageOptions, outboxOptions);

app.MapGet("/internal/cards/{id}", async (string id, HttpContext ctx) =>
{
    if (!OutboxRelayExtensions.ValidateInternalEventKey(ctx, outboxOptions))
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "کلید داخلی نامعتبر است.", 403, ctx.TraceIdentifier), statusCode: 403);

    var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
    if (db is not null)
    {
        var entity = await db.ActivityCards.AsNoTracking().FirstOrDefaultAsync(c => c.Id == id);
        return entity is null ? Results.NotFound() : Results.Ok(ToDto(entity));
    }

    return cards.TryGetValue(id, out var card) ? Results.Ok(card) : Results.NotFound();
});

var api = app.MapGroup("/api/v1/activities");

// Public explore feed: returns non-archived cards even when fields are pending_human_review.
api.MapGet("/explore", async (HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
    if (db is not null)
    {
        var list = (await db.ActivityCards.AsNoTracking().Where(c => c.ArchivedAtUtc == null).OrderByDescending(c => c.CreatedAtUtc).ToListAsync())
            .Select(ToDto).ToList();
        return Results.Ok(ApiOkResponse<object>.Success(new { items = list }, ctx.TraceIdentifier));
    }

    var memList = cards.Values.Where(c => c.ArchivedAt is null).OrderByDescending(c => c.CreatedAt).ToList();
    return Results.Ok(ApiOkResponse<object>.Success(new { items = memList }, ctx.TraceIdentifier));
});

api.MapGet("/cards", async (string? ownerPhone, HttpContext ctx) =>
{
    var sessionPhone = ctx.User.GetPhone();
    var sessionUserId = ctx.User.GetUserId();
    var canViewAll = ctx.User.IsAdminOrDeveloper() || ctx.User.IsReviewerOrAbove();

    if (!canViewAll && !string.IsNullOrWhiteSpace(ownerPhone) &&
        !string.Equals(ownerPhone.Trim(), sessionPhone, StringComparison.Ordinal))
    {
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه مشاهده کارت‌های کاربر دیگر را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);
    }

    var filterPhone = canViewAll ? ownerPhone?.Trim() : sessionPhone;

    var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
    if (db is not null)
    {
        var query = db.ActivityCards.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(filterPhone))
            query = query.Where(c => c.OwnerPhone == filterPhone);
        else if (!canViewAll)
            query = query.Where(c => c.UserId == sessionUserId || c.OwnerPhone == sessionPhone);

        var list = (await query.ToListAsync())
            .OrderByDescending(c => c.ArchivedAtUtc is null)
            .ThenByDescending(c => c.CreatedAtUtc)
            .Select(ToDto)
            .ToList();
        return Results.Ok(ApiOkResponse<object>.Success(new { items = list }, ctx.TraceIdentifier));
    }

    var memList = cards.Values
        .Where(c => string.IsNullOrWhiteSpace(filterPhone) || c.OwnerPhone == filterPhone)
        .OrderByDescending(c => c.ArchivedAt is null)
        .ThenByDescending(c => c.CreatedAt)
        .ToList();
    return Results.Ok(ApiOkResponse<object>.Success(new { items = memList }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.Authenticated);

api.MapGet("/cards/{id}", async (string id, HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
    ActivityCardDto? card = null;
    if (db is not null)
    {
        var entity = await db.ActivityCards.AsNoTracking().FirstOrDefaultAsync(c => c.Id == id);
        if (entity is not null) card = ToDto(entity);
    }
    else
    {
        cards.TryGetValue(id, out card);
    }

    if (card is null)
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "کارت فعالیت یافت نشد.", 404, ctx.TraceIdentifier));

    var isOwner = string.Equals(card.UserId, ctx.User.GetUserId(), StringComparison.Ordinal) ||
                  string.Equals(card.OwnerPhone, ctx.User.GetPhone(), StringComparison.Ordinal);
    if (!isOwner && !ctx.User.IsAdminOrDeveloper() && !ctx.User.IsReviewerOrAbove())
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه مشاهده این کارت فعالیت را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);

    return Results.Ok(ApiOkResponse<ActivityCardDto>.Success(card, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.Authenticated);

api.MapPost("/cards", async (CreateActivityCardRequest req, HttpContext ctx) =>
{
    // Derive owner strictly from authenticated session; reject spoofed mismatch with 403.
    if (!EshraghUserContext.EnsureMatchesSessionUser(ctx.User, req.UserId, req.OwnerPhone))
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "ثبت کارت به نام کاربر دیگر مجاز نیست.", 403, ctx.TraceIdentifier), statusCode: 403);

    var ownerUserId = ctx.User.GetUserId();
    var ownerPhone = ctx.User.GetPhone();
    var id = $"card-{Guid.NewGuid():N}"[..13];
    var now = DateTimeOffset.UtcNow;
    var skills = req.Skills ?? [];

    var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
    if (db is not null)
    {
        var entity = new ActivityCardEntity
        {
            Id = id,
            UserId = ownerUserId,
            OwnerPhone = ownerPhone,
            Title = req.Title,
            Summary = req.Summary,
            PrimaryRole = req.RoleHint,
            PublishStatus = "pending_human_review",
            SkillsJson = JsonSerializer.Serialize(skills),
            CreatedAtUtc = now,
            UpdatedAtUtc = now,
        };
        db.ActivityCards.Add(entity);
        var evt = new ActivityCardPublishedEvent($"evt-{Guid.NewGuid():N}"[..16], ctx.TraceIdentifier, id, ownerUserId, req.Title, req.RoleHint, skills, now);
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
        return Results.Created($"/api/v1/activities/cards/{id}", ApiOkResponse<ActivityCardDto>.Success(ToDto(entity), ctx.TraceIdentifier));
    }

    var card = new ActivityCardDto(id, ownerUserId, ownerPhone, req.Title, req.Summary, req.RoleHint, skills, "pending_human_review", null, now);
    cards[id] = card;
    return Results.Created($"/api/v1/activities/cards/{id}", ApiOkResponse<ActivityCardDto>.Success(card, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.Authenticated);

api.MapPost("/cards/{id}/archive", async (string id, HttpContext ctx) =>
{
    var now = DateTimeOffset.UtcNow;
    var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
    if (db is not null)
    {
        var entity = await db.ActivityCards.FirstOrDefaultAsync(c => c.Id == id);
        if (entity is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "کارت فعالیت یافت نشد.", 404, ctx.TraceIdentifier));
        if (!ctx.User.IsAdminOrDeveloper() && entity.UserId != ctx.User.GetUserId() && entity.OwnerPhone != ctx.User.GetPhone())
            return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "فقط مالک کارت یا مدیر مجاز به آرشیو هستند.", 403, ctx.TraceIdentifier), statusCode: 403);
        entity.ArchivedAtUtc = now;
        entity.UpdatedAtUtc = now;
        await db.SaveChangesAsync();
        return Results.Ok(ApiOkResponse<ActivityCardDto>.Success(ToDto(entity), ctx.TraceIdentifier));
    }

    if (!cards.TryGetValue(id, out var existing))
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "کارت فعالیت یافت نشد.", 404, ctx.TraceIdentifier));
    if (!ctx.User.IsAdminOrDeveloper() && existing.UserId != ctx.User.GetUserId() && existing.OwnerPhone != ctx.User.GetPhone())
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "فقط مالک کارت یا مدیر مجاز به آرشیو هستند.", 403, ctx.TraceIdentifier), statusCode: 403);
    var updated = existing with { ArchivedAt = now };
    cards[id] = updated;
    return Results.Ok(ApiOkResponse<ActivityCardDto>.Success(updated, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.Authenticated);

api.MapPost("/cards/{id}/unarchive", async (string id, HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
    if (db is not null)
    {
        var entity = await db.ActivityCards.FirstOrDefaultAsync(c => c.Id == id);
        if (entity is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "کارت فعالیت یافت نشد.", 404, ctx.TraceIdentifier));
        if (!ctx.User.IsAdminOrDeveloper() && entity.UserId != ctx.User.GetUserId() && entity.OwnerPhone != ctx.User.GetPhone())
            return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "فقط مالک کارت یا مدیر مجاز به خروج از آرشیو هستند.", 403, ctx.TraceIdentifier), statusCode: 403);
        entity.ArchivedAtUtc = null;
        entity.UpdatedAtUtc = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync();
        return Results.Ok(ApiOkResponse<ActivityCardDto>.Success(ToDto(entity), ctx.TraceIdentifier));
    }

    if (!cards.TryGetValue(id, out var existing))
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "کارت فعالیت یافت نشد.", 404, ctx.TraceIdentifier));
    if (!ctx.User.IsAdminOrDeveloper() && existing.UserId != ctx.User.GetUserId() && existing.OwnerPhone != ctx.User.GetPhone())
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "فقط مالک کارت یا مدیر مجاز به خروج از آرشیو هستند.", 403, ctx.TraceIdentifier), statusCode: 403);
    var updated = existing with { ArchivedAt = null };
    cards[id] = updated;
    return Results.Ok(ApiOkResponse<ActivityCardDto>.Success(updated, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.Authenticated);

api.MapDelete("/cards/{id}", async (string id, HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<ProfileActivityDbContext>();
    if (db is not null)
    {
        var entity = await db.ActivityCards.FirstOrDefaultAsync(c => c.Id == id);
        if (entity is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "کارت فعالیت یافت نشد.", 404, ctx.TraceIdentifier));
        if (!ctx.User.IsAdminOrDeveloper() && entity.UserId != ctx.User.GetUserId() && entity.OwnerPhone != ctx.User.GetPhone())
            return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "فقط مالک کارت یا مدیر مجاز به حذف هستند.", 403, ctx.TraceIdentifier), statusCode: 403);
        var remaining = await db.ActivityCards.CountAsync(c => c.UserId == entity.UserId && c.Id != id && c.ArchivedAtUtc == null);
        db.ActivityCards.Remove(entity);
        var evt = new ActivityCardDeletedEvent($"evt-{Guid.NewGuid():N}"[..16], ctx.TraceIdentifier, id, null, entity.UserId, remaining, DateTimeOffset.UtcNow);
        db.OutboxMessages.Add(new OutboxMessageEntity
        {
            Id = evt.EventId,
            EventType = evt.EventType,
            CorrelationId = evt.CorrelationId,
            IdempotencyKey = evt.IdempotencyKey,
            PayloadJson = JsonSerializer.Serialize(evt),
            Status = OutboxStatuses.Pending,
            OccurredAtUtc = evt.OccurredAtUtc,
        });
        await db.SaveChangesAsync();
        return Results.Ok(ApiOkResponse<object>.Success(new { deleted = true, cardId = id }, ctx.TraceIdentifier));
    }

    if (!cards.TryGetValue(id, out var existing))
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "کارت فعالیت یافت نشد.", 404, ctx.TraceIdentifier));
    if (!ctx.User.IsAdminOrDeveloper() && existing.UserId != ctx.User.GetUserId() && existing.OwnerPhone != ctx.User.GetPhone())
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "فقط مالک کارت یا مدیر مجاز به حذف هستند.", 403, ctx.TraceIdentifier), statusCode: 403);
    cards.TryRemove(id, out _);
    return Results.Ok(ApiOkResponse<object>.Success(new { deleted = true, cardId = id }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.Authenticated);

app.MapGroupsAndCollaborationEndpoints();
app.Run();

public partial class Program;

record ActivityCardDto(string Id, string UserId, string OwnerPhone, string Title, string Summary, string RoleHint, IReadOnlyList<string> Skills, string PublishStatus, DateTimeOffset? ArchivedAt, DateTimeOffset CreatedAt);
record CreateActivityCardRequest(string Title, string Summary, string RoleHint, IReadOnlyList<string>? Skills, string? OwnerPhone = null, string? UserId = null);
