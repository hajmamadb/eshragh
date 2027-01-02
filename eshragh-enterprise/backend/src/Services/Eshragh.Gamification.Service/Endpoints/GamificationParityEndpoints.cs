using System.Text.Json;
using Eshragh.BuildingBlocks.Contracts.Common;
using Eshragh.BuildingBlocks.Contracts.Events;
using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Eshragh.BuildingBlocks.Infrastructure.Security;
using Eshragh.Gamification.Service.Data;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.Gamification.Service.Endpoints;

public static class GamificationParityEndpoints
{
    private static readonly string[] Collections =
    [
        "point-types", "badges", "badge-chains", "levels", "missions", "rules",
        "rewards", "campaigns", "audiences", "event-definitions",
        "skill-roadmaps", "progression-paths", "service-paths", "multi-role-collabs",
    ];

    public static async Task EnsureDefaultConfigsAsync(GamificationDbContext db)
    {
        if (await db.Configs.AnyAsync()) return;
        var now = DateTimeOffset.UtcNow;

        void Add(string coll, string id, object payload, int order = 0)
        {
            db.Configs.Add(new GamificationConfigEntity
            {
                CollectionName = coll,
                ItemId = id,
                PayloadJson = JsonSerializer.Serialize(payload),
                Active = true,
                SortOrder = order,
                UpdatedAtUtc = now,
            });
        }

        Add("point-types", "xp", new { id = "xp", title = "امتیاز پیشرفت (XP)", code = "XP" }, 1);
        Add("point-types", "reputation", new { id = "reputation", title = "اعتبار اجتماعی", code = "REP" }, 2);
        Add("point-types", "trust", new { id = "trust", title = "شاخص اعتماد", code = "TST" }, 3);
        Add("point-types", "baha", new { id = "baha", title = "بها (اعتبار خدمات)", code = "BHA" }, 4);

        Add("levels", "lvl-1", new { id = "lvl-1", title = "سطح ۱ · تازه‌وارد", minPoints = 0 }, 1);
        Add("levels", "lvl-2", new { id = "lvl-2", title = "سطح ۲ · کنشگر فعال", minPoints = 100 }, 2);
        Add("levels", "lvl-3", new { id = "lvl-3", title = "سطح ۳ · متخصص معتبر", minPoints = 300 }, 3);
        Add("levels", "lvl-4", new { id = "lvl-4", title = "سطح ۴ · همکار اثرگذار", minPoints = 600 }, 4);
        Add("levels", "lvl-5", new { id = "lvl-5", title = "سطح ۵ · راهبر شبکه", minPoints = 1000 }, 5);

        Add("rules", "rule-register", new { id = "rule-register", title = "امتیاز ثبت‌نام", eventType = "UserRegistered", pointType = "xp", amount = 5, active = true }, 1);
        Add("rules", "rule-profile", new { id = "rule-profile", title = "امتیاز تکمیل پروفایل", eventType = "ProfileCompleted", pointType = "xp", amount = 10, active = true }, 2);
        Add("rules", "rule-first-card", new { id = "rule-first-card", title = "امتیاز ثبت اولین فعالیت", eventType = "FirstActivityRegistered", pointType = "xp", amount = 20, active = true }, 3);
        Add("rules", "rule-verify-item", new { id = "rule-verify-item", title = "امتیاز تأیید مؤلفه توسط کارشناس", eventType = "VerificationItemApproved", pointType = "xp", amount = 10, active = true }, 4);

        Add("badges", "badge-starter", new { id = "badge-starter", title = "نشان آغاز فعالیت", criteriaEventType = "FirstActivityRegistered", minCount = 1, description = "ثبت نخستین کارت فعالیت در سامانه اشراق" }, 1);
        Add("badges", "badge-verified", new { id = "badge-verified", title = "نشان احراز انسانی", criteriaEventType = "VerificationItemApproved", minCount = 1, description = "تأیید حداقل یک مؤلفه توسط کارشناس انسانی" }, 2);
        Add("badges", "badge-eval-top", new { id = "badge-eval-top", title = "مهارت ارزیابی‌شده ممتاز", criteriaEventType = "PerformanceEvaluated", minCount = 1, description = "کسب نتیجه ارزیابی عملکرد رسمی" }, 3);

        Add("missions", "mis-1", new { id = "mis-1", title = "تکمیل پروفایل کاربری", rewardPoints = 10, eventType = "ProfileCompleted" }, 1);
        Add("missions", "mis-2", new { id = "mis-2", title = "ثبت اولین فعالیت", rewardPoints = 20, eventType = "FirstActivityRegistered" }, 2);

        Add("rewards", "rew-1", new { id = "rew-1", title = "تخفیف رزرو استودیو اشراق", costBaha = 5 }, 1);
        Add("progression-paths", "path-1", new { id = "path-1", title = "مسیر کنشگری رسانه‌ای" }, 1);
        Add("service-paths", "spath-1", new { id = "spath-1", title = "مسیر دریافت خدمات میزبانی" }, 1);
        Add("badge-chains", "chain-1", new { id = "chain-1", title = "زنجیره اعتبار و اعتماد" }, 1);
        Add("campaigns", "camp-1", new { id = "camp-1", title = "پویش فعالیت‌های احرازشده" }, 1);
        Add("audiences", "aud-1", new { id = "aud-1", title = "کنشگران فعال" }, 1);
        Add("event-definitions", "evt-reg", new { id = "evt-reg", eventType = "UserRegistered", title = "ثبت‌نام کاربر" }, 1);
        Add("skill-roadmaps", "rm-1", new { id = "rm-1", title = "نقشه راه تولید محتوای دیجیتال" }, 1);
        Add("multi-role-collabs", "mrc-1", new { id = "mrc-1", title = "هم‌افزایی آفرینشگر و توزیعگر" }, 1);

        await db.SaveChangesAsync();
    }

    private static object ParsePayload(string raw)
    {
        try { return JsonSerializer.Deserialize<JsonElement>(string.IsNullOrWhiteSpace(raw) ? "{}" : raw); }
        catch { return new { }; }
    }

    private static void Audit(GamificationDbContext db, string action, string entityType, string entityId, string actorId, object? details = null)
    {
        db.AuditLogs.Add(new GamificationAuditEntity
        {
            Id = $"ga-{Guid.NewGuid():N}"[..14],
            Action = action,
            EntityType = entityType,
            EntityId = entityId,
            ActorId = actorId,
            DetailsJson = details is null ? "{}" : JsonSerializer.Serialize(details),
            CreatedAtUtc = DateTimeOffset.UtcNow,
        });
    }

    public static void MapGamificationParityEndpoints(this WebApplication app)
    {
        var api = app.MapGroup("/api/v1/gamification");

        api.MapGet("/state", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<GamificationDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { collections = new { }, userBadges = Array.Empty<object>() }, ctx.TraceIdentifier));
            await EnsureDefaultConfigsAsync(db);

            var all = await db.Configs.AsNoTracking().OrderBy(c => c.SortOrder).ToListAsync();
            var grouped = Collections.ToDictionary(
                coll => coll,
                coll => all.Where(c => c.CollectionName == coll).Select(c => new { id = c.ItemId, active = c.Active, sortOrder = c.SortOrder, payload = ParsePayload(c.PayloadJson) }).ToList());

            var userId = ctx.User.GetUserId();
            var userBadges = await db.UserBadges.AsNoTracking().Where(b => b.UserId == userId).ToListAsync();
            var activeTotal = await db.PointLedger.AsNoTracking().Where(l => l.UserId == userId && l.Status == "active").SumAsync(l => (int?)l.Amount) ?? 0;

            return Results.Ok(ApiOkResponse<object>.Success(new
            {
                collections = grouped,
                userBadges,
                activePointsTotal = activeTotal,
            }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        foreach (var coll in Collections)
        {
            var collectionName = coll;
            api.MapGet($"/{collectionName}", async (HttpContext ctx) =>
            {
                var db = ctx.RequestServices.GetService<GamificationDbContext>();
                if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>() }, ctx.TraceIdentifier));
                await EnsureDefaultConfigsAsync(db);
                var items = (await db.Configs.AsNoTracking().Where(c => c.CollectionName == collectionName).OrderBy(c => c.SortOrder).ToListAsync())
                    .Select(c => new { id = c.ItemId, active = c.Active, sortOrder = c.SortOrder, payload = ParsePayload(c.PayloadJson), updatedAtUtc = c.UpdatedAtUtc })
                    .ToList();
                return Results.Ok(ApiOkResponse<object>.Success(new { items }, ctx.TraceIdentifier));
            }).RequireAuthorization(EshraghPolicies.Authenticated);

            api.MapPost($"/{collectionName}", async (JsonElement body, HttpContext ctx) =>
            {
                var db = ctx.RequestServices.GetService<GamificationDbContext>();
                if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

                var id = body.TryGetProperty("id", out var idEl) && !string.IsNullOrWhiteSpace(idEl.GetString())
                    ? idEl.GetString()!.Trim()
                    : $"{collectionName[..3]}-{Guid.NewGuid():N}"[..12];

                var row = await db.Configs.FirstOrDefaultAsync(c => c.CollectionName == collectionName && c.ItemId == id);
                if (row is null)
                {
                    row = new GamificationConfigEntity
                    {
                        CollectionName = collectionName,
                        ItemId = id,
                        PayloadJson = body.GetRawText(),
                        Active = !body.TryGetProperty("active", out var act) || act.GetBoolean(),
                        SortOrder = await db.Configs.CountAsync(c => c.CollectionName == collectionName) + 1,
                        UpdatedAtUtc = DateTimeOffset.UtcNow,
                    };
                    db.Configs.Add(row);
                }
                else
                {
                    row.PayloadJson = body.GetRawText();
                    if (body.TryGetProperty("active", out var act)) row.Active = act.GetBoolean();
                    row.UpdatedAtUtc = DateTimeOffset.UtcNow;
                }
                Audit(db, "config_upsert", collectionName, id, ctx.User.GetUserId());
                await db.SaveChangesAsync();
                return Results.Ok(ApiOkResponse<object>.Success(new { id, collection = collectionName, active = row.Active, payload = ParsePayload(row.PayloadJson) }, ctx.TraceIdentifier));
            }).RequireAuthorization(EshraghPolicies.AdminOnly);

            api.MapDelete($"/{collectionName}/{{id}}", async (string id, HttpContext ctx) =>
            {
                var db = ctx.RequestServices.GetService<GamificationDbContext>();
                if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
                var row = await db.Configs.FirstOrDefaultAsync(c => c.CollectionName == collectionName && c.ItemId == id);
                if (row is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "آیتم یافت نشد.", 404, ctx.TraceIdentifier));
                db.Configs.Remove(row);
                Audit(db, "config_delete", collectionName, id, ctx.User.GetUserId());
                await db.SaveChangesAsync();
                return Results.Ok(ApiOkResponse<object>.Success(new { deleted = true, id }, ctx.TraceIdentifier));
            }).RequireAuthorization(EshraghPolicies.AdminOnly);
        }

        // Pure dry-run simulation: NEVER writes to point_ledger or processed_idempotency_keys.
        async Task<IResult> SimulateHandler(SimulateRuleRequest req, HttpContext ctx)
        {
            var db = ctx.RequestServices.GetService<GamificationDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { dryRun = true, matchedRules = Array.Empty<object>(), projectedPoints = 0 }, ctx.TraceIdentifier));
            await EnsureDefaultConfigsAsync(db);

            var rules = await db.Configs.AsNoTracking().Where(c => c.CollectionName == "rules" && c.Active).ToListAsync();
            var matched = new List<object>();
            var projected = 0;

            foreach (var r in rules)
            {
                using var doc = JsonDocument.Parse(r.PayloadJson);
                var root = doc.RootElement;
                var evType = root.TryGetProperty("eventType", out var et) ? et.GetString() ?? "" : "";
                if (!string.Equals(evType, req.EventType, StringComparison.OrdinalIgnoreCase)) continue;
                var amount = root.TryGetProperty("amount", out var am) && am.TryGetInt32(out var ai) ? ai : 0;
                var title = root.TryGetProperty("title", out var tl) ? tl.GetString() ?? r.ItemId : r.ItemId;
                projected += amount;
                matched.Add(new { ruleId = r.ItemId, title, eventType = evType, amount });
            }

            return Results.Ok(ApiOkResponse<object>.Success(new
            {
                dryRun = true,
                persisted = false,
                eventType = req.EventType,
                matchedRules = matched,
                projectedPoints = projected,
            }, ctx.TraceIdentifier));
        }

        api.MapPost("/rules/simulate", SimulateHandler).RequireAuthorization(EshraghPolicies.AdminOnly);
        api.MapPost("/simulate", SimulateHandler).RequireAuthorization(EshraghPolicies.AdminOnly);

        api.MapGet("/user-badges/{userId}", async (string userId, HttpContext ctx) =>
        {
            if (!ctx.User.IsAdminOrDeveloper() && !string.Equals(userId, ctx.User.GetUserId(), StringComparison.Ordinal))
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه مشاهده نشان‌های کاربر دیگر را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);
            var db = ctx.RequestServices.GetService<GamificationDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>() }, ctx.TraceIdentifier));
            var items = await db.UserBadges.AsNoTracking().Where(b => b.UserId == userId).OrderByDescending(b => b.GrantedAtUtc).ToListAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { items }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapPost("/user-badges/{grantId}/revoke", async (string grantId, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<GamificationDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var badge = await db.UserBadges.FirstOrDefaultAsync(b => b.GrantId == grantId);
            if (badge is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "نشان یافت نشد.", 404, ctx.TraceIdentifier));
            badge.Status = "revoked";
            badge.RevokedAtUtc = DateTimeOffset.UtcNow;
            Audit(db, "badge_revoked", "user_badge", grantId, ctx.User.GetUserId(), new { badge.UserId, badge.BadgeId });
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(badge, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.AdminOnly);

        api.MapGet("/explain/badge/{userId}/{badgeId}", async (string userId, string badgeId, HttpContext ctx) =>
        {
            if (!ctx.User.IsAdminOrDeveloper() && !string.Equals(userId, ctx.User.GetUserId(), StringComparison.Ordinal))
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه مشاهده جزئیات نشان کاربر دیگر را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);
            var db = ctx.RequestServices.GetService<GamificationDbContext>();
            if (db is null) return Results.NotFound();
            await EnsureDefaultConfigsAsync(db);

            var badgeCfg = await db.Configs.AsNoTracking().FirstOrDefaultAsync(c => c.CollectionName == "badges" && c.ItemId == badgeId);
            if (badgeCfg is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "تعریف نشان یافت نشد.", 404, ctx.TraceIdentifier));

            using var doc = JsonDocument.Parse(badgeCfg.PayloadJson);
            var criteriaEvent = doc.RootElement.TryGetProperty("criteriaEventType", out var ce) ? ce.GetString() ?? "" : "";
            var minCount = doc.RootElement.TryGetProperty("minCount", out var mc) && mc.TryGetInt32(out var mci) ? mci : 1;
            var title = doc.RootElement.TryGetProperty("title", out var t) ? t.GetString() ?? badgeId : badgeId;

            var matchedCount = await db.PointLedger.AsNoTracking()
                .CountAsync(l => l.UserId == userId && l.Status == "active" && l.EventType == criteriaEvent);
            var granted = await db.UserBadges.AsNoTracking()
                .AnyAsync(b => b.UserId == userId && b.BadgeId == badgeId && b.Status == "active");

            return Results.Ok(ApiOkResponse<object>.Success(new
            {
                userId,
                badgeId,
                title,
                criteriaEventType = criteriaEvent,
                requiredCount = minCount,
                matchedCount,
                missingCount = Math.Max(0, minCount - matchedCount),
                earned = granted || matchedCount >= minCount,
            }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapGet("/approvals", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<GamificationDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>() }, ctx.TraceIdentifier));
            return Results.Ok(ApiOkResponse<object>.Success(new { items = await db.Approvals.AsNoTracking().OrderByDescending(a => a.CreatedAtUtc).ToListAsync() }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.ReviewerOrAbove);

        api.MapPost("/approvals/{id}/decide", async (string id, DecideApprovalRequest req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<GamificationDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var approval = await db.Approvals.FirstOrDefaultAsync(a => a.Id == id);
            if (approval is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "درخواست تأیید یافت نشد.", 404, ctx.TraceIdentifier));

            var decision = (req.Decision ?? string.Empty).Trim().ToLowerInvariant();
            if (decision is not ("approved" or "rejected"))
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "تصمیم باید approved یا rejected باشد.", 400, ctx.TraceIdentifier));

            var now = DateTimeOffset.UtcNow;
            approval.Status = decision;
            approval.ReviewerId = ctx.User.GetUserId();
            approval.ReviewerNote = req.Note;
            approval.DecidedAtUtc = now;

            if (decision == "approved" && approval.PointsReward > 0)
            {
                var key = $"Approval::{approval.Id}";
                if (!await db.ProcessedKeys.AnyAsync(k => k.IdempotencyKey == key))
                {
                    db.ProcessedKeys.Add(new ProcessedIdempotencyKeyEntity { IdempotencyKey = key, ProcessedAtUtc = now });
                    db.PointLedger.Add(new PointLedgerEntity
                    {
                        Id = $"led-{Guid.NewGuid():N}"[..12],
                        UserId = approval.UserId,
                        EventType = $"Approval:{approval.ApprovalType}",
                        PointType = "xp",
                        Amount = approval.PointsReward,
                        Status = "active",
                        Reason = $"تأیید {approval.ApprovalType} ({approval.TargetId})",
                        SourceId = approval.TargetId,
                        IdempotencyKey = key,
                        CreatedAtUtc = now,
                        UpdatedAtUtc = now,
                    });
                    var ntf = new NotificationDispatchedEvent($"evt-{Guid.NewGuid():N}"[..16], ctx.TraceIdentifier, $"ntf-apr-{approval.Id}", approval.UserId, "", "points", "اعطای امتیاز تأییدشده", $"{approval.PointsReward} امتیاز بابت تأیید {approval.ApprovalType} ثبت شد.", "/points", approval.Id, now);
                    db.OutboxMessages.Add(new OutboxMessageEntity { Id = ntf.EventId, EventType = ntf.EventType, CorrelationId = ntf.CorrelationId, IdempotencyKey = ntf.IdempotencyKey, PayloadJson = JsonSerializer.Serialize(ntf), Status = OutboxStatuses.Pending, OccurredAtUtc = now });
                }
            }
            Audit(db, $"approval_{decision}", "approval", id, ctx.User.GetUserId(), new { approval.PointsReward });
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(approval, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.ReviewerOrAbove);

        api.MapGet("/fraud-alerts", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<GamificationDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>() }, ctx.TraceIdentifier));
            return Results.Ok(ApiOkResponse<object>.Success(new { items = await db.FraudAlerts.AsNoTracking().OrderByDescending(f => f.CreatedAtUtc).ToListAsync() }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.AdminOnly);

        api.MapPost("/fraud-alerts/{id}/resolve", async (string id, ResolveFraudAlertRequest req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<GamificationDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var alert = await db.FraudAlerts.FirstOrDefaultAsync(f => f.Id == id);
            if (alert is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "هشدار یافت نشد.", 404, ctx.TraceIdentifier));
            alert.Status = "resolved";
            alert.ResolutionNote = req.Note ?? string.Empty;
            alert.ResolvedBy = ctx.User.GetUserId();
            alert.ResolvedAtUtc = DateTimeOffset.UtcNow;
            Audit(db, "fraud_resolved", "fraud_alert", id, ctx.User.GetUserId(), new { alert.ResolutionNote });
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(alert, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.AdminOnly);
    }
}

public sealed record SimulateRuleRequest(string EventType, string? UserId = null);
public sealed record DecideApprovalRequest(string Decision, string? Note = null);
public sealed record ResolveFraudAlertRequest(string? Note = null);
