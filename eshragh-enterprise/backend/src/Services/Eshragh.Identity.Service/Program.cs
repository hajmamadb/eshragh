using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Eshragh.BuildingBlocks.Contracts.Common;
using Eshragh.BuildingBlocks.Contracts.Events;
using Eshragh.BuildingBlocks.Contracts.Identity;
using Eshragh.BuildingBlocks.Contracts.Notifications;
using Eshragh.BuildingBlocks.Infrastructure.Integrations;
using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Eshragh.BuildingBlocks.Infrastructure.Observability;
using Eshragh.BuildingBlocks.Infrastructure.Persistence;
using Eshragh.BuildingBlocks.Infrastructure.Security;
using Eshragh.Identity.Service.Data;
using Eshragh.Identity.Service.Endpoints;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://localhost:5101");

var storageOptions = builder.Configuration.GetSection(StorageOptions.SectionName).Get<StorageOptions>() ?? new StorageOptions();
var outboxOptions = builder.Services.AddEshraghOutboxRelay<IdentityDbContext>(builder.Configuration, storageOptions.IsPostgresEnabled);
ProductionStartupGuard.EnforceOrThrow(builder.Environment, storageOptions, outboxOptions, requireDatabase: true);

if (storageOptions.IsPostgresEnabled)
{
    builder.Services.AddDbContext<IdentityDbContext>(o => o.UseNpgsql(storageOptions.PostgresConnectionString));
}
var integrationOptions = builder.Services.AddEshraghIntegrations(builder.Configuration);
builder.Services.AddHttpClient("ShahkarClient", c => c.Timeout = TimeSpan.FromSeconds(8));
builder.AddEshraghObservability("Eshragh.Identity.Service");

var sessions = new ConcurrentDictionary<string, AuthSessionRecord>();
var users = new ConcurrentDictionary<string, ManagedUserDto>();

users["usr-09112713098"] = new ManagedUserDto("usr-09112713098", "09112713098", "محمد بختیاری", "bakhtiari_media", "تهران", "توسعه‌دهنده و کنشگر رسانه‌ای", "developer", true, true);
users["usr-other-01"] = new ManagedUserDto("usr-other-01", "09120001122", "زهرا حسینی", "z_hosseini", "قم", "توزیعگر و طراح موشن", "expert", true, true);
users["usr-other-02"] = new ManagedUserDto("usr-other-02", "09135554433", "علی رضایی", "ali_rezaei", "اصفهان", "مداح و تولیدکننده صوت", "user", false, true);
users["usr-other-03"] = new ManagedUserDto("usr-other-03", "09152223344", "فاطمه کریمی", "f_karimi", "مشهد", "مدرس سواد رسانه", "user", true, false);

builder.Services.AddSingleton<ISessionValidator>(sp =>
    new InProcessIdentitySessionValidator(sp, sessions, users));
builder.Services.AddEshraghAuth(builder.Configuration, builder.Environment, useHttpSessionValidator: false);

var app = builder.Build();
app.UseEshraghCorrelationId();
app.UseEshraghAuth();
app.MapOutboxDiagnostics<IdentityDbContext>();

var memOtpChallenges = new ConcurrentDictionary<string, OtpChallengeState>();
var memOtpSendWindows = new ConcurrentDictionary<string, (int Count, DateTimeOffset ResetAt)>();
var memSmsDeliveries = new ConcurrentDictionary<string, SmsDeliveryRecord>();
var memBaleLinks = new ConcurrentDictionary<string, string>();
var memBalePhoneShareRequests = new ConcurrentDictionary<string, DateTimeOffset>();
var memBaleApprovals = new ConcurrentDictionary<string, BaleLoginApprovalRecord>();
var memBaleIntents = new ConcurrentDictionary<string, BaleCallbackIntent>();
var memMagicLinks = new ConcurrentDictionary<string, OneTimeMagicLink>();
var memAuditLogs = new ConcurrentQueue<AuthAuditRecord>();
memBaleLinks["09112713098"] = "100000001";

static string HashToken(string token) => BaleSecurityRules.HashSecret(token);

static string GenerateUrlSafeToken(int byteCount) =>
    Convert.ToBase64String(RandomNumberGenerator.GetBytes(byteCount))
        .Replace('+', '-')
        .Replace('/', '_')
        .TrimEnd('=');

static bool TryConsumeSendWindow(ConcurrentDictionary<string, (int Count, DateTimeOffset ResetAt)> store, string key, out int currentCount)
{
    var now = DateTimeOffset.UtcNow;
    var entry = store.AddOrUpdate(
        key,
        _ => (1, now.AddMinutes(OtpPolicyEngine.RateLimitWindowMinutes)),
        (_, existing) => existing.ResetAt <= now
            ? (1, now.AddMinutes(OtpPolicyEngine.RateLimitWindowMinutes))
            : (existing.Count + 1, existing.ResetAt));
    currentCount = entry.Count;
    return currentCount <= OtpPolicyEngine.MaxSendPerWindow;
}

static int PeekSendWindowCount(ConcurrentDictionary<string, (int Count, DateTimeOffset ResetAt)> store, string key)
{
    if (!store.TryGetValue(key, out var entry) || entry.ResetAt <= DateTimeOffset.UtcNow)
        return 0;
    return entry.Count;
}

static string RenderTemplateBody(string code, IReadOnlyDictionary<string, string> variables, string fallback)
{
    var tpl = DefaultMessageTemplates.Get(code);
    if (tpl is null) return fallback;
    var rendered = MessageTemplateEngine.Render(tpl, variables);
    return rendered.Ok ? rendered.Body : fallback;
}

static string ResolveRequestIpHash(HttpContext ctx)
{
    var ip = ctx.Request.Headers["X-Forwarded-For"].FirstOrDefault()?.Split(',')[0].Trim()
             ?? ctx.Connection.RemoteIpAddress?.ToString()
             ?? "unknown";
    return BaleSecurityRules.HashSecret(ip)[..16];
}

static string ResolveDeviceHash(HttpContext ctx)
{
    var ua = ctx.Request.Headers.UserAgent.FirstOrDefault() ?? "unknown";
    return BaleSecurityRules.HashSecret(ua)[..16];
}

async Task WriteAuditAsync(HttpContext ctx, string eventType, string outcome, string? userId = null, string? phone = null, object? details = null)
{
    var id = $"aud-{Guid.NewGuid():N}"[..16];
    var ipHash = ResolveRequestIpHash(ctx);
    var detailsJson = details is null ? "{}" : JsonSerializer.Serialize(details);
    var now = DateTimeOffset.UtcNow;

    var db = ctx.RequestServices.GetService<IdentityDbContext>();
    if (db is not null)
    {
        db.AuthAuditLogs.Add(new AuthAuditLogEntity
        {
            Id = id,
            EventType = eventType,
            UserId = userId,
            Phone = phone,
            ActorIpHash = ipHash,
            CorrelationId = ctx.TraceIdentifier,
            Outcome = outcome,
            DetailsJson = detailsJson,
            CreatedAtUtc = now,
        });
        await db.SaveChangesAsync();
    }
    else
    {
        memAuditLogs.Enqueue(new AuthAuditRecord(id, eventType, userId, phone, ipHash, ctx.TraceIdentifier, outcome, detailsJson, now));
        while (memAuditLogs.Count > 500) memAuditLogs.TryDequeue(out _);
    }
}

CookieOptions BuildSessionCookieOptions(DateTimeOffset expiresAtUtc) =>
    EshraghCookiePolicy.BuildSessionCookieOptions(app.Environment.IsProduction(), expiresAtUtc);

bool IsValidBaleWebhookSecret(string? provided)
{
    var configured = integrationOptions.BaleWebhookSecret;
    if (string.IsNullOrWhiteSpace(configured) || configured.Length < 16)
        return false;
    return BaleSecurityRules.FixedTimeEquals(configured, provided);
}

app.MapGet("/health/live", () => Results.Ok(new { status = "healthy", service = "Eshragh.Identity.Service" }));
app.MapEshraghReadyHealth<IdentityDbContext>(storageOptions, outboxOptions);

app.MapPost("/internal/sessions/validate", async (ValidateSessionRequest req, ISessionValidator validator, HttpContext ctx) =>
{
    if (!OutboxRelayExtensions.ValidateInternalEventKey(ctx, outboxOptions))
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "کلید داخلی نامعتبر است.", 403, ctx.TraceIdentifier), statusCode: 403);

    var validated = await validator.ValidateTokenAsync(req.Token ?? "", ctx.RequestAborted);
    return validated is null ? Results.NotFound() : Results.Ok(validated);
});

var api = app.MapGroup("/api/v1/identity");
api.MapIdentityParityEndpoints(app, BuildSessionCookieOptions);

api.MapGet("/integrations/status", () => Results.Ok(ApiOkResponse<object>.Success(new
{
    tsmsConfigured = integrationOptions.IsTsmsConfigured,
    smsOutboundEnabled = integrationOptions.EnableOutboundSms,
    baleConfigured = integrationOptions.IsBaleConfigured,
    baleOutboundEnabled = integrationOptions.EnableOutboundBale,
    baleBotUsername = integrationOptions.BaleBotUsername,
    baleBotUrl = BaleSecurityRules.BuildBaleBotUrl(integrationOptions.BaleBotUsername),
}, "integrations-status"))).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapGet("/sms-deliveries", async (HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<IdentityDbContext>();
    if (db is not null)
    {
        var items = await db.SmsDeliveries.AsNoTracking()
            .OrderByDescending(d => d.CreatedAtUtc)
            .Take(100)
            .ToListAsync();
        return Results.Ok(ApiOkResponse<object>.Success(new { items }, ctx.TraceIdentifier));
    }
    return Results.Ok(ApiOkResponse<object>.Success(new
    {
        items = memSmsDeliveries.Values.OrderByDescending(d => d.CreatedAtUtc).Take(100).ToList(),
    }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapGet("/audit-logs", async (HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<IdentityDbContext>();
    if (db is not null)
    {
        var items = await db.AuthAuditLogs.AsNoTracking()
            .OrderByDescending(a => a.CreatedAtUtc)
            .Take(100)
            .ToListAsync();
        return Results.Ok(ApiOkResponse<object>.Success(new { items }, ctx.TraceIdentifier));
    }
    return Results.Ok(ApiOkResponse<object>.Success(new
    {
        items = memAuditLogs.OrderByDescending(a => a.CreatedAtUtc).Take(100).ToList(),
    }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapPost("/otp/send", async (SendOtpRequest req, ISmsProvider smsClient, IBaleProvider baleClient, HttpContext ctx) =>
{
    ctx.Response.Headers.CacheControl = "no-store";
    var phone = BaleSecurityRules.NormalizeIranianPhone(req.Phone);
    if (phone is null)
        return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "شماره همراه معتبر نیست.", 400, ctx.TraceIdentifier));

    var channel = (req.Channel ?? "both").Trim().ToLowerInvariant();
    var botUrl = BaleSecurityRules.BuildBaleBotUrl(integrationOptions.BaleBotUsername);
    var now = DateTimeOffset.UtcNow;
    var ipHash = ResolveRequestIpHash(ctx);
    var deviceHash = ResolveDeviceHash(ctx);
    var rateKey = $"otp:{phone}:{ipHash}:{deviceHash}";

    var db = ctx.RequestServices.GetService<IdentityDbContext>();
    string? chatId = null;
    OtpChallengeState? existingChallenge = null;

    if (db is not null)
    {
        var link = await db.BaleChatLinks.AsNoTracking().FirstOrDefaultAsync(b => b.Phone == phone);
        chatId = link?.ChatId;
        var entity = await db.OtpChallenges.AsNoTracking().FirstOrDefaultAsync(o => o.Phone == phone);
        if (entity is not null)
        {
            existingChallenge = new OtpChallengeState(
                entity.Phone, entity.CodeHash, entity.Channel, entity.AttemptCount,
                entity.MaxAttempts, entity.LockedUntilUtc, entity.LastSentAtUtc,
                entity.ExpiresAtUtc, entity.ConsumedAtUtc);
        }
    }
    else
    {
        memBaleLinks.TryGetValue(phone, out chatId);
        memOtpChallenges.TryGetValue(phone, out existingChallenge);
    }

    var sendsInWindow = PeekSendWindowCount(memOtpSendWindows, rateKey);
    var decision = OtpPolicyEngine.CanSendOtp(existingChallenge, channel, !string.IsNullOrWhiteSpace(chatId), sendsInWindow, now);
    if (!decision.Allowed)
    {
        if (decision.RetryAfterSeconds > 0)
            ctx.Response.Headers.RetryAfter = decision.RetryAfterSeconds.ToString();

        return Results.Json(new
        {
            ok = false,
            code = decision.Code,
            messageFa = decision.MessageFa,
            retryAfterSeconds = decision.RetryAfterSeconds,
            botUrl = decision.Code == "BALE_CHAT_NOT_LINKED" ? botUrl : null,
            correlationId = ctx.TraceIdentifier,
        }, statusCode: decision.HttpStatus);
    }

    if (app.Environment.IsProduction() && channel == "sms" && !integrationOptions.IsTsmsConfigured)
    {
        return Results.Json(ApiErrorResponse.Create("TSMS_NOT_CONFIGURED", "سرویس پیامک در سرور پیکربندی نشده است.", 503, ctx.TraceIdentifier), statusCode: 503);
    }

    TryConsumeSendWindow(memOtpSendWindows, rateKey, out _);

    // 4-digit OTP strictly hashed at rest; NEVER returned or logged.
    var code = RandomNumberGenerator.GetInt32(1000, 10000).ToString();
    var codeHash = OtpPolicyEngine.HashOtp(phone, code);
    var expiresAt = now.AddSeconds(OtpPolicyEngine.OtpLifetimeSeconds);

    if (db is not null)
    {
        var tracked = await db.OtpChallenges.FirstOrDefaultAsync(o => o.Phone == phone);
        if (tracked is null)
        {
            db.OtpChallenges.Add(new OtpChallengeEntity
            {
                Phone = phone,
                CodeHash = codeHash,
                Channel = channel,
                AttemptCount = 0,
                MaxAttempts = OtpPolicyEngine.MaxVerifyAttempts,
                ResendCount = 1,
                LockedUntilUtc = null,
                LastSentAtUtc = now,
                ExpiresAtUtc = expiresAt,
                ConsumedAtUtc = null,
                ClientIpHash = ipHash,
                DeviceHash = deviceHash,
                CorrelationId = ctx.TraceIdentifier,
                CreatedAtUtc = now,
            });
        }
        else
        {
            tracked.CodeHash = codeHash;
            tracked.Channel = channel;
            tracked.AttemptCount = 0;
            tracked.ResendCount += 1;
            tracked.LockedUntilUtc = null;
            tracked.LastSentAtUtc = now;
            tracked.ExpiresAtUtc = expiresAt;
            tracked.ConsumedAtUtc = null;
            tracked.ClientIpHash = ipHash;
            tracked.DeviceHash = deviceHash;
            tracked.CorrelationId = ctx.TraceIdentifier;
        }
        await db.SaveChangesAsync();
    }
    else
    {
        memOtpChallenges[phone] = new OtpChallengeState(
            phone, codeHash, channel, 0, OtpPolicyEngine.MaxVerifyAttempts,
            null, now, expiresAt, null);
    }

    var smsStatus = "skipped";
    var baleStatus = string.IsNullOrWhiteSpace(chatId) ? "not_linked" : "skipped";
    string? baleApprovalToken = null;

    if (channel is "sms" or "both")
    {
        var deliveryId = $"sms-{Guid.NewGuid():N}"[..16];
        var smsRes = await smsClient.SendOtpAsync(phone, code, ctx.RequestAborted);
        smsStatus = smsRes.Status;

        if (db is not null)
        {
            db.SmsDeliveries.Add(new SmsDeliveryEntity
            {
                Id = deliveryId,
                UserId = $"usr-{phone}",
                Phone = phone,
                TemplateCode = "auth.otp.sms.fa",
                Provider = smsClient.ProviderName,
                ProviderMessageId = smsRes.ProviderMessageId,
                Status = smsRes.Status is "sent" or "simulated" ? smsRes.Status : SmsDeliveryStatuses.Failed,
                FailureCode = smsRes.Status is "sent" or "simulated" ? null : smsRes.DiagnosticCode,
                FailureMessage = smsRes.FailureMessage,
                AttemptCount = 1,
                SentAtUtc = smsRes.Status is "sent" ? now : null,
                CreatedAtUtc = now,
            });
            await db.SaveChangesAsync();
        }
        else
        {
            memSmsDeliveries[deliveryId] = new SmsDeliveryRecord(
                deliveryId, $"usr-{phone}", phone, "auth.otp.sms.fa", smsClient.ProviderName,
                smsRes.ProviderMessageId, smsRes.Status, smsRes.DiagnosticCode, 1,
                smsRes.Status is "sent" ? now : null, now);
        }
    }

    if (channel is "bale" or "both" && !string.IsNullOrWhiteSpace(chatId))
    {
        // Cancel prior pending approvals for this phone before issuing a new one.
        if (db is not null)
        {
            var prior = await db.BaleLoginApprovals
                .Where(a => a.Phone == phone && a.Status == "pending")
                .ToListAsync();
            foreach (var p in prior) p.Status = "cancelled";
        }
        else
        {
            foreach (var kv in memBaleApprovals.Where(kv => kv.Value.Phone == phone && kv.Value.Status == "pending").ToList())
                memBaleApprovals[kv.Key] = kv.Value with { Status = "cancelled" };
        }

        // Generate 43-char base64url approval token (32 random bytes).
        baleApprovalToken = GenerateUrlSafeToken(32);
        var tokenHash = HashToken(baleApprovalToken);

        if (db is not null)
        {
            db.BaleLoginApprovals.Add(new BaleLoginApprovalEntity
            {
                TokenHash = tokenHash,
                Phone = phone,
                ChatId = chatId,
                Status = "pending",
                TraceId = ctx.TraceIdentifier,
                ExpiresAtUtc = expiresAt,
                CreatedAtUtc = now,
            });
            await db.SaveChangesAsync();
        }
        else
        {
            memBaleApprovals[tokenHash] = new BaleLoginApprovalRecord(tokenHash, phone, chatId, "pending", ctx.TraceIdentifier, expiresAt, null, null);
        }

        var msg = RenderTemplateBody(
            "bale.login.requested.fa",
            new Dictionary<string, string> { ["otpCode"] = code, ["expiresInMinutes"] = "2" },
            integrationOptions.OtpMessageTemplate.Replace("{otp}", code, StringComparison.OrdinalIgnoreCase));

        var baleRes = await baleClient.SendLoginApprovalAsync(
            chatId,
            msg,
            BaleSecurityRules.BuildOtpApproveCallbackData(baleApprovalToken),
            ctx.RequestAborted);
        baleStatus = baleRes.Status;
    }

    var smsOk = smsStatus is "sent" or "simulated";
    var baleOk = baleStatus is "sent";
    var anyOk = (channel == "sms" && smsOk) ||
                (channel == "bale" && baleOk) ||
                (channel == "both" && (smsOk || baleOk));

    if (!anyOk && app.Environment.IsProduction())
    {
        await WriteAuditAsync(ctx, "user.otp.requested", "all_channels_failed", phone: phone, details: new { channel, smsStatus, baleStatus });
        return Results.Json(ApiErrorResponse.Create("OTP_ALL_CHANNELS_FAILED", "ارسال کد تأیید از تمام کانال‌های انتخابی ناموفق بود.", 502, ctx.TraceIdentifier), statusCode: 502);
    }

    await WriteAuditAsync(ctx, "user.otp.requested", "sent", phone: phone, details: new { channel, smsStatus, baleStatus });

    var overallDelivery = (smsStatus == "sent" || baleStatus == "sent") ? "sent" : "simulated";
    return Results.Ok(ApiOkResponse<object>.Success(new
    {
        delivery = overallDelivery,
        channel,
        channels = new { sms = smsStatus, bale = baleStatus },
        expiresInSeconds = OtpPolicyEngine.OtpLifetimeSeconds,
        otpLength = OtpPolicyEngine.OtpDigits,
        retryAfterSeconds = OtpPolicyEngine.ResendCooldownSeconds,
        botUrl,
        baleApprovalToken = baleStatus is "sent" ? baleApprovalToken : null,
    }, ctx.TraceIdentifier));
});

api.MapPost("/otp/verify", async (VerifyOtpRequest req, HttpContext ctx) =>
{
    ctx.Response.Headers.CacheControl = "no-store";
    var phone = BaleSecurityRules.NormalizeIranianPhone(req.Phone);
    if (phone is null)
        return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "شماره همراه معتبر نیست.", 400, ctx.TraceIdentifier));

    var code = BaleSecurityRules.NormalizeDigits(req.Code).Trim();
    var now = DateTimeOffset.UtcNow;
    var db = ctx.RequestServices.GetService<IdentityDbContext>();

    OtpChallengeState? state = null;
    OtpChallengeEntity? tracked = null;
    if (db is not null)
    {
        tracked = await db.OtpChallenges.FirstOrDefaultAsync(o => o.Phone == phone);
        if (tracked is not null)
        {
            state = new OtpChallengeState(
                tracked.Phone, tracked.CodeHash, tracked.Channel, tracked.AttemptCount,
                tracked.MaxAttempts, tracked.LockedUntilUtc, tracked.LastSentAtUtc,
                tracked.ExpiresAtUtc, tracked.ConsumedAtUtc);
        }
    }
    else
    {
        memOtpChallenges.TryGetValue(phone, out state);
    }

    var eval = OtpPolicyEngine.EvaluateVerifyAttempt(state, phone, code, now);
    if (!eval.Allowed)
    {
        if (eval.Code is "INVALID_OTP" or "OTP_LOCKED" && state is not null)
        {
            if (db is not null && tracked is not null)
            {
                tracked.AttemptCount += 1;
                if (eval.ShouldLock) tracked.LockedUntilUtc = eval.LockedUntilUtc;
                await db.SaveChangesAsync();
            }
            else
            {
                memOtpChallenges[phone] = state with
                {
                    AttemptCount = state.AttemptCount + 1,
                    LockedUntilUtc = eval.ShouldLock ? eval.LockedUntilUtc : state.LockedUntilUtc,
                };
            }
        }

        if (eval.RetryAfterSeconds > 0)
            ctx.Response.Headers.RetryAfter = eval.RetryAfterSeconds.ToString();

        await WriteAuditAsync(ctx, "user.otp.failed", eval.Code, phone: phone);
        return Results.Json(new
        {
            ok = false,
            code = eval.Code,
            messageFa = eval.MessageFa,
            retryAfterSeconds = eval.RetryAfterSeconds,
            correlationId = ctx.TraceIdentifier,
        }, statusCode: eval.HttpStatus);
    }

    // Consume OTP atomically (single-use) and cancel pending Bale approvals.
    if (db is not null && tracked is not null)
    {
        tracked.ConsumedAtUtc = now;
        var pendingApprovals = await db.BaleLoginApprovals
            .Where(a => a.Phone == phone && a.Status == "pending")
            .ToListAsync();
        foreach (var a in pendingApprovals) a.Status = "consumed";
    }
    else if (state is not null)
    {
        memOtpChallenges[phone] = state with { ConsumedAtUtc = now };
        foreach (var kv in memBaleApprovals.Where(kv => kv.Value.Phone == phone && kv.Value.Status == "pending").ToList())
            memBaleApprovals[kv.Key] = kv.Value with { Status = "consumed" };
    }

    var token = GenerateUrlSafeToken(32);
    var expiresAt = now.Add(EshraghCookiePolicy.SessionLifetime);
    bool isNewUser;
    bool profileCompleted = false;
    bool hasPassword = false;
    string userId = $"usr-{phone}";
    string fullName = string.Empty;
    string accessRole = EshraghRoles.User;

    if (db is not null)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Phone == phone);
        if (user is null)
        {
            isNewUser = true;
            user = new UserEntity
            {
                UserId = userId,
                Phone = phone,
                FullName = string.Empty,
                ProfileCompleted = false,
                IsNewUserPendingOnboarding = true,
                LastLoginAtUtc = now,
                CreatedAtUtc = now,
                UpdatedAtUtc = now,
            };
            db.Users.Add(user);
            var evt = new UserRegisteredEvent($"evt-{Guid.NewGuid():N}"[..16], ctx.TraceIdentifier, userId, phone, "", now);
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
        }
        else
        {
            isNewUser = false;
            userId = user.UserId;
            fullName = user.FullName;
            accessRole = EshraghRoles.Normalize(user.AccessRole);
            profileCompleted = user.ProfileCompleted;
            hasPassword = !string.IsNullOrWhiteSpace(user.PasswordHash);
            user.LastLoginAtUtc = now;
            user.UpdatedAtUtc = now;
        }
        db.AuthSessions.Add(new AuthSessionEntity
        {
            TokenHash = HashToken(token),
            SessionId = Guid.NewGuid().ToString("N")[..12],
            Phone = phone,
            UserAgent = (ctx.Request.Headers.UserAgent.FirstOrDefault() ?? string.Empty)[..Math.Min(200, (ctx.Request.Headers.UserAgent.FirstOrDefault() ?? string.Empty).Length)],
            IpAddress = ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            LastSeenAtUtc = now,
            CreatedAtUtc = now,
            ExpiresAtUtc = expiresAt,
        });
        await db.SaveChangesAsync();
    }
    else
    {
        var matchedUser = users.Values.FirstOrDefault(u => u.Phone == phone);
        isNewUser = matchedUser is null;
        if (matchedUser is not null)
        {
            userId = matchedUser.Id;
            fullName = matchedUser.FullName;
            accessRole = matchedUser.AccessRole;
            profileCompleted = !string.IsNullOrWhiteSpace(matchedUser.FullName);
        }
        sessions[token] = new AuthSessionRecord(token, phone, fullName, expiresAt);
    }

    var redirect = OtpPolicyEngine.DetermineOnboardingRedirect(isNewUser, profileCompleted, hasPassword, req.ReturnTo);
    ctx.Response.Cookies.Append(EshraghCookiePolicy.SessionCookieName, token, BuildSessionCookieOptions(expiresAt));
    await WriteAuditAsync(ctx, "user.login.completed", isNewUser ? "registered" : "logged_in", userId, phone, new { method = "otp" });

    return Results.Ok(ApiOkResponse<object>.Success(new
    {
        authenticated = true,
        isNewUser = redirect.IsNewUser,
        userId,
        phone,
        fullName,
        accessRole,
        profileCompleted = redirect.ProfileCompleted,
        hasPassword = redirect.HasPassword,
        needsSecuritySetup = redirect.NeedsSecuritySetup,
        firstActivityEligible = redirect.FirstActivityEligible,
        nextPath = redirect.NextPath,
    }, ctx.TraceIdentifier));
});

api.MapPost("/bale/approval-status", async (BaleApprovalStatusRequest req, HttpContext ctx) =>
{
    ctx.Response.Headers.CacheControl = "no-store";
    var rawToken = (req.Token ?? string.Empty).Trim();
    if (rawToken.Length != 43)
        return Results.Ok(ApiOkResponse<object>.Success(new { status = "expired" }, ctx.TraceIdentifier));

    var tokenHash = HashToken(rawToken);
    var now = DateTimeOffset.UtcNow;
    var db = ctx.RequestServices.GetService<IdentityDbContext>();

    string? approvedPhone = null;
    if (db is not null)
    {
        var approval = await db.BaleLoginApprovals.FirstOrDefaultAsync(a => a.TokenHash == tokenHash);
        if (approval is null || approval.ExpiresAtUtc < now || approval.Status is "cancelled" or "consumed")
            return Results.Ok(ApiOkResponse<object>.Success(new { status = "expired" }, ctx.TraceIdentifier));

        if (approval.Status == "pending")
            return Results.Ok(ApiOkResponse<object>.Success(new { status = "pending" }, ctx.TraceIdentifier));

        approval.Status = "consumed";
        approval.ConsumedAtUtc = now;
        approvedPhone = approval.Phone;

        var sessionToken = GenerateUrlSafeToken(32);
        var expiresAt = now.Add(EshraghCookiePolicy.SessionLifetime);
        var user = await db.Users.FirstOrDefaultAsync(u => u.Phone == approvedPhone);
        var isNewUser = user is null;
        if (user is null)
        {
            user = new UserEntity
            {
                UserId = $"usr-{approvedPhone}",
                Phone = approvedPhone,
                FullName = string.Empty,
                ProfileCompleted = false,
                IsNewUserPendingOnboarding = true,
                LastLoginAtUtc = now,
                CreatedAtUtc = now,
                UpdatedAtUtc = now,
            };
            db.Users.Add(user);
        }
        else
        {
            user.LastLoginAtUtc = now;
            user.UpdatedAtUtc = now;
        }
        db.AuthSessions.Add(new AuthSessionEntity
        {
            TokenHash = HashToken(sessionToken),
            SessionId = Guid.NewGuid().ToString("N")[..12],
            Phone = approvedPhone,
            LastSeenAtUtc = now,
            CreatedAtUtc = now,
            ExpiresAtUtc = expiresAt,
        });
        await db.SaveChangesAsync();

        var redirect = OtpPolicyEngine.DetermineOnboardingRedirect(isNewUser, user.ProfileCompleted, !string.IsNullOrWhiteSpace(user.PasswordHash));
        ctx.Response.Cookies.Append(EshraghCookiePolicy.SessionCookieName, sessionToken, BuildSessionCookieOptions(expiresAt));
        await WriteAuditAsync(ctx, "bale.login.approved", "consumed", user.UserId, approvedPhone);

        return Results.Ok(ApiOkResponse<object>.Success(new
        {
            status = "approved",
            authenticated = true,
            isNewUser = redirect.IsNewUser,
            userId = user.UserId,
            phone = approvedPhone,
            fullName = user.FullName,
            accessRole = EshraghRoles.Normalize(user.AccessRole),
            profileCompleted = redirect.ProfileCompleted,
            hasPassword = redirect.HasPassword,
            needsSecuritySetup = redirect.NeedsSecuritySetup,
            nextPath = redirect.NextPath,
        }, ctx.TraceIdentifier));
    }

    if (!memBaleApprovals.TryGetValue(tokenHash, out var memApproval) ||
        memApproval.ExpiresAtUtc < now ||
        memApproval.Status is "cancelled" or "consumed")
    {
        return Results.Ok(ApiOkResponse<object>.Success(new { status = "expired" }, ctx.TraceIdentifier));
    }

    if (memApproval.Status == "pending")
        return Results.Ok(ApiOkResponse<object>.Success(new { status = "pending" }, ctx.TraceIdentifier));

    memBaleApprovals[tokenHash] = memApproval with { Status = "consumed", ConsumedAtUtc = now };
    approvedPhone = memApproval.Phone;
    var memToken = GenerateUrlSafeToken(32);
    var memExpires = now.Add(EshraghCookiePolicy.SessionLifetime);
    var memUser = users.Values.FirstOrDefault(u => u.Phone == approvedPhone);
    sessions[memToken] = new AuthSessionRecord(memToken, approvedPhone, memUser?.FullName ?? string.Empty, memExpires);
    ctx.Response.Cookies.Append(EshraghCookiePolicy.SessionCookieName, memToken, BuildSessionCookieOptions(memExpires));
    return Results.Ok(ApiOkResponse<object>.Success(new
    {
        status = "approved",
        authenticated = true,
        phone = approvedPhone,
        fullName = memUser?.FullName ?? string.Empty,
        accessRole = memUser?.AccessRole ?? EshraghRoles.User,
        profileCompleted = memUser is not null,
        nextPath = memUser is not null ? "/dashboard" : "/profile-completion",
    }, ctx.TraceIdentifier));
});

async Task<IResult> HandleBaleWebhookAsync(JsonElement update, string? providedSecret, IBaleProvider baleClient, HttpContext ctx)
{
    if (string.IsNullOrWhiteSpace(integrationOptions.BaleWebhookSecret) && app.Environment.IsProduction())
        return Results.Json(ApiErrorResponse.Create("SERVICE_UNAVAILABLE", "وب‌هوک بله پیکربندی نشده است.", 503, ctx.TraceIdentifier), statusCode: 503);

    if (!string.IsNullOrWhiteSpace(integrationOptions.BaleWebhookSecret) && !IsValidBaleWebhookSecret(providedSecret))
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "کلید وب‌هوک بله نامعتبر است.", 403, ctx.TraceIdentifier), statusCode: 403);

    var db = ctx.RequestServices.GetService<IdentityDbContext>();
    var now = DateTimeOffset.UtcNow;

    // 1. Handle inline callback queries (magic link & OTP instant login approval).
    if (update.TryGetProperty("callback_query", out var cq))
    {
        var callbackQueryId = cq.TryGetProperty("id", out var idEl) ? idEl.ToString() : "";
        var data = cq.TryGetProperty("data", out var dataEl) ? dataEl.GetString() ?? "" : "";
        var senderChatId = cq.TryGetProperty("from", out var fromEl) && fromEl.TryGetProperty("id", out var uidEl)
            ? uidEl.ToString()
            : "";
        var callbackChatId = cq.TryGetProperty("message", out var msgEl) &&
                             msgEl.TryGetProperty("chat", out var chatEl) &&
                             chatEl.TryGetProperty("id", out var cidEl)
            ? cidEl.ToString()
            : senderChatId;

        if (!string.Equals(senderChatId, callbackChatId, StringComparison.Ordinal) || string.IsNullOrWhiteSpace(senderChatId))
        {
            await baleClient.AnswerCallbackQueryAsync(callbackQueryId, "این دکمه فقط برای صاحب حساب معتبر است.", ctx.RequestAborted);
            return Results.Ok(new { ok = true, status = "forbidden" });
        }

        // 1a. On-demand Bale-verified 60s single-use magic link
        if (BaleSecurityRules.TryExtractIntentId(data, out var intentId))
        {
            var rawCode = GenerateUrlSafeToken(8);
            var codeHash = HashToken(rawCode);
            string targetPhone;
            string safeTargetPath;

            if (db is not null)
            {
                var intent = await db.BaleCallbackIntents.AsNoTracking().FirstOrDefaultAsync(i => i.IntentId == intentId);
                if (intent is null || intent.RevokedAtUtc is not null)
                {
                    await baleClient.AnswerCallbackQueryAsync(callbackQueryId, "درخواست نامعتبر یا منقضی شده است.", ctx.RequestAborted);
                    return Results.Ok(new { ok = true, status = "intent_expired" });
                }

                var activeLink = await db.BaleChatLinks.AsNoTracking().FirstOrDefaultAsync(b => b.Phone == intent.Phone);
                if (activeLink is null || !BaleSecurityRules.CanMintForSender(intent.ChatId, activeLink.ChatId, senderChatId, intent.ExpiresAtUtc, now))
                {
                    await baleClient.AnswerCallbackQueryAsync(callbackQueryId, "این دکمه فقط برای صاحب حساب معتبر است.", ctx.RequestAborted);
                    await WriteAuditAsync(ctx, "bale.login.rejected", "chat_mismatch", phone: intent.Phone);
                    return Results.Ok(new { ok = true, status = "forbidden" });
                }

                targetPhone = intent.Phone;
                safeTargetPath = SafeRedirectValidator.ValidateOrDefault(intent.TargetPath, "/notifications");
                db.BaleMagicLinks.Add(new BaleMagicLinkEntity
                {
                    Code = codeHash,
                    CodeHash = codeHash,
                    Phone = targetPhone,
                    ChatId = intent.ChatId,
                    TargetPath = safeTargetPath,
                    MaxUses = 1,
                    ExpiresAtUtc = now.AddSeconds(60),
                    CreatedAtUtc = now,
                });
                await db.SaveChangesAsync();
            }
            else
            {
                if (!memBaleIntents.TryGetValue(intentId, out var memIntent) ||
                    !memBaleLinks.TryGetValue(memIntent.Phone, out var activeChatId) ||
                    !BaleSecurityRules.CanMintForSender(memIntent.ChatId, activeChatId, senderChatId, memIntent.ExpiresAtUtc, now))
                {
                    await baleClient.AnswerCallbackQueryAsync(callbackQueryId, "این دکمه معتبر نیست یا منقضی شده است.", ctx.RequestAborted);
                    return Results.Ok(new { ok = true, status = "rejected" });
                }
                targetPhone = memIntent.Phone;
                safeTargetPath = SafeRedirectValidator.ValidateOrDefault(memIntent.TargetPath, "/notifications");
                memMagicLinks[codeHash] = new OneTimeMagicLink(codeHash, targetPhone, memIntent.ChatId, safeTargetPath, now.AddSeconds(60));
            }

            var shortUrl = $"https://masalname.ir/l/{rawCode}";
            await baleClient.AnswerCallbackQueryAsync(callbackQueryId, "لینک یک‌بارمصرف اختصاصی شما آماده شد (معتبر ۶۰ ثانیه).", ctx.RequestAborted);
            var body = RenderTemplateBody(
                "bale.magic-link.created.fa",
                new Dictionary<string, string> { ["actionUrl"] = shortUrl, ["expiresInSeconds"] = "60" },
                $"لینک یک‌بارمصرف و اختصاصی شما (تا ۶۰ ثانیه):\n{shortUrl}");
            await baleClient.SendMessageAsync(senderChatId, body, inlineButtonText: "باز کردن در مرورگر", inlineUrl: shortUrl, ct: ctx.RequestAborted);
            await WriteAuditAsync(ctx, "bale.magic_link.created", "minted", phone: targetPhone);
            return Results.Ok(new { ok = true, status = "minted", targetPath = safeTargetPath });
        }

        // 1b. OTP quick login approval button
        if (BaleSecurityRules.TryExtractOtpApproveToken(data, out var approvalToken))
        {
            var tokenHash = HashToken(approvalToken);
            bool accepted = false;
            string? approvedPhone = null;

            if (db is not null)
            {
                var approval = await db.BaleLoginApprovals.FirstOrDefaultAsync(a => a.TokenHash == tokenHash);
                if (approval is not null && approval.Status == "pending" && approval.ExpiresAtUtc >= now)
                {
                    var activeLink = await db.BaleChatLinks.AsNoTracking().FirstOrDefaultAsync(b => b.Phone == approval.Phone);
                    if (activeLink is not null && BaleSecurityRules.CanMintForSender(approval.ChatId, activeLink.ChatId, senderChatId, approval.ExpiresAtUtc, now))
                    {
                        approval.Status = "approved";
                        approval.ApprovedAtUtc = now;
                        approvedPhone = approval.Phone;
                        accepted = true;
                        await db.SaveChangesAsync();
                    }
                }
            }
            else if (memBaleApprovals.TryGetValue(tokenHash, out var memApproval) &&
                     memApproval.Status == "pending" &&
                     memBaleLinks.TryGetValue(memApproval.Phone, out var activeChatId) &&
                     BaleSecurityRules.CanMintForSender(memApproval.ChatId, activeChatId, senderChatId, memApproval.ExpiresAtUtc, now))
            {
                memBaleApprovals[tokenHash] = memApproval with { Status = "approved", ApprovedAtUtc = now };
                approvedPhone = memApproval.Phone;
                accepted = true;
            }

            await baleClient.AnswerCallbackQueryAsync(
                callbackQueryId,
                accepted ? "ورود تأیید شد. به صفحهٔ ورود برگردید." : "درخواست ورود معتبر نیست یا منقضی شده است.",
                ctx.RequestAborted);

            var replyText = accepted
                ? RenderTemplateBody("bale.login.approved.fa", new Dictionary<string, string> { ["userName"] = "کاربر" }, "تأیید ورود به اشراق با موفقیت انجام شد.")
                : RenderTemplateBody("bale.login.rejected.fa", new Dictionary<string, string> { ["reason"] = "درخواست نامعتبر یا منقضی شده است" }, "ورود به اشراق ممکن نشد.");

            await baleClient.SendMessageAsync(senderChatId, replyText, ct: ctx.RequestAborted);
            await WriteAuditAsync(ctx, accepted ? "bale.login.approved" : "bale.login.rejected", accepted ? "approved" : "rejected", phone: approvedPhone);
            return Results.Ok(new { ok = true, status = accepted ? "approved" : "rejected" });
        }

        return Results.Ok(new { ok = true, ignored = true });
    }

    // 2. Handle private bot commands (/start, /stop, /id) and contact share linking.
    if (update.TryGetProperty("message", out var message) &&
        message.TryGetProperty("chat", out var mChat) &&
        message.TryGetProperty("from", out var mFrom))
    {
        var chatType = mChat.TryGetProperty("type", out var ctEl) ? ctEl.GetString() : "";
        var chatId = mChat.TryGetProperty("id", out var cidEl) ? cidEl.ToString() : "";
        var senderId = mFrom.TryGetProperty("id", out var sidEl) ? sidEl.ToString() : "";
        if (chatType != "private" || string.IsNullOrWhiteSpace(chatId) || chatId != senderId)
            return Results.Ok(new { ok = true, ignored = true });

        var text = message.TryGetProperty("text", out var tEl) ? (tEl.GetString() ?? "").Trim() : "";
        if (text.StartsWith("/id", StringComparison.OrdinalIgnoreCase))
        {
            await baleClient.SendMessageAsync(chatId, $"شناسه گفت‌وگوی شما: {chatId}", ct: ctx.RequestAborted);
            return Results.Ok(new { ok = true, command = "id" });
        }

        if (text.StartsWith("/stop", StringComparison.OrdinalIgnoreCase))
        {
            if (db is not null)
            {
                var links = await db.BaleChatLinks.Where(b => b.ChatId == chatId).ToListAsync();
                db.BaleChatLinks.RemoveRange(links);
                await db.SaveChangesAsync();
            }
            else
            {
                foreach (var kv in memBaleLinks.Where(kv => kv.Value == chatId).ToList())
                    memBaleLinks.TryRemove(kv.Key, out _);
            }
            await baleClient.SendMessageAsync(chatId, "اتصال ربات بله لغو شد.", ct: ctx.RequestAborted);
            return Results.Ok(new { ok = true, command = "stop" });
        }

        if (text.StartsWith("/start", StringComparison.OrdinalIgnoreCase))
        {
            var reqExpiry = now.AddMinutes(15);
            if (db is not null)
            {
                var existingReq = await db.BalePhoneShareRequests.FirstOrDefaultAsync(r => r.ChatId == chatId);
                if (existingReq is null)
                    db.BalePhoneShareRequests.Add(new BalePhoneShareRequestEntity { ChatId = chatId, ExpiresAtUtc = reqExpiry, CreatedAtUtc = now });
                else
                    existingReq.ExpiresAtUtc = reqExpiry;
                await db.SaveChangesAsync();
            }
            else
            {
                memBalePhoneShareRequests[chatId] = reqExpiry;
            }
            await baleClient.SendContactRequestAsync(chatId, ctx.RequestAborted);
            return Results.Ok(new { ok = true, command = "start" });
        }

        if (message.TryGetProperty("contact", out var contact) &&
            contact.TryGetProperty("phone_number", out var pnEl))
        {
            var contactUserId = contact.TryGetProperty("user_id", out var cuEl) ? cuEl.ToString() : "";
            if (contactUserId != senderId)
            {
                await baleClient.SendMessageAsync(chatId, "مالکیت این شماره از بله قابل تأیید نیست؛ اتصال انجام نشد. از ارسال کد پیامکی استفاده کنید.", ct: ctx.RequestAborted);
                return Results.Ok(new { ok = true, status = "contact_owner_mismatch" });
            }

            var phone = BaleSecurityRules.NormalizeIranianPhone(pnEl.GetString());
            if (phone is null)
            {
                await baleClient.SendMessageAsync(chatId, "شمارهٔ همراه ایران معتبر نیست. دوباره /start را بزنید.", ct: ctx.RequestAborted);
                return Results.Ok(new { ok = true, status = "invalid_phone" });
            }

            bool shareActive;
            if (db is not null)
            {
                var shareReq = await db.BalePhoneShareRequests.FirstOrDefaultAsync(r => r.ChatId == chatId);
                shareActive = shareReq is not null && shareReq.ExpiresAtUtc >= now;
                if (shareActive && shareReq is not null)
                {
                    db.BalePhoneShareRequests.Remove(shareReq);
                    var existingLink = await db.BaleChatLinks.FirstOrDefaultAsync(b => b.Phone == phone);
                    if (existingLink is null)
                        db.BaleChatLinks.Add(new BaleChatLinkEntity { Phone = phone, ChatId = chatId, LinkedAtUtc = now });
                    else
                    {
                        existingLink.ChatId = chatId;
                        existingLink.LinkedAtUtc = now;
                    }
                    await db.SaveChangesAsync();
                }
            }
            else
            {
                shareActive = memBalePhoneShareRequests.TryRemove(chatId, out var exp) && exp >= now;
                if (shareActive) memBaleLinks[phone] = chatId;
            }

            if (!shareActive)
            {
                await baleClient.SendMessageAsync(chatId, "درخواست اتصال منقضی شده است. دوباره /start را بزنید.", ct: ctx.RequestAborted);
                return Results.Ok(new { ok = true, status = "share_request_expired" });
            }

            await baleClient.SendMessageAsync(chatId, "اتصال انجام شد. از این پس کد ورود به این ربات و از طریق پیامک ارسال می‌شود. برای لغو اتصال /stop را بفرستید.", ct: ctx.RequestAborted);
            await WriteAuditAsync(ctx, "bale.chat.linked", "linked", phone: phone, details: new { chatIdMasked = BaleSecurityRules.MaskChatId(chatId) });
            return Results.Ok(new { ok = true, status = "linked" });
        }
    }

    return Results.Ok(new { ok = true, ignored = true });
}

api.MapPost("/bale/webhook", (JsonElement update, IBaleProvider baleClient, HttpContext ctx) =>
    HandleBaleWebhookAsync(update, ctx.Request.Headers["X-Bale-Bot-Api-Secret-Token"].FirstOrDefault(), baleClient, ctx));

api.MapPost("/bale/webhook/{secret}", (string secret, JsonElement update, IBaleProvider baleClient, HttpContext ctx) =>
    HandleBaleWebhookAsync(update, secret, baleClient, ctx));

api.MapGet("/session", async (HttpContext ctx) =>
{
    ctx.Response.Headers.CacheControl = "no-store";
    var token = ctx.Request.Cookies[EshraghCookiePolicy.SessionCookieName];
    if (string.IsNullOrWhiteSpace(token))
        return Results.Ok(ApiOkResponse<object>.Success(new { authenticated = false }, ctx.TraceIdentifier));

    var db = ctx.RequestServices.GetService<IdentityDbContext>();
    if (db is not null)
    {
        var hash = HashToken(token);
        var session = await db.AuthSessions.AsNoTracking().FirstOrDefaultAsync(s => s.TokenHash == hash);
        if (session is null || session.RevokedAtUtc is not null || session.ExpiresAtUtc < DateTimeOffset.UtcNow)
            return Results.Ok(ApiOkResponse<object>.Success(new { authenticated = false }, ctx.TraceIdentifier));

        var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Phone == session.Phone);
        var baleLinked = await db.BaleChatLinks.AsNoTracking().AnyAsync(b => b.Phone == session.Phone);
        var hasPassword = !string.IsNullOrWhiteSpace(user?.PasswordHash);
        return Results.Ok(ApiOkResponse<object>.Success(new
        {
            authenticated = true,
            userId = user?.UserId ?? $"usr-{session.Phone}",
            phone = session.Phone,
            fullName = user?.FullName ?? string.Empty,
            accessRole = EshraghRoles.Normalize(user?.AccessRole),
            profileCompleted = user?.ProfileCompleted ?? false,
            hasPassword,
            needsSecuritySetup = !hasPassword,
            shahkarVerified = user?.ShahkarVerified ?? false,
            baleLinked,
            expiresAtUtc = session.ExpiresAtUtc,
        }, ctx.TraceIdentifier));
    }

    if (!sessions.TryGetValue(token, out var memSession) || memSession.ExpiresAtUtc < DateTimeOffset.UtcNow)
        return Results.Ok(ApiOkResponse<object>.Success(new { authenticated = false }, ctx.TraceIdentifier));

    var memUser = users.Values.FirstOrDefault(u => u.Phone == memSession.Phone);
    return Results.Ok(ApiOkResponse<object>.Success(new
    {
        authenticated = true,
        userId = memUser?.Id ?? $"usr-{memSession.Phone}",
        phone = memSession.Phone,
        fullName = memUser?.FullName ?? memSession.FullName,
        accessRole = memUser?.AccessRole ?? EshraghRoles.User,
        profileCompleted = !string.IsNullOrWhiteSpace(memUser?.FullName),
        hasPassword = false,
        needsSecuritySetup = false,
        shahkarVerified = memUser?.IdentityVerified ?? false,
        baleLinked = memUser?.BaleLinked ?? false,
        expiresAtUtc = memSession.ExpiresAtUtc,
    }, ctx.TraceIdentifier));
});

api.MapPost("/logout", async (HttpContext ctx) =>
{
    var token = ctx.Request.Cookies[EshraghCookiePolicy.SessionCookieName];
    if (!string.IsNullOrWhiteSpace(token))
    {
        var db = ctx.RequestServices.GetService<IdentityDbContext>();
        if (db is not null)
        {
            var hash = HashToken(token);
            var existing = await db.AuthSessions.FirstOrDefaultAsync(s => s.TokenHash == hash);
            if (existing is not null)
            {
                existing.RevokedAtUtc = DateTimeOffset.UtcNow;
                await db.SaveChangesAsync();
            }
        }
        else
        {
            sessions.TryRemove(token, out _);
        }
    }
    ctx.Response.Cookies.Delete(EshraghCookiePolicy.SessionCookieName, EshraghCookiePolicy.BuildDeleteCookieOptions(app.Environment.IsProduction()));
    return Results.Ok(ApiOkResponse<object>.Success(new { loggedOut = true }, ctx.TraceIdentifier));
});

api.MapGet("/users", async (string? q, string? filter, HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<IdentityDbContext>();
    IEnumerable<ManagedUserDto> items;
    if (db is not null)
    {
        var linkedPhones = (await db.BaleChatLinks.AsNoTracking().Select(b => b.Phone).ToListAsync()).ToHashSet(StringComparer.Ordinal);
        var dbUsers = await db.Users.AsNoTracking().OrderByDescending(u => u.UpdatedAtUtc).ToListAsync();
        items = dbUsers.Select(u => new ManagedUserDto(
            u.UserId, u.Phone ?? "", u.FullName, u.Username, u.Province, u.RoleLabel, u.AccessRole, u.ShahkarVerified,
            u.Phone is not null && linkedPhones.Contains(u.Phone)));
    }
    else
    {
        items = users.Values;
    }

    if (string.Equals(filter, "verified", StringComparison.OrdinalIgnoreCase))
        items = items.Where(u => u.IdentityVerified);
    else if (string.Equals(filter, "pending", StringComparison.OrdinalIgnoreCase))
        items = items.Where(u => !u.IdentityVerified);
    else if (string.Equals(filter, "bale_linked", StringComparison.OrdinalIgnoreCase))
        items = items.Where(u => u.BaleLinked);

    if (!string.IsNullOrWhiteSpace(q))
        items = items.Where(u => $"{u.FullName} {u.Phone} {u.Username} {u.Province} {u.RoleLabel}".Contains(q, StringComparison.OrdinalIgnoreCase));

    return Results.Ok(ApiOkResponse<object>.Success(new { items = items.ToList() }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapPatch("/users/{userId}", async (string userId, UpdateManagedUserRequest req, HttpContext ctx) =>
{
    var db = ctx.RequestServices.GetService<IdentityDbContext>();
    if (db is not null)
    {
        var entity = await db.Users.FirstOrDefaultAsync(u => u.UserId == userId);
        if (entity is null)
            return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "کاربر مورد نظر یافت نشد.", 404, ctx.TraceIdentifier));

        if (!string.IsNullOrWhiteSpace(req.AccessRole)) entity.AccessRole = req.AccessRole;
        if (req.IdentityVerified.HasValue) entity.ShahkarVerified = req.IdentityVerified.Value;
        entity.UpdatedAtUtc = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync();

        var baleLinked = entity.Phone is not null && await db.BaleChatLinks.AnyAsync(b => b.Phone == entity.Phone);
        return Results.Ok(ApiOkResponse<ManagedUserDto>.Success(new ManagedUserDto(
            entity.UserId, entity.Phone ?? "", entity.FullName, entity.Username, entity.Province, entity.RoleLabel,
            entity.AccessRole, entity.ShahkarVerified, baleLinked), ctx.TraceIdentifier));
    }

    if (!users.TryGetValue(userId, out var existing))
        return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "کاربر مورد نظر یافت نشد.", 404, ctx.TraceIdentifier));

    var updated = existing with
    {
        AccessRole = string.IsNullOrWhiteSpace(req.AccessRole) ? existing.AccessRole : req.AccessRole,
        IdentityVerified = req.IdentityVerified ?? existing.IdentityVerified,
    };
    users[userId] = updated;
    return Results.Ok(ApiOkResponse<ManagedUserDto>.Success(updated, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapPost("/bale/intents", async (CreateBaleIntentRequest req, HttpContext ctx) =>
{
    if (!EshraghUserContext.EnsureMatchesSessionUser(ctx.User, null, req.Phone))
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه ایجاد درخواست برای کاربر دیگر را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);

    var targetPath = string.IsNullOrWhiteSpace(req.TargetPath) ? "/notifications" : req.TargetPath.Trim();
    if (!SafeRedirectValidator.IsSafeRelativePath(targetPath))
        return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "مسیر بازگشت معتبر نیست.", 400, ctx.TraceIdentifier));

    var effectivePhone = ctx.User.IsAdminOrDeveloper() && !string.IsNullOrWhiteSpace(req.Phone)
        ? BaleSecurityRules.NormalizeIranianPhone(req.Phone) ?? req.Phone.Trim()
        : ctx.User.GetPhone();

    var db = ctx.RequestServices.GetService<IdentityDbContext>();
    var intentId = GenerateUrlSafeToken(12);
    var now = DateTimeOffset.UtcNow;

    if (db is not null)
    {
        var link = await db.BaleChatLinks.AsNoTracking().FirstOrDefaultAsync(b => b.Phone == effectivePhone);
        if (link is null)
            return Results.BadRequest(ApiErrorResponse.Create("BALE_NOT_LINKED", "این کاربر در ربات بله احراز و متصل نشده است.", 400, ctx.TraceIdentifier));

        // Cancel prior active intents for same phone so stale buttons cannot be replayed.
        var prior = await db.BaleCallbackIntents
            .Where(i => i.Phone == effectivePhone && i.RevokedAtUtc == null && i.ExpiresAtUtc > now)
            .ToListAsync();
        foreach (var p in prior) p.RevokedAtUtc = now;

        db.BaleCallbackIntents.Add(new BaleCallbackIntentEntity
        {
            IntentId = intentId,
            Phone = effectivePhone,
            ChatId = link.ChatId,
            TargetPath = targetPath,
            ExpiresAtUtc = now.AddDays(7),
            CreatedAtUtc = now,
        });
        await db.SaveChangesAsync();
    }
    else
    {
        if (!memBaleLinks.TryGetValue(effectivePhone, out var linkedChatId))
            return Results.BadRequest(ApiErrorResponse.Create("BALE_NOT_LINKED", "این کاربر در ربات بله احراز و متصل نشده است.", 400, ctx.TraceIdentifier));

        foreach (var k in memBaleIntents.Where(kv => kv.Value.Phone == effectivePhone).Select(kv => kv.Key).ToList())
            memBaleIntents.TryRemove(k, out _);

        memBaleIntents[intentId] = new BaleCallbackIntent(intentId, effectivePhone, linkedChatId, targetPath, now.AddDays(7));
    }

    await WriteAuditAsync(ctx, "bale.login.requested", "intent_created", ctx.User.GetUserId(), effectivePhone);
    return Results.Ok(ApiOkResponse<object>.Success(new
    {
        callbackData = BaleSecurityRules.BuildCallbackData(intentId),
        intentId,
        targetPath,
    }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.Authenticated);

api.MapPost("/bale/intents/{intentId}/mint", async (string intentId, MintBaleLinkRequest req, HttpContext ctx) =>
{
    var hasInternalKey = OutboxRelayExtensions.ValidateInternalEventKey(ctx, outboxOptions);
    var hasWebhookSecret = IsValidBaleWebhookSecret(ctx.Request.Headers["X-Bale-Bot-Api-Secret-Token"].FirstOrDefault());
    if (!hasInternalKey && !hasWebhookSecret)
        return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "صدور لینک فقط از طریق سرور یا وب‌هوک معتبر مجاز است.", 403, ctx.TraceIdentifier), statusCode: 403);

    var rawCode = GenerateUrlSafeToken(8);
    var codeHash = HashToken(rawCode);
    var now = DateTimeOffset.UtcNow;
    var db = ctx.RequestServices.GetService<IdentityDbContext>();

    if (db is not null)
    {
        var intent = await db.BaleCallbackIntents.AsNoTracking().FirstOrDefaultAsync(i => i.IntentId == intentId);
        if (intent is null || intent.RevokedAtUtc is not null)
            return Results.BadRequest(ApiErrorResponse.Create("INTENT_EXPIRED", "درخواست نامعتبر یا منقضی شده است.", 400, ctx.TraceIdentifier));

        var activeLink = await db.BaleChatLinks.AsNoTracking().FirstOrDefaultAsync(b => b.Phone == intent.Phone);
        if (activeLink is null || !BaleSecurityRules.CanMintForSender(intent.ChatId, activeLink.ChatId, req.SenderChatId, intent.ExpiresAtUtc, now))
            return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "این دکمه فقط برای صاحب حساب معتبر است.", 403, ctx.TraceIdentifier), statusCode: 403);

        var safeTargetPath = SafeRedirectValidator.ValidateOrDefault(intent.TargetPath, "/notifications");
        db.BaleMagicLinks.Add(new BaleMagicLinkEntity
        {
            Code = codeHash,
            CodeHash = codeHash,
            Phone = intent.Phone,
            ChatId = intent.ChatId,
            TargetPath = safeTargetPath,
            MaxUses = 1,
            ExpiresAtUtc = now.AddSeconds(60),
            CreatedAtUtc = now,
        });
        await db.SaveChangesAsync();
    }
    else
    {
        if (!memBaleIntents.TryGetValue(intentId, out var memIntent))
            return Results.BadRequest(ApiErrorResponse.Create("INTENT_EXPIRED", "درخواست نامعتبر یا منقضی شده است.", 400, ctx.TraceIdentifier));

        if (!memBaleLinks.TryGetValue(memIntent.Phone, out var activeChatId) ||
            !BaleSecurityRules.CanMintForSender(memIntent.ChatId, activeChatId, req.SenderChatId, memIntent.ExpiresAtUtc, now))
            return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "این دکمه فقط برای صاحب حساب معتبر است.", 403, ctx.TraceIdentifier), statusCode: 403);

        var safeTargetPath = SafeRedirectValidator.ValidateOrDefault(memIntent.TargetPath, "/notifications");
        memMagicLinks[codeHash] = new OneTimeMagicLink(codeHash, memIntent.Phone, memIntent.ChatId, safeTargetPath, now.AddSeconds(60));
    }

    return Results.Ok(ApiOkResponse<object>.Success(new
    {
        shortUrl = $"https://masalname.ir/l/{rawCode}",
        expiresInSeconds = 60,
        singleUse = true,
    }, ctx.TraceIdentifier));
});

async Task<(bool Ok, string? Phone, string TargetPath)> ConsumeMagicLinkInternalAsync(string rawCode, HttpContext ctx)
{
    var codeHash = HashToken((rawCode ?? string.Empty).Trim());
    var now = DateTimeOffset.UtcNow;
    var token = GenerateUrlSafeToken(32);
    var expiresAt = now.Add(EshraghCookiePolicy.SessionLifetime);

    var db = ctx.RequestServices.GetService<IdentityDbContext>();
    if (db is not null)
    {
        var link = await db.BaleMagicLinks.FirstOrDefaultAsync(l => l.CodeHash == codeHash || l.Code == codeHash);
        if (link is null || link.RevokedAtUtc is not null || !BaleSecurityRules.IsMagicLinkValid(link.ExpiresAtUtc, link.UsedCount >= link.MaxUses || link.ConsumedAtUtc is not null, now))
            return (false, null, "/auth?bale_link=expired");

        link.UsedCount += 1;
        link.ConsumedAtUtc = now;
        var safePath = SafeRedirectValidator.ValidateOrDefault(link.TargetPath, "/notifications");
        db.AuthSessions.Add(new AuthSessionEntity
        {
            TokenHash = HashToken(token),
            SessionId = Guid.NewGuid().ToString("N")[..12],
            Phone = link.Phone,
            LastSeenAtUtc = now,
            CreatedAtUtc = now,
            ExpiresAtUtc = expiresAt,
        });
        await db.SaveChangesAsync();
        ctx.Response.Cookies.Append(EshraghCookiePolicy.SessionCookieName, token, BuildSessionCookieOptions(expiresAt));
        await WriteAuditAsync(ctx, "bale.magic_link.consumed", "consumed", phone: link.Phone, details: new { targetPath = safePath });
        return (true, link.Phone, safePath);
    }

    if (!memMagicLinks.TryRemove(codeHash, out var memLink) || !BaleSecurityRules.IsMagicLinkValid(memLink.ExpiresAtUtc, false, now))
        return (false, null, "/auth?bale_link=expired");

    var memSafePath = SafeRedirectValidator.ValidateOrDefault(memLink.TargetPath, "/notifications");
    var matchedUser = users.Values.FirstOrDefault(u => u.Phone == memLink.Phone);
    sessions[token] = new AuthSessionRecord(token, memLink.Phone, matchedUser?.FullName ?? string.Empty, expiresAt);
    ctx.Response.Cookies.Append(EshraghCookiePolicy.SessionCookieName, token, BuildSessionCookieOptions(expiresAt));
    return (true, memLink.Phone, memSafePath);
}

api.MapPost("/bale/links/{code}/consume", async (string code, HttpContext ctx) =>
{
    ctx.Response.Headers.CacheControl = "no-store";
    var (ok, phone, targetPath) = await ConsumeMagicLinkInternalAsync(code, ctx);
    if (!ok)
        return Results.Json(ApiErrorResponse.Create("LINK_EXPIRED", "این لینک یک‌بارمصرف قبلاً استفاده شده یا منقضی شده است.", 401, ctx.TraceIdentifier), statusCode: 401);

    return Results.Ok(ApiOkResponse<object>.Success(new { authenticated = true, phone, targetPath }, ctx.TraceIdentifier));
});

api.MapGet("/bale/links/{code}", async (string code, HttpContext ctx) =>
{
    ctx.Response.Headers.CacheControl = "no-store, no-cache, must-revalidate, private";
    ctx.Response.Headers["Referrer-Policy"] = "no-referrer";
    ctx.Response.Headers["X-Robots-Tag"] = "noindex, nofollow";

    var ua = ctx.Request.Headers.UserAgent.FirstOrDefault();
    if (HttpMethods.IsHead(ctx.Request.Method) || BaleSecurityRules.IsLinkPreviewCrawler(ua))
    {
        return Results.Content(
            "<!doctype html><html lang=\"fa\" dir=\"rtl\"><head><meta charset=\"utf-8\"><title>سامانه اشراق</title></head><body>مشاهده پیام در سامانه اشراق</body></html>",
            "text/html; charset=utf-8");
    }

    var (ok, _, targetPath) = await ConsumeMagicLinkInternalAsync(code, ctx);
    if (!ok)
        return Results.Redirect("/auth?bale_link=expired");

    return Results.Redirect(SafeRedirectValidator.AppendAutoLoginFlag(targetPath));
});

app.Run();

public partial class Program;

record ManagedUserDto(string Id, string Phone, string FullName, string Username, string Province, string RoleLabel, string AccessRole, bool IdentityVerified, bool BaleLinked);
record UpdateManagedUserRequest(string? AccessRole, bool? IdentityVerified);
record SendOtpRequest(string Phone, string? Channel);
record VerifyOtpRequest(string Phone, string Code, string? ReturnTo = null);
record BaleApprovalStatusRequest(string Token);
record CreateBaleIntentRequest(string Phone, string? TargetPath);
record MintBaleLinkRequest(string SenderChatId);
record SmsDeliveryRecord(string Id, string UserId, string Phone, string TemplateCode, string Provider, string? ProviderMessageId, string Status, string? FailureCode, int AttemptCount, DateTimeOffset? SentAtUtc, DateTimeOffset CreatedAtUtc);
record BaleLoginApprovalRecord(string TokenHash, string Phone, string ChatId, string Status, string TraceId, DateTimeOffset ExpiresAtUtc, DateTimeOffset? ApprovedAtUtc, DateTimeOffset? ConsumedAtUtc);
record AuthAuditRecord(string Id, string EventType, string? UserId, string? Phone, string ActorIpHash, string CorrelationId, string Outcome, string DetailsJson, DateTimeOffset CreatedAtUtc);
record AuthSessionRecord(string Token, string Phone, string FullName, DateTimeOffset ExpiresAtUtc);
record BaleCallbackIntent(string IntentId, string Phone, string ChatId, string TargetPath, DateTimeOffset ExpiresAtUtc);
record ValidateSessionRequest(string? Token);
record OneTimeMagicLink(string CodeHash, string Phone, string ChatId, string TargetPath, DateTimeOffset ExpiresAtUtc);

sealed class InProcessIdentitySessionValidator(
    IServiceProvider services,
    ConcurrentDictionary<string, AuthSessionRecord> memSessions,
    ConcurrentDictionary<string, ManagedUserDto> memUsers) : ISessionValidator
{
    public async Task<ValidatedSessionUser?> ValidateTokenAsync(string token, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(token))
            return null;

        using var scope = services.CreateScope();
        var db = scope.ServiceProvider.GetService<IdentityDbContext>();
        if (db is not null)
        {
            var hash = BaleSecurityRules.HashSecret(token);
            var session = await db.AuthSessions.AsNoTracking().FirstOrDefaultAsync(s => s.TokenHash == hash, ct);
            if (session is null || session.RevokedAtUtc is not null || session.ExpiresAtUtc < DateTimeOffset.UtcNow)
                return null;

            var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Phone == session.Phone, ct);
            var userId = user?.UserId ?? $"usr-{session.Phone}";
            var fullName = string.IsNullOrWhiteSpace(user?.FullName) ? "کاربر اشراق" : user.FullName;
            var role = EshraghRoles.Normalize(user?.AccessRole);
            return new ValidatedSessionUser(userId, session.Phone, fullName, role);
        }

        if (!memSessions.TryGetValue(token, out var memSession) || memSession.ExpiresAtUtc < DateTimeOffset.UtcNow)
            return null;

        var matched = memUsers.Values.FirstOrDefault(u => u.Phone == memSession.Phone);
        return new ValidatedSessionUser(
            matched?.Id ?? $"usr-{memSession.Phone}",
            memSession.Phone,
            matched?.FullName ?? memSession.FullName,
            EshraghRoles.Normalize(matched?.AccessRole));
    }
}
