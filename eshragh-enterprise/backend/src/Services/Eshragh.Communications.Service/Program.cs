using System.Collections.Concurrent;
using System.Text.Json;
using Eshragh.BuildingBlocks.Contracts.Common;
using Eshragh.BuildingBlocks.Contracts.Events;
using Eshragh.BuildingBlocks.Infrastructure.Integrations;
using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Eshragh.BuildingBlocks.Infrastructure.Observability;
using Eshragh.BuildingBlocks.Infrastructure.Persistence;
using Eshragh.BuildingBlocks.Infrastructure.Security;
using Eshragh.Communications.Service.Data;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://localhost:5106");

var storageOptions = builder.Configuration.GetSection(StorageOptions.SectionName).Get<StorageOptions>() ?? new StorageOptions();
var outboxOptions = builder.Services.AddEshraghOutboxRelay<CommunicationsDbContext>(builder.Configuration, storageOptions.IsPostgresEnabled);
ProductionStartupGuard.EnforceOrThrow(builder.Environment, storageOptions, outboxOptions, requireDatabase: true);

if (storageOptions.IsPostgresEnabled)
{
    builder.Services.AddDbContext<CommunicationsDbContext>(o => o.UseNpgsql(storageOptions.PostgresConnectionString));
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
        await db.SaveChangesAsync();
        return Results.Ok(ApiOkResponse<SupportTicketDto>.Success(new SupportTicketDto(entity.Id, entity.TrackingCode, entity.ReporterPhone, entity.Subject, entity.Description, entity.Status, entity.AdminNote, entity.CreatedAtUtc), ctx.TraceIdentifier));
    }

    if (!tickets.TryGetValue(id, out var existing))
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "تیکت پشتیبانی یافت نشد.", 404, ctx.TraceIdentifier));
    var updated = existing with { AdminNote = req.AdminNote, Status = string.IsNullOrWhiteSpace(req.Status) ? "resolved" : req.Status };
    tickets[id] = updated;
    return Results.Ok(ApiOkResponse<SupportTicketDto>.Success(updated, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

app.Run();

record AnnouncementDto(string Id, string Title, string Body, bool SendViaBale, DateTimeOffset CreatedAt);
record CreateAnnouncementRequest(string Title, string Body, bool SendViaBale);
record UpdateAnnouncementRequest(string Title, string Body);
record SupportTicketDto(string Id, string TrackingCode, string ReporterPhone, string Subject, string Description, string Status, string? AdminNote, DateTimeOffset CreatedAt);
record CreateSupportTicketRequest(string Subject, string Description, string? ReporterPhone = null);
record ReplySupportTicketRequest(string AdminNote, string Status);
