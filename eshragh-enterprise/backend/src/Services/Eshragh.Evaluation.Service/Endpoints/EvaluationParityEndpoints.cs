using System.Text.Json;
using Eshragh.BuildingBlocks.Contracts.Common;
using Eshragh.BuildingBlocks.Contracts.Events;
using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Eshragh.BuildingBlocks.Infrastructure.Security;
using Eshragh.Evaluation.Service.Data;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.Evaluation.Service.Endpoints;

public static class EvaluationParityEndpoints
{
    private static object DefaultPolicyPayload(string key) => key switch
    {
        "peer_review" => new { enabled = true, minReviewers = 2, maxStars = 5, pointsPerReview = 5 },
        "expiry" => new { validityDays = 180, reminderLeadDays = 30, autoRemindEnabled = true },
        "role_matrix" => new
        {
            roles = new[]
            {
                new { role = "developer", canEvaluate = true, canManagePolicy = true, canApproveFinal = true },
                new { role = "admin", canEvaluate = true, canManagePolicy = true, canApproveFinal = true },
                new { role = "reviewer", canEvaluate = true, canManagePolicy = false, canApproveFinal = true },
                new { role = "expert", canEvaluate = true, canManagePolicy = false, canApproveFinal = false },
                new { role = "user", canEvaluate = false, canManagePolicy = false, canApproveFinal = false },
            },
        },
        "ui_content" => new
        {
            evaluationBanner = "ارزیابی تخصصی فقط توسط کارشناسان رسمی، مدیران و کنشگران سطح الف و ب انجام می‌شود.",
            aminTitle = "کارنامه سابقه امین (مبتنی بر احراز انسانی)",
        },
        _ => new
        {
            weights = new { content = 30, medium = 20, quality = 30, impact = 20 },
            gradeThresholds = new { A = 85, B = 70, C = 50, D = 0 },
            aminPolicyVersion = 1,
            aminMonthlyBaseRials = 5_000_000,
            requireHumanVerificationForAmin = true,
        },
    };

    private static async Task<object> GetPolicyAsync(EvaluationDbContext? db, string key)
    {
        if (db is not null)
        {
            var row = await db.Policies.AsNoTracking().FirstOrDefaultAsync(p => p.PolicyKey == key);
            if (row is not null)
            {
                try { return new { policyKey = row.PolicyKey, version = row.Version, payload = JsonSerializer.Deserialize<JsonElement>(row.PayloadJson), updatedBy = row.UpdatedBy, updatedAtUtc = row.UpdatedAtUtc }; }
                catch { /* fallback below */ }
            }
        }
        return new { policyKey = key, version = 1, payload = DefaultPolicyPayload(key), updatedBy = "system", updatedAtUtc = DateTimeOffset.UtcNow };
    }

    private static async Task<IResult> UpsertPolicyAsync(string key, JsonElement payload, HttpContext ctx)
    {
        var db = ctx.RequestServices.GetService<EvaluationDbContext>();
        if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
        var row = await db.Policies.FirstOrDefaultAsync(p => p.PolicyKey == key);
        if (row is null)
        {
            row = new EvaluationPolicyEntity { PolicyKey = key, Version = 1, PayloadJson = payload.GetRawText(), UpdatedBy = ctx.User.GetUserId(), UpdatedAtUtc = DateTimeOffset.UtcNow };
            db.Policies.Add(row);
        }
        else
        {
            row.Version += 1;
            row.PayloadJson = payload.GetRawText();
            row.UpdatedBy = ctx.User.GetUserId();
            row.UpdatedAtUtc = DateTimeOffset.UtcNow;
        }
        await db.SaveChangesAsync();
        return Results.Ok(ApiOkResponse<object>.Success(new { policyKey = row.PolicyKey, version = row.Version, payload, updatedBy = row.UpdatedBy, updatedAtUtc = row.UpdatedAtUtc }, ctx.TraceIdentifier));
    }

    public static void MapEvaluationParityEndpoints(this WebApplication app)
    {
        var api = app.MapGroup("/api/v1/evaluations");

        api.MapGet("/policy", async (HttpContext ctx) =>
            Results.Ok(ApiOkResponse<object>.Success(await GetPolicyAsync(ctx.RequestServices.GetService<EvaluationDbContext>(), "default"), ctx.TraceIdentifier)));
        api.MapPut("/policy", (JsonElement payload, HttpContext ctx) => UpsertPolicyAsync("default", payload, ctx))
            .RequireAuthorization(EshraghPolicies.AdminOnly);
        api.MapPost("/policy/reset", async (HttpContext ctx) =>
        {
            var json = JsonSerializer.SerializeToElement(DefaultPolicyPayload("default"));
            return await UpsertPolicyAsync("default", json, ctx);
        }).RequireAuthorization(EshraghPolicies.AdminOnly);

        api.MapGet("/peer-review-config", async (HttpContext ctx) =>
            Results.Ok(ApiOkResponse<object>.Success(await GetPolicyAsync(ctx.RequestServices.GetService<EvaluationDbContext>(), "peer_review"), ctx.TraceIdentifier)));
        api.MapPut("/peer-review-config", (JsonElement payload, HttpContext ctx) => UpsertPolicyAsync("peer_review", payload, ctx))
            .RequireAuthorization(EshraghPolicies.AdminOnly);

        api.MapGet("/expiry-settings", async (HttpContext ctx) =>
            Results.Ok(ApiOkResponse<object>.Success(await GetPolicyAsync(ctx.RequestServices.GetService<EvaluationDbContext>(), "expiry"), ctx.TraceIdentifier)));
        api.MapPut("/expiry-settings", (JsonElement payload, HttpContext ctx) => UpsertPolicyAsync("expiry", payload, ctx))
            .RequireAuthorization(EshraghPolicies.AdminOnly);

        api.MapGet("/role-matrix", async (HttpContext ctx) =>
            Results.Ok(ApiOkResponse<object>.Success(await GetPolicyAsync(ctx.RequestServices.GetService<EvaluationDbContext>(), "role_matrix"), ctx.TraceIdentifier)));
        api.MapPut("/role-matrix", (JsonElement payload, HttpContext ctx) => UpsertPolicyAsync("role_matrix", payload, ctx))
            .RequireAuthorization(EshraghPolicies.AdminOnly);

        api.MapGet("/ui-content", async (HttpContext ctx) =>
            Results.Ok(ApiOkResponse<object>.Success(await GetPolicyAsync(ctx.RequestServices.GetService<EvaluationDbContext>(), "ui_content"), ctx.TraceIdentifier)));
        api.MapPut("/ui-content", (JsonElement payload, HttpContext ctx) => UpsertPolicyAsync("ui_content", payload, ctx))
            .RequireAuthorization(EshraghPolicies.AdminOnly);

        api.MapGet("/distributor", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<EvaluationDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>() }, ctx.TraceIdentifier));
            var items = await db.DistributorEvaluations.AsNoTracking().OrderByDescending(d => d.CreatedAtUtc).ToListAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { items }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.ReviewerOrAbove);

        api.MapPost("/distributor", async (CreateDistributorEvaluationRequest req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<EvaluationDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var finalScore = Math.Round((req.ReachScore * 0.40m) + (req.RegularityScore * 0.30m) + (req.ImpactScore * 0.30m), 2);
            var grade = finalScore >= 85 ? "A" : finalScore >= 70 ? "B" : finalScore >= 50 ? "C" : "D";
            var entity = new DistributorEvaluationEntity
            {
                Id = $"dst-{Guid.NewGuid():N}"[..12],
                ActivityCardId = req.ActivityCardId,
                UserId = req.UserId,
                UserPhone = req.UserPhone ?? string.Empty,
                EnvironmentUrl = req.EnvironmentUrl ?? string.Empty,
                EvaluatorId = ctx.User.GetUserId(),
                ReachScore = req.ReachScore,
                RegularityScore = req.RegularityScore,
                ImpactScore = req.ImpactScore,
                FinalScore = finalScore,
                Grade = grade,
                HumanVerified = true,
                Note = req.Note ?? string.Empty,
                CreatedAtUtc = DateTimeOffset.UtcNow,
            };
            db.DistributorEvaluations.Add(entity);
            await db.SaveChangesAsync();
            return Results.Created($"/api/v1/evaluations/distributor/{entity.Id}", ApiOkResponse<object>.Success(entity, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.ReviewerOrAbove);

        api.MapGet("/renewals", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<EvaluationDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>() }, ctx.TraceIdentifier));
            var query = db.Renewals.AsNoTracking();
            if (!ctx.User.IsReviewerOrAbove())
                query = query.Where(r => r.UserId == ctx.User.GetUserId() || r.UserPhone == ctx.User.GetPhone());
            var items = await query.OrderByDescending(r => r.CreatedAtUtc).ToListAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { items }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapPost("/renewals", async (CreateRenewalRequest req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<EvaluationDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var entity = new RenewalSubmissionEntity
            {
                Id = $"ren-{Guid.NewGuid():N}"[..12],
                ActivityCardId = req.ActivityCardId,
                UserId = ctx.User.GetUserId(),
                UserPhone = ctx.User.GetPhone(),
                EvidenceNote = req.EvidenceNote ?? string.Empty,
                Status = "pending",
                CreatedAtUtc = DateTimeOffset.UtcNow,
            };
            db.Renewals.Add(entity);
            await db.SaveChangesAsync();
            return Results.Created($"/api/v1/evaluations/renewals/{entity.Id}", ApiOkResponse<object>.Success(entity, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapPost("/renewals/{id}/review", async (string id, ReviewRenewalRequest req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<EvaluationDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var renewal = await db.Renewals.FirstOrDefaultAsync(r => r.Id == id);
            if (renewal is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "درخواست تمدید یافت نشد.", 404, ctx.TraceIdentifier));

            var decision = (req.Decision ?? string.Empty).Trim().ToLowerInvariant();
            if (decision is not ("approved" or "rejected" or "needs_document"))
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "تصمیم تمدید نامعتبر است.", 400, ctx.TraceIdentifier));

            var now = DateTimeOffset.UtcNow;
            renewal.Status = decision;
            renewal.ReviewerId = ctx.User.GetUserId();
            renewal.ReviewerNote = req.Note ?? string.Empty;
            renewal.ReviewedAtUtc = now;

            var evt = new RenewalReviewedEvent($"evt-{Guid.NewGuid():N}"[..16], ctx.TraceIdentifier, renewal.Id, renewal.UserId, renewal.ActivityCardId, decision, renewal.ReviewerId, renewal.ReviewerNote, now);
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
            return Results.Ok(ApiOkResponse<object>.Success(renewal, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.ReviewerOrAbove);

        api.MapPost("/expiry-reminders/run", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<EvaluationDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var cutoff = DateTimeOffset.UtcNow.AddDays(-150);
            var evals = await db.Evaluations.AsNoTracking().ToListAsync();
            var expiring = evals.Where(e => e.EvaluatedAtUtc <= cutoff).ToList();
            var now = DateTimeOffset.UtcNow;
            var run = new ExpiryReminderRunEntity
            {
                Id = $"exp-{Guid.NewGuid():N}"[..12],
                TriggeredBy = ctx.User.GetUserId(),
                ScannedCount = evals.Count,
                RemindersSent = expiring.Count,
                LeadDays = 30,
                CreatedAtUtc = now,
            };
            db.ExpiryReminderRuns.Add(run);
            foreach (var ev in expiring)
            {
                var ntf = new NotificationDispatchedEvent(
                    $"evt-{Guid.NewGuid():N}"[..16], ctx.TraceIdentifier, $"ntf-exp-{ev.Id}", ev.UserId, "",
                    "renewal", "یادآوری تمدید ارزیابی مهارت",
                    $"ارزیابی مهارت فعالیت {ev.ActivityCardId} در آستانه انقضاست؛ لطفاً مدارک تمدید را ارسال کنید.",
                    "/my-page", ev.ActivityCardId, now);
                db.OutboxMessages.Add(new OutboxMessageEntity
                {
                    Id = ntf.EventId,
                    EventType = ntf.EventType,
                    CorrelationId = ntf.CorrelationId,
                    IdempotencyKey = $"{ntf.IdempotencyKey}::{run.Id}",
                    PayloadJson = JsonSerializer.Serialize(ntf),
                    Status = OutboxStatuses.Pending,
                    OccurredAtUtc = now,
                });
            }
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(run, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.AdminOnly);

        api.MapGet("/amin-summary", async (string? userId, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<EvaluationDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { verifiedRecords = Array.Empty<object>(), totalVerifiedMonths = 0, payments = Array.Empty<object>() }, ctx.TraceIdentifier));

            var canViewAll = ctx.User.IsReviewerOrAbove();
            var targetUserId = canViewAll ? userId : ctx.User.GetUserId();
            var query = db.AminHistory.AsNoTracking().Where(a => a.StartDateVerifiedByHuman);
            if (!string.IsNullOrWhiteSpace(targetUserId)) query = query.Where(a => a.UserId == targetUserId);
            var verified = await query.OrderByDescending(a => a.CalculatedAtUtc).ToListAsync();
            var totalMonths = verified.Sum(v => v.VerifiedMonths);
            var payments = (await db.AminPayments.AsNoTracking().ToListAsync())
                .Where(p => string.IsNullOrWhiteSpace(targetUserId) || p.UserId == targetUserId)
                .ToList();

            return Results.Ok(ApiOkResponse<object>.Success(new
            {
                humanVerifiedOnly = true,
                totalVerifiedMonths = totalMonths,
                verifiedRecords = verified,
                payments,
            }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapPut("/amin-payment", async (UpsertAminPaymentRequest req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<EvaluationDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var aminRecord = await db.AminHistory.AsNoTracking().FirstOrDefaultAsync(a => a.Id == req.AminRecordId);
            if (aminRecord is null)
                return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "رکورد امین یافت نشد.", 404, ctx.TraceIdentifier));
            if (!aminRecord.StartDateVerifiedByHuman)
                return Results.Json(ApiErrorResponse.Create("HUMAN_REVIEW_REQUIRED", "پرداخت امین فقط برای سابقه تأییدشده توسط کارشناس انسانی مجاز است.", 422, ctx.TraceIdentifier), statusCode: 422);

            var payment = await db.AminPayments.FirstOrDefaultAsync(p => p.AminRecordId == req.AminRecordId);
            if (payment is null)
            {
                payment = new AminPaymentEntity
                {
                    Id = $"apay-{Guid.NewGuid():N}"[..12],
                    AminRecordId = req.AminRecordId,
                    UserId = aminRecord.UserId,
                    AmountRials = req.AmountRials,
                    PaymentStatus = req.PaymentStatus ?? "approved",
                    ReferenceCode = req.ReferenceCode ?? string.Empty,
                    UpdatedBy = ctx.User.GetUserId(),
                    UpdatedAtUtc = DateTimeOffset.UtcNow,
                };
                db.AminPayments.Add(payment);
            }
            else
            {
                payment.AmountRials = req.AmountRials;
                payment.PaymentStatus = req.PaymentStatus ?? payment.PaymentStatus;
                payment.ReferenceCode = req.ReferenceCode ?? payment.ReferenceCode;
                payment.UpdatedBy = ctx.User.GetUserId();
                payment.UpdatedAtUtc = DateTimeOffset.UtcNow;
            }
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(payment, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.AdminOnly);

        api.MapGet("/queue-status", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<EvaluationDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { evaluationsCount = 0, pendingRenewals = 0, verifiedAminCount = 0, distributorCount = 0 }, ctx.TraceIdentifier));
            return Results.Ok(ApiOkResponse<object>.Success(new
            {
                evaluationsCount = await db.Evaluations.CountAsync(),
                pendingRenewals = await db.Renewals.CountAsync(r => r.Status == "pending"),
                verifiedAminCount = await db.AminHistory.CountAsync(a => a.StartDateVerifiedByHuman),
                distributorCount = await db.DistributorEvaluations.CountAsync(),
            }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.ReviewerOrAbove);

        api.MapGet("/entity-roles", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<EvaluationDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>() }, ctx.TraceIdentifier));
            return Results.Ok(ApiOkResponse<object>.Success(new { items = await db.EntityRoles.AsNoTracking().OrderBy(r => r.Phone).ToListAsync() }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.AdminOnly);

        api.MapPut("/entity-roles", async (UpsertEntityRoleRequest req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<EvaluationDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var phone = (req.Phone ?? string.Empty).Trim();
            if (phone.Length < 10) return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "شماره معتبر نیست.", 400, ctx.TraceIdentifier));
            var entity = await db.EntityRoles.FirstOrDefaultAsync(r => r.Phone == phone);
            if (entity is null)
            {
                entity = new EntityRoleEntity { Phone = phone, UserId = req.UserId ?? $"usr-{phone}", AccessRole = EshraghRoles.Normalize(req.AccessRole), LabelFa = req.LabelFa ?? string.Empty, AssignedBy = ctx.User.GetUserId(), UpdatedAtUtc = DateTimeOffset.UtcNow };
                db.EntityRoles.Add(entity);
            }
            else
            {
                entity.AccessRole = EshraghRoles.Normalize(req.AccessRole);
                entity.LabelFa = req.LabelFa ?? entity.LabelFa;
                entity.AssignedBy = ctx.User.GetUserId();
                entity.UpdatedAtUtc = DateTimeOffset.UtcNow;
            }
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(entity, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.AdminOnly);

        api.MapDelete("/entity-roles/{phone}", async (string phone, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<EvaluationDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var entity = await db.EntityRoles.FirstOrDefaultAsync(r => r.Phone == phone);
            if (entity is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "نقش یافت نشد.", 404, ctx.TraceIdentifier));
            db.EntityRoles.Remove(entity);
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { deleted = true, phone }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.AdminOnly);
    }
}

public sealed record CreateDistributorEvaluationRequest(string ActivityCardId, string UserId, string? UserPhone, string? EnvironmentUrl, decimal ReachScore, decimal RegularityScore, decimal ImpactScore, string? Note);
public sealed record CreateRenewalRequest(string ActivityCardId, string? EvidenceNote);
public sealed record ReviewRenewalRequest(string Decision, string? Note);
public sealed record UpsertAminPaymentRequest(string AminRecordId, long AmountRials, string? PaymentStatus, string? ReferenceCode);
public sealed record UpsertEntityRoleRequest(string Phone, string? UserId, string AccessRole, string? LabelFa);
