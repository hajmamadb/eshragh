using System.Collections.Concurrent;
using System.Text.Json;
using Eshragh.BuildingBlocks.Contracts.Common;
using Eshragh.BuildingBlocks.Contracts.Events;
using Eshragh.BuildingBlocks.Contracts.Notifications;
using Eshragh.BuildingBlocks.Infrastructure.Integrations;
using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Eshragh.BuildingBlocks.Infrastructure.Notifications;
using Eshragh.BuildingBlocks.Infrastructure.Observability;
using Eshragh.BuildingBlocks.Infrastructure.Persistence;
using Eshragh.BuildingBlocks.Infrastructure.Security;
using Eshragh.Communications.Service.BackgroundServices;
using Eshragh.Communications.Service.Data;
using Eshragh.Communications.Service.Endpoints;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://localhost:5106");

var storageOptions = builder.Configuration.GetSection(StorageOptions.SectionName).Get<StorageOptions>() ?? new StorageOptions();
var outboxOptions = builder.Services.AddEshraghOutboxRelay<CommunicationsDbContext>(builder.Configuration, storageOptions.IsPostgresEnabled);
ProductionStartupGuard.EnforceOrThrow(builder.Environment, storageOptions, outboxOptions, requireDatabase: true);

if (storageOptions.IsPostgresEnabled)
{
    builder.Services.AddDbContext<CommunicationsDbContext>(o => o.UseNpgsql(storageOptions.PostgresConnectionString));
    builder.Services.AddHostedService<NotificationOutboxHostedService>();
}
builder.Services.AddEshraghIntegrations(builder.Configuration);
builder.Services.AddEshraghAuth(builder.Configuration, builder.Environment, useHttpSessionValidator: true);
builder.AddEshraghObservability("Eshragh.Communications.Service");

var app = builder.Build();
app.UseEshraghCorrelationId();
app.UseEshraghAuth();
app.MapOutboxDiagnostics<CommunicationsDbContext>();

var announcements = new ConcurrentDictionary<string, AnnouncementDto>();
var tickets = new ConcurrentDictionary<string, SupportTicketDto>();

announcements["ann-1"] = new AnnouncementDto("ann-1", "راه‌اندازی مرکز اختصاصی اطلاعیه‌ها و پیام‌ها", "از این پس تمام اطلاعیه‌های سامانه، نتایج احراز هوشمند و پیگیری تیکت‌های پشتیبانی در یک صفحه یکپارچه در دسترس هستند.", true, DateTimeOffset.UtcNow.AddHours(-5));
tickets["tkt-1"] = new SupportTicketDto("tkt-1", "ESH-40821", "09112713098", "پیگیری اتصال ربات بله", "دکمه تأیید ورود به اشراق در ربات بله را بررسی کردم، عالی کار می‌کند.", "resolved", "ممنون از گزارش شما! پروتکل دکمه شیشه‌ای و لینک یک‌بارمصرف ۶۰ ثانیه‌ای فعال است.", DateTimeOffset.UtcNow.AddDays(-2));

app.MapGet("/health/live", () => Results.Ok(new { status = "healthy", service = "Eshragh.Communications.Service" }));
app.MapEshraghReadyHealth<CommunicationsDbContext>(storageOptions, outboxOptions);

app.MapPost("/internal/events", async (InternalEventEnvelope envelope, HttpContext ctx) =>
{
    if (!OutboxRelayExtensions.ValidateInternalEventKey(ctx, outboxOptions))
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "کلید رویداد داخلی نامعتبر است.", 403, ctx.TraceIdentifier), statusCode: 403);

    var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
    if (db is null)
        return Results.Ok(new { ok = true, mode = "in-memory", handled = false });

    const string consumerName = "Communications";
    if (await db.InboxMessages.AnyAsync(m => m.ConsumerName == consumerName && m.IdempotencyKey == envelope.IdempotencyKey))
        return Results.Ok(new { ok = true, deduplicated = true });

    var now = DateTimeOffset.UtcNow;
    using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(envelope.PayloadJson) ? "{}" : envelope.PayloadJson);
    var root = doc.RootElement;
    var targetUserId = root.TryGetProperty("UserId", out var uidEl) ? uidEl.GetString() ?? "" : "";
    var targetPhone = root.TryGetProperty("UserPhone", out var phEl)
        ? phEl.GetString() ?? ""
        : (targetUserId.StartsWith("usr-", StringComparison.Ordinal) ? targetUserId[4..] : targetUserId);

    void AddNotif(string category, string title, string body, string severity = "info", string priority = "normal", string source = "system", string? actionUrl = null, string? entityId = null)
    {
        if (string.IsNullOrWhiteSpace(targetUserId) && string.IsNullOrWhiteSpace(targetPhone)) return;
        db.UserNotifications.Add(new UserNotificationEntity
        {
            Id = $"ntf-{Guid.NewGuid():N}"[..14],
            UserId = targetUserId,
            UserPhone = targetPhone,
            Category = category,
            Priority = priority,
            Source = source,
            Title = title,
            Body = body,
            Severity = severity,
            ActionUrl = actionUrl,
            RelatedEntityId = entityId,
            CreatedAtUtc = now,
        });
    }

    var outboxStore = new EfNotificationOutboxStore(db);
    var templateRows = await db.MessageTemplates.AsNoTracking().ToListAsync();
    MessageTemplateDefinition? ResolveTemplate(string code)
    {
        var row = templateRows.FirstOrDefault(t => string.Equals(t.Code, code, StringComparison.OrdinalIgnoreCase));
        if (row is not null)
        {
            var vars = JsonSerializer.Deserialize<string[]>(string.IsNullOrWhiteSpace(row.VariablesJson) ? "[]" : row.VariablesJson) ?? [];
            return new MessageTemplateDefinition(row.Code, row.Channel, row.Language, row.Title, row.Body, vars, row.Version, row.Enabled);
        }
        return DefaultMessageTemplates.Get(code);
    }

    var chatIdFromPayload = root.TryGetProperty("BaleChatId", out var chEl) ? chEl.GetString() : null;

    switch (envelope.EventType)
    {
        case "UserRegistered":
        {
            await NotificationOutboxEngine.EnqueueForEventAsync(
                outboxStore, "user.registered", envelope.IdempotencyKey, targetUserId, targetPhone, chatIdFromPayload,
                new Dictionary<string, string> { ["userName"] = "کاربر جدید" }, ResolveTemplate);
            break;
        }
        case "ProfileCompleted":
        {
            var name = root.TryGetProperty("FullName", out var fn) ? fn.GetString() ?? "کاربر" : "کاربر";
            AddNotif("system", "تکمیل اطلاعات پروفایل کاربری", $"{name} عزیز، پروفایل شما با موفقیت تکمیل شد.", "success", "normal", "ProfileCompleted", "/dashboard");
            break;
        }
        case "VerificationFieldDecided":
        {
            var fieldKey = root.TryGetProperty("FieldKey", out var fk) ? fk.GetString() ?? "" : "";
            var decision = root.TryGetProperty("Decision", out var d) ? d.GetString() ?? "" : "";
            var mappedEvent = decision switch
            {
                "verified_by_human" => "verification.approved",
                "rejected_by_human" => "verification.rejected",
                "needs_document" => "verification.needs_document",
                "needs_revision" => "verification.needs_revision",
                _ => null,
            };
            if (mappedEvent is not null)
            {
                await NotificationOutboxEngine.EnqueueForEventAsync(
                    outboxStore, mappedEvent, envelope.IdempotencyKey, targetUserId, targetPhone, chatIdFromPayload,
                    new Dictionary<string, string> { ["activityTitle"] = fieldKey, ["actionUrl"] = "/my-page" }, ResolveTemplate);
            }
            break;
        }
        case "CaseFinalDecided":
        {
            var decision = root.TryGetProperty("Decision", out var d) ? d.GetString() ?? "" : "";
            var mappedEvent = decision == "approved" ? "verification.approved" : "verification.rejected";
            await NotificationOutboxEngine.EnqueueForEventAsync(
                outboxStore, mappedEvent, envelope.IdempotencyKey, targetUserId, targetPhone, chatIdFromPayload,
                new Dictionary<string, string> { ["activityTitle"] = "پرونده احراز", ["actionUrl"] = "/my-page" }, ResolveTemplate);
            break;
        }
        case "PerformanceEvaluated":
        {
            var grade = root.TryGetProperty("Grade", out var g) ? g.GetString() ?? "" : "";
            var score = root.TryGetProperty("FinalScore", out var s) ? s.ToString() : "";
            await NotificationOutboxEngine.EnqueueForEventAsync(
                outboxStore, "evaluation.completed", envelope.IdempotencyKey, targetUserId, targetPhone, chatIdFromPayload,
                new Dictionary<string, string> { ["score"] = score, ["grade"] = grade }, ResolveTemplate);
            break;
        }
        case "PointsAwarded":
        {
            var amount = root.TryGetProperty("Amount", out var am) ? am.ToString() : "0";
            var reason = root.TryGetProperty("Reason", out var rs) ? rs.GetString() ?? "فعالیت" : "فعالیت";
            await NotificationOutboxEngine.EnqueueForEventAsync(
                outboxStore, "points.awarded", envelope.IdempotencyKey, targetUserId, targetPhone, chatIdFromPayload,
                new Dictionary<string, string> { ["points"] = amount, ["reason"] = reason }, ResolveTemplate);
            break;
        }
        case "BadgeAwarded":
        {
            var badgeTitle = root.TryGetProperty("BadgeTitle", out var bt) ? bt.GetString() ?? "نشان تخصصی" : "نشان تخصصی";
            await NotificationOutboxEngine.EnqueueForEventAsync(
                outboxStore, "badge.awarded", envelope.IdempotencyKey, targetUserId, targetPhone, chatIdFromPayload,
                new Dictionary<string, string> { ["badgeTitle"] = badgeTitle }, ResolveTemplate);
            break;
        }
        case "BaleLoginApproved":
        {
            await NotificationOutboxEngine.EnqueueForEventAsync(
                outboxStore, "bale.login.approved", envelope.IdempotencyKey, targetUserId, targetPhone, chatIdFromPayload,
                new Dictionary<string, string> { ["userName"] = "کاربر" }, ResolveTemplate);
            break;
        }
        case "BaleMagicLinkConsumed":
        {
            await NotificationOutboxEngine.EnqueueForEventAsync(
                outboxStore, "bale.magic_link.consumed", envelope.IdempotencyKey, targetUserId, targetPhone, chatIdFromPayload,
                new Dictionary<string, string> { ["userName"] = "کاربر" }, ResolveTemplate);
            break;
        }
        case "RenewalReviewed":
        {
            var decision = root.TryGetProperty("Decision", out var d) ? d.GetString() ?? "" : "";
            AddNotif("renewal", "نتیجه بررسی تمدید اعتبار", $"درخواست تمدید شما به وضعیت {decision} تغییر یافت.", "info", "normal", "RenewalReviewed", "/my-page");
            break;
        }
        case "NotificationDispatched":
        {
            var cat = root.TryGetProperty("Category", out var c) ? c.GetString() ?? "points" : "points";
            var ttl = root.TryGetProperty("Title", out var t) ? t.GetString() ?? "اعلان جدید" : "اعلان جدید";
            var bdy = root.TryGetProperty("Body", out var b) ? b.GetString() ?? "" : "";
            var url = root.TryGetProperty("ActionUrl", out var u) ? u.GetString() : null;
            AddNotif(cat, ttl, bdy, "info", "normal", "NotificationDispatched", url);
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

var api = app.MapGroup("/api/v1/communications");

api.MapGet("/announcements", async (HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
    if (db is not null)
    {
        var items = (await db.Announcements.AsNoTracking().OrderByDescending(a => a.CreatedAtUtc).ToListAsync())
            .Select(a => new AnnouncementDto(a.Id, a.Title, a.Body, a.SendViaBale, a.CreatedAtUtc)).ToList();
        return Results.Ok(ApiOkResponse<object>.Success(new { items }, ctx.TraceIdentifier));
    }
    return Results.Ok(ApiOkResponse<object>.Success(new { items = announcements.Values.OrderByDescending(a => a.CreatedAt).ToList() }, ctx.TraceIdentifier));
});

api.MapPost("/announcements", async (CreateAnnouncementRequest req, HttpContext ctx) =>
{
    var id = $"ann-{Guid.NewGuid():N}"[..10];
    var now = DateTimeOffset.UtcNow;
    var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
    if (db is not null)
    {
        var entity = new AnnouncementEntity { Id = id, Title = req.Title, Body = req.Body, SendViaBale = req.SendViaBale, CreatedBy = ctx.User.GetUserId(), CreatedAtUtc = now };
        db.Announcements.Add(entity);
        db.UserNotifications.Add(new UserNotificationEntity
        {
            Id = $"ntf-{Guid.NewGuid():N}"[..14],
            UserId = "*",
            UserPhone = "*",
            Category = "announcements",
            Priority = "normal",
            Source = "announcement.published",
            Title = req.Title,
            Body = req.Body,
            Severity = "info",
            ActionUrl = "/notifications",
            RelatedEntityId = id,
            CreatedAtUtc = now,
        });
        var evt = new AnnouncementPublishedEvent($"evt-{Guid.NewGuid():N}"[..16], ctx.TraceIdentifier, id, req.Title, req.SendViaBale, now);
        db.OutboxMessages.Add(new OutboxMessageEntity { Id = evt.EventId, EventType = evt.EventType, CorrelationId = evt.CorrelationId, IdempotencyKey = evt.IdempotencyKey, PayloadJson = JsonSerializer.Serialize(evt), Status = OutboxStatuses.Pending, OccurredAtUtc = now });
        await db.SaveChangesAsync();
        return Results.Created($"/api/v1/communications/announcements/{id}", ApiOkResponse<AnnouncementDto>.Success(new AnnouncementDto(id, req.Title, req.Body, req.SendViaBale, now), ctx.TraceIdentifier));
    }

    var dto = new AnnouncementDto(id, req.Title, req.Body, req.SendViaBale, now);
    announcements[id] = dto;
    return Results.Created($"/api/v1/communications/announcements/{id}", ApiOkResponse<AnnouncementDto>.Success(dto, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapPut("/announcements/{id}", async (string id, UpdateAnnouncementRequest req, HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
    if (db is not null)
    {
        var entity = await db.Announcements.FirstOrDefaultAsync(a => a.Id == id);
        if (entity is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "اطلاعیه مورد نظر یافت نشد.", 404, ctx.TraceIdentifier));
        if (!string.IsNullOrWhiteSpace(req.Title)) entity.Title = req.Title.Trim();
        if (!string.IsNullOrWhiteSpace(req.Body)) entity.Body = req.Body.Trim();
        await db.SaveChangesAsync();
        return Results.Ok(ApiOkResponse<AnnouncementDto>.Success(new AnnouncementDto(entity.Id, entity.Title, entity.Body, entity.SendViaBale, entity.CreatedAtUtc), ctx.TraceIdentifier));
    }

    if (!announcements.TryGetValue(id, out var existing))
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "اطلاعیه مورد نظر یافت نشد.", 404, ctx.TraceIdentifier));
    var updated = existing with
    {
        Title = string.IsNullOrWhiteSpace(req.Title) ? existing.Title : req.Title.Trim(),
        Body = string.IsNullOrWhiteSpace(req.Body) ? existing.Body : req.Body.Trim(),
    };
    announcements[id] = updated;
    return Results.Ok(ApiOkResponse<AnnouncementDto>.Success(updated, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapDelete("/announcements/{id}", async (string id, HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
    if (db is not null)
    {
        var entity = await db.Announcements.FirstOrDefaultAsync(a => a.Id == id);
        if (entity is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "اطلاعیه مورد نظر یافت نشد.", 404, ctx.TraceIdentifier));
        db.Announcements.Remove(entity);
        await db.SaveChangesAsync();
        return Results.Ok(ApiOkResponse<object>.Success(new { deleted = true, id }, ctx.TraceIdentifier));
    }

    if (!announcements.TryRemove(id, out _))
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "اطلاعیه مورد نظر یافت نشد.", 404, ctx.TraceIdentifier));
    return Results.Ok(ApiOkResponse<object>.Success(new { deleted = true, id }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapGet("/support", async (string? status, HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
    IEnumerable<SupportTicketDto> items;
    if (db is not null)
    {
        var rows = await db.SupportTickets.AsNoTracking().OrderByDescending(t => t.CreatedAtUtc).ToListAsync();
        items = rows.Select(t => new SupportTicketDto(t.Id, t.TrackingCode, t.ReporterPhone, t.Subject, t.Description, t.Status, t.AdminNote, t.CreatedAtUtc));
    }
    else
    {
        items = tickets.Values.OrderByDescending(t => t.CreatedAt);
    }

    if (!string.IsNullOrWhiteSpace(status) && status != "all")
    {
        if (string.Equals(status, "open", StringComparison.OrdinalIgnoreCase))
            items = items.Where(t => t.Status != "resolved" && t.Status != "rejected");
        else
            items = items.Where(t => string.Equals(t.Status, status, StringComparison.OrdinalIgnoreCase));
    }
    return Results.Ok(ApiOkResponse<object>.Success(new { items = items.ToList() }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapGet("/support/mine", async (string? userPhone, HttpContext ctx) =>
{
    if (!EshraghUserContext.EnsureMatchesSessionUser(ctx.User, null, userPhone))
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه مشاهده تیکت‌های کاربر دیگر را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);

    var phone = ctx.User.GetPhone();
    var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
    if (db is not null)
    {
        var items = (await db.SupportTickets.AsNoTracking().Where(t => t.ReporterPhone == phone).OrderByDescending(t => t.CreatedAtUtc).ToListAsync())
            .Select(t => new SupportTicketDto(t.Id, t.TrackingCode, t.ReporterPhone, t.Subject, t.Description, t.Status, t.AdminNote, t.CreatedAtUtc)).ToList();
        return Results.Ok(ApiOkResponse<object>.Success(new { items }, ctx.TraceIdentifier));
    }
    return Results.Ok(ApiOkResponse<object>.Success(new { items = tickets.Values.Where(t => t.ReporterPhone == phone).OrderByDescending(t => t.CreatedAt).ToList() }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.Authenticated);

api.MapPost("/support", async (CreateSupportTicketRequest req, HttpContext ctx) =>
{
    if (!EshraghUserContext.EnsureMatchesSessionUser(ctx.User, null, req.ReporterPhone))
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "ثبت تیکت به نام کاربر دیگر مجاز نیست.", 403, ctx.TraceIdentifier), statusCode: 403);

    var reporterPhone = ctx.User.GetPhone();
    var reporterName = ctx.User.GetFullName();
    var id = $"tkt-{Guid.NewGuid():N}"[..10];
    var code = $"ESH-{Random.Shared.Next(10000, 99999)}";
    var now = DateTimeOffset.UtcNow;

    var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
    if (db is not null)
    {
        var entity = new SupportTicketEntity { Id = id, TrackingCode = code, ReporterPhone = reporterPhone, ReporterName = reporterName, Subject = req.Subject, Description = req.Description, Status = "new", CreatedAtUtc = now, UpdatedAtUtc = now };
        db.SupportTickets.Add(entity);
        var evt = new SupportTicketCreatedEvent($"evt-{Guid.NewGuid():N}"[..16], ctx.TraceIdentifier, id, code, reporterPhone, now);
        db.OutboxMessages.Add(new OutboxMessageEntity { Id = evt.EventId, EventType = evt.EventType, CorrelationId = evt.CorrelationId, IdempotencyKey = evt.IdempotencyKey, PayloadJson = JsonSerializer.Serialize(evt), Status = OutboxStatuses.Pending, OccurredAtUtc = now });
        await db.SaveChangesAsync();
        return Results.Created($"/api/v1/communications/support/{id}", ApiOkResponse<SupportTicketDto>.Success(new SupportTicketDto(id, code, reporterPhone, req.Subject, req.Description, "new", null, now), ctx.TraceIdentifier));
    }

    var dto = new SupportTicketDto(id, code, reporterPhone, req.Subject, req.Description, "new", null, now);
    tickets[id] = dto;
    return Results.Created($"/api/v1/communications/support/{id}", ApiOkResponse<SupportTicketDto>.Success(dto, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.Authenticated);

api.MapPatch("/support/{id}", async (string id, ReplySupportTicketRequest req, HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
    if (db is not null)
    {
        var entity = await db.SupportTickets.FirstOrDefaultAsync(t => t.Id == id);
        if (entity is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "تیکت پشتیبانی یافت نشد.", 404, ctx.TraceIdentifier));
        entity.AdminNote = req.AdminNote;
        entity.Status = string.IsNullOrWhiteSpace(req.Status) ? "resolved" : req.Status;
        entity.UpdatedAtUtc = DateTimeOffset.UtcNow;
        var outboxStore = new EfNotificationOutboxStore(db);
        await NotificationOutboxEngine.EnqueueForEventAsync(
            outboxStore,
            "ticket.replied",
            $"{entity.Id}::{entity.UpdatedAtUtc.ToUnixTimeSeconds()}",
            $"usr-{entity.ReporterPhone}",
            entity.ReporterPhone,
            null,
            new Dictionary<string, string>
            {
                ["trackingCode"] = entity.TrackingCode,
                ["replySummary"] = req.AdminNote.Length > 100 ? req.AdminNote[..100] + "…" : req.AdminNote,
                ["actionUrl"] = "/notifications",
            });
        await db.SaveChangesAsync();
        return Results.Ok(ApiOkResponse<SupportTicketDto>.Success(new SupportTicketDto(entity.Id, entity.TrackingCode, entity.ReporterPhone, entity.Subject, entity.Description, entity.Status, entity.AdminNote, entity.CreatedAtUtc), ctx.TraceIdentifier));
    }

    if (!tickets.TryGetValue(id, out var existing))
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "تیکت پشتیبانی یافت نشد.", 404, ctx.TraceIdentifier));
    var updated = existing with { AdminNote = req.AdminNote, Status = string.IsNullOrWhiteSpace(req.Status) ? "resolved" : req.Status };
    tickets[id] = updated;
    return Results.Ok(ApiOkResponse<SupportTicketDto>.Success(updated, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapGet("/templates", async (HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
    if (db is null)
        return Results.Ok(ApiOkResponse<object>.Success(new { items = DefaultMessageTemplates.All }, ctx.TraceIdentifier));

    var rows = await db.MessageTemplates.AsNoTracking().OrderBy(t => t.Code).ToListAsync();
    if (rows.Count == 0)
        return Results.Ok(ApiOkResponse<object>.Success(new { items = DefaultMessageTemplates.All }, ctx.TraceIdentifier));

    var items = rows.Select(r => new
    {
        code = r.Code,
        channel = r.Channel,
        language = r.Language,
        title = r.Title,
        body = r.Body,
        variables = JsonSerializer.Deserialize<string[]>(string.IsNullOrWhiteSpace(r.VariablesJson) ? "[]" : r.VariablesJson) ?? [],
        version = r.Version,
        enabled = r.Enabled,
        updatedAtUtc = r.UpdatedAtUtc,
    }).ToList();
    return Results.Ok(ApiOkResponse<object>.Success(new { items }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapPut("/templates/{code}", async (string code, UpdateMessageTemplateRequest req, HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
    if (db is null)
        return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "ویرایش الگو نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

    var entity = await db.MessageTemplates.FirstOrDefaultAsync(t => t.Code == code);
    if (entity is null)
    {
        var seed = DefaultMessageTemplates.Get(code);
        if (seed is null)
            return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "الگوی پیام یافت نشد.", 404, ctx.TraceIdentifier));

        entity = new MessageTemplateEntity
        {
            Code = seed.Code,
            Channel = seed.Channel,
            Language = seed.Language,
            Title = seed.Title,
            Body = seed.Body,
            VariablesJson = JsonSerializer.Serialize(seed.Variables),
            Version = seed.Version,
            Enabled = seed.Enabled,
        };
        db.MessageTemplates.Add(entity);
    }

    if (!string.IsNullOrWhiteSpace(req.Title)) entity.Title = req.Title.Trim();
    if (!string.IsNullOrWhiteSpace(req.Body)) entity.Body = req.Body.Trim();
    if (req.Enabled.HasValue) entity.Enabled = req.Enabled.Value;
    entity.Version += 1;
    entity.UpdatedAtUtc = DateTimeOffset.UtcNow;
    await db.SaveChangesAsync();
    return Results.Ok(ApiOkResponse<object>.Success(entity, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapGet("/outbox", async (string? status, HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
    if (db is null)
        return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>(), counts = new { queued = 0, sent = 0, failed = 0, deadLetter = 0 } }, ctx.TraceIdentifier));

    var query = db.NotificationOutbox.AsNoTracking().AsQueryable();
    if (!string.IsNullOrWhiteSpace(status) && status != "all")
        query = query.Where(x => x.Status == status);

    var items = await query.OrderByDescending(x => x.CreatedAtUtc).Take(100).ToListAsync();
    var allCounts = await db.NotificationOutbox.AsNoTracking()
        .GroupBy(x => x.Status)
        .Select(g => new { Status = g.Key, Count = g.Count() })
        .ToListAsync();

    return Results.Ok(ApiOkResponse<object>.Success(new { items, counts = allCounts }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapPost("/outbox/{id}/retry", async (string id, HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
    if (db is null)
        return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

    var entity = await db.NotificationOutbox.FirstOrDefaultAsync(x => x.Id == id);
    if (entity is null)
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "رکورد صف اعلان یافت نشد.", 404, ctx.TraceIdentifier));

    entity.Status = NotificationOutboxStatuses.Queued;
    entity.AttemptCount = 0;
    entity.NextAttemptAtUtc = DateTimeOffset.UtcNow;
    entity.FailureCode = null;
    await db.SaveChangesAsync();
    return Results.Ok(ApiOkResponse<object>.Success(new { retried = true, id }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

app.MapDirectAndNotificationsEndpoints();
app.Run();

public partial class Program;

record AnnouncementDto(string Id, string Title, string Body, bool SendViaBale, DateTimeOffset CreatedAt);
record CreateAnnouncementRequest(string Title, string Body, bool SendViaBale);
record UpdateAnnouncementRequest(string Title, string Body);
record UpdateMessageTemplateRequest(string? Title, string? Body, bool? Enabled);
record SupportTicketDto(string Id, string TrackingCode, string ReporterPhone, string Subject, string Description, string Status, string? AdminNote, DateTimeOffset CreatedAt);
record CreateSupportTicketRequest(string Subject, string Description, string? ReporterPhone = null);
record ReplySupportTicketRequest(string AdminNote, string Status);
