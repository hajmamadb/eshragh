using Eshragh.BuildingBlocks.Contracts.Common;
using Eshragh.BuildingBlocks.Infrastructure.Security;
using Eshragh.Communications.Service.Data;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.Communications.Service.Endpoints;

public static class DirectAndNotificationsEndpoints
{
    private static bool IsParticipant(DirectThreadEntity thread, string phone) =>
        string.Equals(thread.ParticipantOnePhone, phone, StringComparison.Ordinal) ||
        string.Equals(thread.ParticipantTwoPhone, phone, StringComparison.Ordinal);

    private static (string One, string Two) NormalizePair(string phoneA, string phoneB) =>
        string.CompareOrdinal(phoneA, phoneB) <= 0 ? (phoneA, phoneB) : (phoneB, phoneA);

    public static void MapDirectAndNotificationsEndpoints(this WebApplication app)
    {
        var direct = app.MapGroup("/api/v1/direct").RequireAuthorization(EshraghPolicies.Authenticated);

        direct.MapGet("/threads", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>() }, ctx.TraceIdentifier));
            var phone = ctx.User.GetPhone();

            var threads = await db.DirectThreads.AsNoTracking()
                .Where(t => t.ParticipantOnePhone == phone || t.ParticipantTwoPhone == phone)
                .OrderByDescending(t => t.UpdatedAtUtc)
                .ToListAsync();

            var threadIds = threads.Select(t => t.Id).ToHashSet(StringComparer.Ordinal);
            var msgs = (await db.DirectMessages.AsNoTracking().ToListAsync())
                .Where(m => threadIds.Contains(m.ThreadId))
                .ToList();

            var items = threads.Select(t =>
            {
                var threadMsgs = msgs.Where(m => m.ThreadId == t.Id).OrderByDescending(m => m.SentAtUtc).ToList();
                var last = threadMsgs.FirstOrDefault();
                var unread = threadMsgs.Count(m => m.RecipientPhone == phone && m.ReadAtUtc is null);
                var otherPhone = t.ParticipantOnePhone == phone ? t.ParticipantTwoPhone : t.ParticipantOnePhone;
                var archived = t.ParticipantOnePhone == phone ? t.ArchivedByOne : t.ArchivedByTwo;
                return new
                {
                    id = t.Id,
                    subject = t.Subject,
                    participantPhone = otherPhone,
                    unreadCount = unread,
                    archived,
                    lastMessage = last?.BodyText ?? string.Empty,
                    lastMessageAtUtc = last?.SentAtUtc ?? t.UpdatedAtUtc,
                    updatedAtUtc = t.UpdatedAtUtc,
                };
            }).ToList();

            return Results.Ok(ApiOkResponse<object>.Success(new { items }, ctx.TraceIdentifier));
        });

        direct.MapPost("/threads", async (CreateDirectThreadRequest req, HttpContext ctx) =>
        {
            var recipient = (req.RecipientPhone ?? string.Empty).Trim();
            if (recipient.Length < 10)
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "شماره گیرنده معتبر نیست.", 400, ctx.TraceIdentifier));

            var sender = ctx.User.GetPhone();
            if (string.Equals(sender, recipient, StringComparison.Ordinal))
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "ایجاد گفت‌وگو با خودتان مجاز نیست.", 400, ctx.TraceIdentifier));

            var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var (one, two) = NormalizePair(sender, recipient);
            var existing = await db.DirectThreads.FirstOrDefaultAsync(t => t.ParticipantOnePhone == one && t.ParticipantTwoPhone == two);
            var now = DateTimeOffset.UtcNow;

            if (existing is null)
            {
                existing = new DirectThreadEntity
                {
                    Id = $"thr-{Guid.NewGuid():N}"[..12],
                    ParticipantOnePhone = one,
                    ParticipantTwoPhone = two,
                    Subject = (req.Subject ?? string.Empty).Trim(),
                    UpdatedAtUtc = now,
                };
                db.DirectThreads.Add(existing);
            }

            if (!string.IsNullOrWhiteSpace(req.InitialMessage))
            {
                var body = req.InitialMessage.Trim();
                db.DirectMessages.Add(new DirectMessageEntity
                {
                    Id = $"dm-{Guid.NewGuid():N}"[..12],
                    ThreadId = existing.Id,
                    SenderPhone = sender,
                    RecipientPhone = recipient,
                    BodyText = body,
                    SentAtUtc = now,
                });
                db.UserNotifications.Add(new UserNotificationEntity
                {
                    Id = $"ntf-{Guid.NewGuid():N}"[..14],
                    UserPhone = recipient,
                    Category = "direct_message",
                    Title = "پیام مستقیم جدید",
                    Body = body.Length > 80 ? body[..80] + "…" : body,
                    Severity = "info",
                    ActionUrl = $"/direct?thread={existing.Id}",
                    RelatedEntityId = existing.Id,
                    CreatedAtUtc = now,
                });
                existing.UpdatedAtUtc = now;
            }

            await db.SaveChangesAsync();
            return Results.Created($"/api/v1/direct/threads/{existing.Id}", ApiOkResponse<object>.Success(existing, ctx.TraceIdentifier));
        });

        direct.MapGet("/threads/{id}", async (string id, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
            if (db is null) return Results.NotFound();
            var thread = await db.DirectThreads.AsNoTracking().FirstOrDefaultAsync(t => t.Id == id);
            if (thread is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "گفت‌وگو یافت نشد.", 404, ctx.TraceIdentifier));
            if (!ctx.User.IsAdminOrDeveloper() && !IsParticipant(thread, ctx.User.GetPhone()))
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه دسترسی به این گفت‌وگو را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);
            return Results.Ok(ApiOkResponse<object>.Success(thread, ctx.TraceIdentifier));
        });

        direct.MapGet("/threads/{id}/messages", async (string id, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
            if (db is null) return Results.NotFound();
            var thread = await db.DirectThreads.AsNoTracking().FirstOrDefaultAsync(t => t.Id == id);
            if (thread is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "گفت‌وگو یافت نشد.", 404, ctx.TraceIdentifier));
            if (!ctx.User.IsAdminOrDeveloper() && !IsParticipant(thread, ctx.User.GetPhone()))
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه مشاهده پیام‌های این گفت‌وگو را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);

            var messages = await db.DirectMessages.AsNoTracking()
                .Where(m => m.ThreadId == id)
                .OrderBy(m => m.SentAtUtc)
                .ToListAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { items = messages }, ctx.TraceIdentifier));
        });

        direct.MapPost("/threads/{id}/messages", async (string id, SendDirectMessageRequest req, HttpContext ctx) =>
        {
            var body = (req.Text ?? string.Empty).Trim();
            if (string.IsNullOrWhiteSpace(body))
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "متن پیام نمی‌تواند خالی باشد.", 400, ctx.TraceIdentifier));

            var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var thread = await db.DirectThreads.FirstOrDefaultAsync(t => t.Id == id);
            if (thread is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "گفت‌وگو یافت نشد.", 404, ctx.TraceIdentifier));

            var sender = ctx.User.GetPhone();
            if (!IsParticipant(thread, sender))
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه ارسال پیام در این گفت‌وگو را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);

            var recipient = thread.ParticipantOnePhone == sender ? thread.ParticipantTwoPhone : thread.ParticipantOnePhone;
            var now = DateTimeOffset.UtcNow;
            var message = new DirectMessageEntity
            {
                Id = $"dm-{Guid.NewGuid():N}"[..12],
                ThreadId = id,
                SenderPhone = sender,
                RecipientPhone = recipient,
                BodyText = body[..Math.Min(4000, body.Length)],
                SentAtUtc = now,
            };
            db.DirectMessages.Add(message);
            db.UserNotifications.Add(new UserNotificationEntity
            {
                Id = $"ntf-{Guid.NewGuid():N}"[..14],
                UserPhone = recipient,
                Category = "direct_message",
                Title = "پیام مستقیم جدید",
                Body = message.BodyText.Length > 80 ? message.BodyText[..80] + "…" : message.BodyText,
                Severity = "info",
                ActionUrl = $"/direct?thread={id}",
                RelatedEntityId = id,
                CreatedAtUtc = now,
            });
            thread.UpdatedAtUtc = now;
            await db.SaveChangesAsync();
            return Results.Created($"/api/v1/direct/threads/{id}/messages", ApiOkResponse<object>.Success(message, ctx.TraceIdentifier));
        });

        direct.MapPost("/threads/{id}/read", async (string id, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
            if (db is null) return Results.NotFound();
            var thread = await db.DirectThreads.AsNoTracking().FirstOrDefaultAsync(t => t.Id == id);
            if (thread is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "گفت‌وگو یافت نشد.", 404, ctx.TraceIdentifier));
            var phone = ctx.User.GetPhone();
            if (!IsParticipant(thread, phone))
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "دسترسی مجاز نیست.", 403, ctx.TraceIdentifier), statusCode: 403);

            var now = DateTimeOffset.UtcNow;
            var unread = await db.DirectMessages.Where(m => m.ThreadId == id && m.RecipientPhone == phone && m.ReadAtUtc == null).ToListAsync();
            foreach (var m in unread) m.ReadAtUtc = now;
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { markedRead = unread.Count }, ctx.TraceIdentifier));
        });

        direct.MapPost("/threads/{id}/archive", async (string id, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
            if (db is null) return Results.NotFound();
            var thread = await db.DirectThreads.FirstOrDefaultAsync(t => t.Id == id);
            if (thread is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "گفت‌وگو یافت نشد.", 404, ctx.TraceIdentifier));
            var phone = ctx.User.GetPhone();
            if (!IsParticipant(thread, phone))
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "دسترسی مجاز نیست.", 403, ctx.TraceIdentifier), statusCode: 403);

            if (thread.ParticipantOnePhone == phone) thread.ArchivedByOne = true;
            else thread.ArchivedByTwo = true;
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { archived = true, id }, ctx.TraceIdentifier));
        });

        void MapNotifGroup(string prefix)
        {
            var ntf = app.MapGroup(prefix).RequireAuthorization(EshraghPolicies.Authenticated);

            ntf.MapGet("/", async (string? category, string? priority, bool? unreadOnly, int? page, int? pageSize, HttpContext ctx) =>
            {
                var p = Math.Max(1, page ?? 1);
                var size = Math.Clamp(pageSize ?? 20, 1, 100);
                var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
                if (db is null)
                    return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>(), unreadCount = 0, total = 0, page = p, pageSize = size, hasMore = false }, ctx.TraceIdentifier));

                var phone = ctx.User.GetPhone();
                var userId = ctx.User.GetUserId();
                var now = DateTimeOffset.UtcNow;

                var baseQuery = db.UserNotifications.AsNoTracking()
                    .Where(n =>
                        n.DismissedAtUtc == null &&
                        (n.ExpiresAtUtc == null || n.ExpiresAtUtc > now) &&
                        (n.UserPhone == phone || n.UserId == userId || n.UserPhone == "*"));

                var unreadCount = await baseQuery.CountAsync(n => n.ReadAtUtc == null);

                var filtered = baseQuery;
                if (!string.IsNullOrWhiteSpace(category) && !string.Equals(category, "all", StringComparison.OrdinalIgnoreCase))
                    filtered = filtered.Where(n => n.Category == category.Trim());
                if (!string.IsNullOrWhiteSpace(priority) && !string.Equals(priority, "all", StringComparison.OrdinalIgnoreCase))
                    filtered = filtered.Where(n => n.Priority == priority.Trim());
                if (unreadOnly == true)
                    filtered = filtered.Where(n => n.ReadAtUtc == null);

                var total = await filtered.CountAsync();
                var items = await filtered
                    .OrderByDescending(n => n.CreatedAtUtc)
                    .Skip((p - 1) * size)
                    .Take(size)
                    .ToListAsync();

                return Results.Ok(ApiOkResponse<object>.Success(new
                {
                    items,
                    unreadCount,
                    total,
                    page = p,
                    pageSize = size,
                    hasMore = (p * size) < total,
                }, ctx.TraceIdentifier));
            });

            ntf.MapGet("/unread-count", async (HttpContext ctx) =>
            {
                var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
                if (db is null)
                    return Results.Ok(ApiOkResponse<object>.Success(new { unreadCount = 0, byCategory = new Dictionary<string, int>() }, ctx.TraceIdentifier));

                var phone = ctx.User.GetPhone();
                var userId = ctx.User.GetUserId();
                var now = DateTimeOffset.UtcNow;
                var unreadRows = await db.UserNotifications.AsNoTracking()
                    .Where(n =>
                        n.DismissedAtUtc == null &&
                        n.ReadAtUtc == null &&
                        (n.ExpiresAtUtc == null || n.ExpiresAtUtc > now) &&
                        (n.UserPhone == phone || n.UserId == userId || n.UserPhone == "*"))
                    .Select(n => n.Category)
                    .ToListAsync();

                var byCategory = unreadRows
                    .GroupBy(c => c, StringComparer.OrdinalIgnoreCase)
                    .ToDictionary(g => g.Key, g => g.Count(), StringComparer.OrdinalIgnoreCase);

                return Results.Ok(ApiOkResponse<object>.Success(new
                {
                    unreadCount = unreadRows.Count,
                    byCategory,
                }, ctx.TraceIdentifier));
            });

            ntf.MapPost("/{id}/read", async (string id, HttpContext ctx) =>
            {
                var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
                if (db is null) return Results.NotFound();
                var n = await db.UserNotifications.FirstOrDefaultAsync(x => x.Id == id);
                if (n is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "اعلان یافت نشد.", 404, ctx.TraceIdentifier));
                if (!ctx.User.IsAdminOrDeveloper() && n.UserPhone != "*" && n.UserPhone != ctx.User.GetPhone() && n.UserId != ctx.User.GetUserId())
                    return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "دسترسی مجاز نیست.", 403, ctx.TraceIdentifier), statusCode: 403);
                n.ReadAtUtc = DateTimeOffset.UtcNow;
                await db.SaveChangesAsync();
                return Results.Ok(ApiOkResponse<object>.Success(n, ctx.TraceIdentifier));
            });

            ntf.MapPost("/read-all", async (HttpContext ctx) =>
            {
                var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
                if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { updated = 0 }, ctx.TraceIdentifier));
                var phone = ctx.User.GetPhone();
                var userId = ctx.User.GetUserId();
                var list = await db.UserNotifications
                    .Where(n => n.ReadAtUtc == null && (n.UserPhone == phone || n.UserId == userId))
                    .ToListAsync();
                var now = DateTimeOffset.UtcNow;
                foreach (var item in list) item.ReadAtUtc = now;
                await db.SaveChangesAsync();
                return Results.Ok(ApiOkResponse<object>.Success(new { updated = list.Count }, ctx.TraceIdentifier));
            });

            ntf.MapPost("/{id}/dismiss", async (string id, HttpContext ctx) =>
            {
                var db = ctx.RequestServices.GetService<CommunicationsDbContext>();
                if (db is null) return Results.NotFound();
                var n = await db.UserNotifications.FirstOrDefaultAsync(x => x.Id == id);
                if (n is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "اعلان یافت نشد.", 404, ctx.TraceIdentifier));
                if (!ctx.User.IsAdminOrDeveloper() && n.UserPhone != "*" && n.UserPhone != ctx.User.GetPhone() && n.UserId != ctx.User.GetUserId())
                    return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "دسترسی مجاز نیست.", 403, ctx.TraceIdentifier), statusCode: 403);
                n.DismissedAtUtc = DateTimeOffset.UtcNow;
                await db.SaveChangesAsync();
                return Results.Ok(ApiOkResponse<object>.Success(new { dismissed = true, id }, ctx.TraceIdentifier));
            });
        }

        MapNotifGroup("/api/v1/communications/notifications");
        MapNotifGroup("/api/v1/notifications");
    }
}

public sealed record CreateDirectThreadRequest(string RecipientPhone, string? Subject = null, string? InitialMessage = null);
public sealed record SendDirectMessageRequest(string Text);
