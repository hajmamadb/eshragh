using System.Collections.Concurrent;
using Eshragh.AdminOps.Service.Data;
using Eshragh.AdminOps.Service.Endpoints;
using Eshragh.BuildingBlocks.Contracts.Common;
using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Eshragh.BuildingBlocks.Infrastructure.Observability;
using Eshragh.BuildingBlocks.Infrastructure.Persistence;
using Eshragh.BuildingBlocks.Infrastructure.Security;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://localhost:5108");

var storageOptions = builder.Configuration.GetSection(StorageOptions.SectionName).Get<StorageOptions>() ?? new StorageOptions();
var outboxOptions = builder.Services.AddEshraghOutboxRelay<AdminOpsDbContext>(builder.Configuration, storageOptions.IsPostgresEnabled);
ProductionStartupGuard.EnforceOrThrow(builder.Environment, storageOptions, outboxOptions, requireDatabase: true);

if (storageOptions.IsPostgresEnabled)
{
    builder.Services.AddDbContext<AdminOpsDbContext>(o => o.UseNpgsql(storageOptions.PostgresConnectionString));
}
builder.Services.AddEshraghAuth(builder.Configuration, builder.Environment, useHttpSessionValidator: true);
builder.AddEshraghObservability("Eshragh.AdminOps.Service");

var app = builder.Build();
app.UseEshraghCorrelationId();
app.UseEshraghAuth();
app.MapOutboxDiagnostics<AdminOpsDbContext>();

var auditLogs = new ConcurrentQueue<AuditLogDto>();
var policyHistory = new ConcurrentDictionary<int, PolicySnapshot>();
var currentVersion = 1;
var policyLock = new object();

policyHistory[1] = new PolicySnapshot(1, true, 301, 30, 20, 30, 20, 4, true, 60, true, 5, 10, 20, "system", DateTimeOffset.UtcNow);
auditLogs.Enqueue(new AuditLogDto("aud-1", "system_bootstrap", "system", "راه‌اندازی میکروسرویس‌های اشراق (.NET 9 با سیاست نسخه‌دار)", DateTimeOffset.UtcNow));

static object ToPublicSanitizedPolicy(PolicySnapshot p) => new
{
    version = p.Version,
    requireHumanFinalApproval = true,
    officialCatalogTarget = p.OfficialCatalogTarget,
    weights = new { content = p.ContentWeight, medium = p.MediumWeight, quality = p.QualityWeight, impact = p.ImpactWeight },
    otpLength = p.OtpLength,
    baleTwoStepEnabled = p.BaleTwoStepEnabled,
    baleMagicLinkTtlSeconds = p.BaleMagicLinkTtlSeconds,
    baleMagicLinkSingleUse = true,
    onboardingPoints = new
    {
        registrationPoints = p.RegistrationPoints,
        profileCompletedPoints = p.ProfileCompletedPoints,
        firstActivityPoints = p.FirstActivityPoints,
    },
    updatedBy = p.UpdatedBy,
    updatedAtUtc = p.UpdatedAtUtc,
};

static PolicySnapshot FromEntity(PolicyVersionEntity e) => new(
    e.Version, true, e.OfficialCatalogTarget, e.ContentWeight, e.MediumWeight, e.QualityWeight, e.ImpactWeight,
    e.OtpLength, e.BaleTwoStepEnabled, e.BaleMagicLinkTtlSeconds, true, e.RegistrationPoints, e.ProfileCompletedPoints,
    e.FirstActivityPoints, e.UpdatedBy, e.UpdatedAtUtc);

app.MapGet("/health/live", () => Results.Ok(new { status = "healthy", service = "Eshragh.AdminOps.Service" }));
app.MapEshraghReadyHealth<AdminOpsDbContext>(storageOptions, outboxOptions);

app.MapPost("/internal/events", async (InternalEventEnvelope envelope, HttpContext ctx) =>
{
    if (!OutboxRelayExtensions.ValidateInternalEventKey(ctx, outboxOptions))
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "کلید رویداد داخلی نامعتبر است.", 403, ctx.TraceIdentifier), statusCode: 403);

    var db = ctx.RequestServices.GetService<AdminOpsDbContext>();
    if (db is null)
        return Results.Ok(new { ok = true, mode = "in-memory", handled = false });

    const string consumerName = "AdminOps";
    if (await db.InboxMessages.AnyAsync(m => m.ConsumerName == consumerName && m.IdempotencyKey == envelope.IdempotencyKey))
        return Results.Ok(new { ok = true, deduplicated = true });

    var now = DateTimeOffset.UtcNow;
    db.AuditLogs.Add(new AuditLogEntity
    {
        Id = $"aud-{Guid.NewGuid():N}"[..12],
        EntityType = "domain_event",
        EntityId = envelope.EventId,
        EventType = envelope.EventType,
        Actor = "outbox-relay",
        Summary = $"رویداد {envelope.EventType} ({envelope.IdempotencyKey}) ثبت و ممیزی شد",
        MetadataJson = string.IsNullOrWhiteSpace(envelope.PayloadJson) ? "{}" : envelope.PayloadJson,
        CreatedAtUtc = now,
    });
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

var api = app.MapGroup("/api/v1/admin").RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapGet("/overview", async (HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<AdminOpsDbContext>();
    PolicySnapshot latest;
    if (db is not null)
    {
        var row = await db.PolicyVersions.AsNoTracking().OrderByDescending(p => p.Version).FirstOrDefaultAsync();
        latest = row is not null ? FromEntity(row) : policyHistory[1];
    }
    else
    {
        latest = policyHistory[Volatile.Read(ref currentVersion)];
    }

    return Results.Ok(ApiOkResponse<object>.Success(new
    {
        totalServices = 8,
        storageMode = storageOptions.Mode,
        policyVersion = latest.Version,
        otpDigits = latest.OtpLength,
        baleTwoStepSecurity = latest.BaleTwoStepEnabled,
        humanOnlyFinalApproval = true,
    }, ctx.TraceIdentifier));
});

api.MapGet("/audit-logs", async (HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<AdminOpsDbContext>();
    if (db is not null)
    {
        var items = (await db.AuditLogs.AsNoTracking().OrderByDescending(a => a.CreatedAtUtc).Take(200).ToListAsync())
            .Select(a => new AuditLogDto(a.Id, a.EventType, a.Actor, a.Summary, a.CreatedAtUtc)).ToList();
        return Results.Ok(ApiOkResponse<object>.Success(new { items }, ctx.TraceIdentifier));
    }
    return Results.Ok(ApiOkResponse<object>.Success(new { items = auditLogs.ToArray().Reverse() }, ctx.TraceIdentifier));
});

api.MapGet("/outbox/dead-letters", async (HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<AdminOpsDbContext>();
    if (db is null)
        return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>() }, ctx.TraceIdentifier));

    var items = await db.OutboxMessages.AsNoTracking()
        .Where(m => m.Status == OutboxStatuses.DeadLetter || (m.ProcessedAtUtc == null && m.AttemptCount >= outboxOptions.MaxAttempts))
        .OrderByDescending(m => m.OccurredAtUtc)
        .Take(100)
        .Select(m => new { m.Id, m.EventType, m.CorrelationId, m.IdempotencyKey, m.Status, m.AttemptCount, m.LastError, m.OccurredAtUtc })
        .ToListAsync();

    return Results.Ok(ApiOkResponse<object>.Success(new { items }, ctx.TraceIdentifier));
});

api.MapGet("/policy", async (HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<AdminOpsDbContext>();
    if (db is not null)
    {
        var row = await db.PolicyVersions.AsNoTracking().OrderByDescending(p => p.Version).FirstOrDefaultAsync();
        var snap = row is not null ? FromEntity(row) : policyHistory[1];
        return Results.Ok(ApiOkResponse<object>.Success(ToPublicSanitizedPolicy(snap), ctx.TraceIdentifier));
    }
    var latest = policyHistory[Volatile.Read(ref currentVersion)];
    return Results.Ok(ApiOkResponse<object>.Success(ToPublicSanitizedPolicy(latest), ctx.TraceIdentifier));
});

api.MapPut("/policy", async (UpdatePolicyRequest req, HttpContext ctx) =>
{
    var weightSum = req.ContentWeight + req.MediumWeight + req.QualityWeight + req.ImpactWeight;
    if (weightSum != 100)
        return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "مجموع وزن‌های ارزیابی باید دقیقاً ۱۰۰٪ باشد.", 400, ctx.TraceIdentifier));
    if (req.OtpLength is < 4 or > 6)
        return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "طول کد OTP باید بین ۴ تا ۶ رقم باشد.", 400, ctx.TraceIdentifier));
    if (req.BaleMagicLinkTtlSeconds is < 30 or > 300)
        return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "اعتبار لینک یک‌بارمصرف بله باید بین ۳۰ تا ۳۰۰ ثانیه باشد.", 400, ctx.TraceIdentifier));

    // Actor derived STRICTLY from authenticated session (never X-Verified-Reviewer-Id header).
    var actor = ctx.User.GetUserId();
    var now = DateTimeOffset.UtcNow;

    var db = ctx.RequestServices.GetService<AdminOpsDbContext>();
    if (db is not null)
    {
        var latestVersion = (await db.PolicyVersions.MaxAsync(p => (int?)p.Version)) ?? 0;
        var nextVersion = latestVersion + 1;
        var entity = new PolicyVersionEntity
        {
            Version = nextVersion,
            RequireHumanFinalApprove = true,
            OfficialCatalogTarget = 301,
            ContentWeight = req.ContentWeight,
            MediumWeight = req.MediumWeight,
            QualityWeight = req.QualityWeight,
            ImpactWeight = req.ImpactWeight,
            OtpLength = req.OtpLength,
            BaleTwoStepEnabled = req.BaleTwoStepEnabled,
            BaleMagicLinkTtlSeconds = req.BaleMagicLinkTtlSeconds,
            RegistrationPoints = Math.Max(0, req.RegistrationPoints),
            ProfileCompletedPoints = Math.Max(0, req.ProfileCompletedPoints),
            FirstActivityPoints = Math.Max(0, req.FirstActivityPoints),
            UpdatedBy = actor,
            UpdatedAtUtc = now,
        };
        db.PolicyVersions.Add(entity);
        db.AuditLogs.Add(new AuditLogEntity
        {
            Id = $"aud-{Guid.NewGuid():N}"[..10],
            EntityType = "policy",
            EntityId = nextVersion.ToString(),
            EventType = "policy_updated",
            Actor = actor,
            Summary = $"ثبت نسخه {nextVersion} سیاست‌های سامانه{(string.IsNullOrWhiteSpace(req.Reason) ? "" : $" — {req.Reason}")}",
            CreatedAtUtc = now,
        });
        await db.SaveChangesAsync();
        return Results.Ok(ApiOkResponse<object>.Success(ToPublicSanitizedPolicy(FromEntity(entity)), ctx.TraceIdentifier));
    }

    PolicySnapshot saved;
    lock (policyLock)
    {
        var nextVersion = currentVersion + 1;
        saved = new PolicySnapshot(nextVersion, true, 301, req.ContentWeight, req.MediumWeight, req.QualityWeight, req.ImpactWeight, req.OtpLength, req.BaleTwoStepEnabled, req.BaleMagicLinkTtlSeconds, true, Math.Max(0, req.RegistrationPoints), Math.Max(0, req.ProfileCompletedPoints), Math.Max(0, req.FirstActivityPoints), actor, now);
        policyHistory[nextVersion] = saved;
        currentVersion = nextVersion;
    }
    auditLogs.Enqueue(new AuditLogDto($"aud-{Guid.NewGuid():N}"[..10], "policy_updated", actor, $"ثبت نسخه {saved.Version} سیاست‌های سامانه{(string.IsNullOrWhiteSpace(req.Reason) ? "" : $" — {req.Reason}")}", now));
    return Results.Ok(ApiOkResponse<object>.Success(ToPublicSanitizedPolicy(saved), ctx.TraceIdentifier));
});

api.MapPost("/policy/rollback/{version:int}", async (int version, HttpContext ctx) =>
{
    var actor = ctx.User.GetUserId();
    var now = DateTimeOffset.UtcNow;

    var db = ctx.RequestServices.GetService<AdminOpsDbContext>();
    if (db is not null)
    {
        var targetEntity = await db.PolicyVersions.AsNoTracking().FirstOrDefaultAsync(p => p.Version == version);
        if (targetEntity is null)
            return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", $"نسخه {version} سیاست در تاریخچه یافت نشد.", 404, ctx.TraceIdentifier));
        var nextVersion = ((await db.PolicyVersions.MaxAsync(p => (int?)p.Version)) ?? 0) + 1;
        var restoredEntity = new PolicyVersionEntity
        {
            Version = nextVersion,
            RequireHumanFinalApprove = true,
            OfficialCatalogTarget = targetEntity.OfficialCatalogTarget,
            ContentWeight = targetEntity.ContentWeight,
            MediumWeight = targetEntity.MediumWeight,
            QualityWeight = targetEntity.QualityWeight,
            ImpactWeight = targetEntity.ImpactWeight,
            OtpLength = targetEntity.OtpLength,
            BaleTwoStepEnabled = targetEntity.BaleTwoStepEnabled,
            BaleMagicLinkTtlSeconds = targetEntity.BaleMagicLinkTtlSeconds,
            RegistrationPoints = targetEntity.RegistrationPoints,
            ProfileCompletedPoints = targetEntity.ProfileCompletedPoints,
            FirstActivityPoints = targetEntity.FirstActivityPoints,
            UpdatedBy = actor,
            UpdatedAtUtc = now,
        };
        db.PolicyVersions.Add(restoredEntity);
        db.AuditLogs.Add(new AuditLogEntity
        {
            Id = $"aud-{Guid.NewGuid():N}"[..10],
            EntityType = "policy",
            EntityId = nextVersion.ToString(),
            EventType = "policy_rollback",
            Actor = actor,
            Summary = $"بازگشت سیاست سامانه به نسخه {version} (ثبت به‌عنوان نسخه {nextVersion})",
            CreatedAtUtc = now,
        });
        await db.SaveChangesAsync();
        return Results.Ok(ApiOkResponse<object>.Success(ToPublicSanitizedPolicy(FromEntity(restoredEntity)), ctx.TraceIdentifier));
    }

    if (!policyHistory.TryGetValue(version, out var target))
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", $"نسخه {version} سیاست در تاریخچه یافت نشد.", 404, ctx.TraceIdentifier));
    PolicySnapshot restored;
    lock (policyLock)
    {
        var nextVersion = currentVersion + 1;
        restored = target with { Version = nextVersion, RequireHumanFinalApproval = true, UpdatedBy = actor, UpdatedAtUtc = now };
        policyHistory[nextVersion] = restored;
        currentVersion = nextVersion;
    }
    auditLogs.Enqueue(new AuditLogDto($"aud-{Guid.NewGuid():N}"[..10], "policy_rollback", actor, $"بازگشت سیاست سامانه به نسخه {version} (ثبت به‌عنوان نسخه {restored.Version})", now));
    return Results.Ok(ApiOkResponse<object>.Success(ToPublicSanitizedPolicy(restored), ctx.TraceIdentifier));
});

app.MapAdminIntegrationsEndpoints();
app.Run();

public partial class Program;

record PolicySnapshot(int Version, bool RequireHumanFinalApproval, int OfficialCatalogTarget, int ContentWeight, int MediumWeight, int QualityWeight, int ImpactWeight, int OtpLength, bool BaleTwoStepEnabled, int BaleMagicLinkTtlSeconds, bool BaleMagicLinkSingleUse, int RegistrationPoints, int ProfileCompletedPoints, int FirstActivityPoints, string UpdatedBy, DateTimeOffset UpdatedAtUtc);
record UpdatePolicyRequest(int ContentWeight, int MediumWeight, int QualityWeight, int ImpactWeight, int OtpLength, bool BaleTwoStepEnabled, int BaleMagicLinkTtlSeconds, int RegistrationPoints, int ProfileCompletedPoints, int FirstActivityPoints, string? Reason);
record AuditLogDto(string Id, string EventType, string Actor, string Summary, DateTimeOffset CreatedAt);
