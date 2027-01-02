using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Eshragh.BuildingBlocks.Contracts.Common;
using Eshragh.BuildingBlocks.Contracts.Events;
using Eshragh.BuildingBlocks.Contracts.Identity;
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

var otpChallenges = new ConcurrentDictionary<string, OtpChallenge>();
var baleLinks = new ConcurrentDictionary<string, string>();
var baleIntents = new ConcurrentDictionary<string, BaleCallbackIntent>();
var magicLinks = new ConcurrentDictionary<string, OneTimeMagicLink>();
baleLinks["09112713098"] = "100000001";

static string HashToken(string token) =>
    Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token))).ToLowerInvariant();

CookieOptions BuildSessionCookieOptions(DateTimeOffset expiresAtUtc) => new()
{
    HttpOnly = true,
    SameSite = SameSiteMode.Lax,
    Secure = !app.Environment.IsDevelopment(),
    Path = "/",
    Expires = expiresAtUtc,
};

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
}, "integrations-status"))).RequireAuthorization(EshraghPolicies.AdminOnly);

api.MapPost("/otp/send", async (SendOtpRequest req, TsmsSmsClient smsClient, BaleBotClient baleClient, HttpContext ctx) =>
{
    var phone = (req.Phone ?? "").Trim();
    if (phone.Length != 11 || !phone.StartsWith("09"))
        return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "شماره همراه معتبر نیست.", 400, ctx.TraceIdentifier));

    var channel = (req.Channel ?? "both").Trim().ToLowerInvariant();
    var code = RandomNumberGenerator.GetInt32(1000, 10000).ToString();
    otpChallenges[phone] = new OtpChallenge(code, DateTimeOffset.UtcNow.AddMinutes(2));

    string? chatId = null;
    var db = ctx.RequestServices.GetService<IdentityDbContext>();
    if (db is not null)
    {
        var link = await db.BaleChatLinks.AsNoTracking().FirstOrDefaultAsync(b => b.Phone == phone);
        chatId = link?.ChatId;
    }
    else if (baleLinks.TryGetValue(phone, out var memChatId))
    {
        chatId = memChatId;
    }

    var smsStatus = "skipped";
    var baleStatus = string.IsNullOrWhiteSpace(chatId) ? "not_linked" : "skipped";

    if (channel is "sms" or "both")
    {
        var smsRes = await smsClient.SendOtpAsync(phone, code, ctx.RequestAborted);
        smsStatus = smsRes.Status;
    }

    if (channel is "bale" or "both" && !string.IsNullOrWhiteSpace(chatId))
    {
        var msg = integrationOptions.OtpMessageTemplate.Replace("{otp}", code, StringComparison.OrdinalIgnoreCase);
        var baleRes = await baleClient.SendMessageAsync(chatId, msg, ct: ctx.RequestAborted);
        baleStatus = baleRes.Status;
    }

    var overallDelivery = (smsStatus == "sent" || baleStatus == "sent") ? "sent" : "simulated";
    return Results.Ok(ApiOkResponse<object>.Success(new
    {
        delivery = overallDelivery,
        channel,
        channels = new { sms = smsStatus, bale = baleStatus },
        expiresInSeconds = 120,
        otpLength = 4,
    }, ctx.TraceIdentifier));
});

api.MapPost("/bale/webhook", async (JsonElement update, BaleBotClient baleClient, HttpContext ctx) =>
{
    if (!string.IsNullOrEmpty(integrationOptions.BaleWebhookSecret))
    {
        var provided = ctx.Request.Headers["X-Bale-Bot-Api-Secret-Token"].FirstOrDefault() ?? "";
        var expectedBytes = Encoding.UTF8.GetBytes(integrationOptions.BaleWebhookSecret);
        var providedBytes = Encoding.UTF8.GetBytes(provided);
        if (expectedBytes.Length != providedBytes.Length ||
            !CryptographicOperations.FixedTimeEquals(expectedBytes, providedBytes))
        {
            return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "توکن وب‌هوک بله نامعتبر است.", 403, ctx.TraceIdentifier), statusCode: 403);
        }
    }

    if (!update.TryGetProperty("callback_query", out var cq))
        return Results.Ok(new { ok = true, ignored = true });

    var callbackQueryId = cq.TryGetProperty("id", out var idEl) ? idEl.GetString() ?? "" : "";
    var data = cq.TryGetProperty("data", out var dataEl) ? dataEl.GetString() ?? "" : "";
    var senderChatId = cq.TryGetProperty("from", out var fromEl) && fromEl.TryGetProperty("id", out var uidEl)
        ? uidEl.ToString()
        : "";

    if (!data.StartsWith("eshragh_open_", StringComparison.Ordinal))
        return Results.Ok(new { ok = true, ignored = true });

    var intentId = data["eshragh_open_".Length..];
    var code = Convert.ToBase64String(RandomNumberGenerator.GetBytes(8)).Replace('+', '-').Replace('/', '_').TrimEnd('=');
    string? targetPhone = null;
    string? targetPath = null;

    var db = ctx.RequestServices.GetService<IdentityDbContext>();
    if (db is not null)
    {
        var intent = await db.BaleCallbackIntents.AsNoTracking().FirstOrDefaultAsync(i => i.IntentId == intentId);
        if (intent is null)
        {
            await baleClient.AnswerCallbackQueryAsync(callbackQueryId, "درخواست نامعتبر یا منقضی شده است.", ctx.RequestAborted);
            return Results.Ok(new { ok = true, status = "intent_expired" });
        }

        var activeLink = await db.BaleChatLinks.AsNoTracking().FirstOrDefaultAsync(b => b.Phone == intent.Phone);
        if (activeLink is null || !BaleSecurityRules.CanMintForSender(intent.ChatId, activeLink.ChatId, senderChatId, intent.ExpiresAtUtc, DateTimeOffset.UtcNow))
        {
            await baleClient.AnswerCallbackQueryAsync(callbackQueryId, "این دکمه فقط برای صاحب حساب معتبر است.", ctx.RequestAborted);
            return Results.Ok(new { ok = true, status = "forbidden" });
        }

        targetPhone = intent.Phone;
        targetPath = intent.TargetPath;
        db.BaleMagicLinks.Add(new BaleMagicLinkEntity
        {
            Code = code,
            Phone = targetPhone,
            ChatId = intent.ChatId,
            TargetPath = targetPath,
            MaxUses = 1,
            ExpiresAtUtc = DateTimeOffset.UtcNow.AddSeconds(60),
        });
        await db.SaveChangesAsync();
    }
    else
    {
        if (!baleIntents.TryGetValue(intentId, out var memIntent) ||
            !baleLinks.TryGetValue(memIntent.Phone, out var activeChatId) ||
            !BaleSecurityRules.CanMintForSender(memIntent.ChatId, activeChatId, senderChatId, memIntent.ExpiresAtUtc, DateTimeOffset.UtcNow))
        {
            await baleClient.AnswerCallbackQueryAsync(callbackQueryId, "این دکمه معتبر نیست یا منقضی شده است.", ctx.RequestAborted);
            return Results.Ok(new { ok = true, status = "rejected" });
        }
        targetPhone = memIntent.Phone;
        targetPath = memIntent.TargetPath;
        magicLinks[code] = new OneTimeMagicLink(code, targetPhone, memIntent.ChatId, targetPath, DateTimeOffset.UtcNow.AddSeconds(60));
    }

    var shortUrl = $"https://masalname.ir/l/{code}";
    await baleClient.AnswerCallbackQueryAsync(callbackQueryId, "لینک امن یک‌بارمصرف صادر شد.", ctx.RequestAborted);
    await baleClient.SendMessageAsync(
        senderChatId,
        "لینک امن و یک‌بارمصرف شما (معتبر تا ۶۰ ثانیه) آماده است:",
        inlineButtonText: "ورود امن به اشراق",
        inlineUrl: shortUrl,
        ct: ctx.RequestAborted);

    return Results.Ok(new { ok = true, status = "minted", targetPath });
});

api.MapPost("/otp/verify", async (VerifyOtpRequest req, HttpContext ctx) =>
{
    var phone = (req.Phone ?? "").Trim();
    var code = (req.Code ?? "").Trim();
    if (!BaleSecurityRules.IsValidOtp(code, 4))
        return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "کد تأیید باید دقیقاً ۴ رقم باشد.", 400, ctx.TraceIdentifier));

    if (!otpChallenges.TryRemove(phone, out var challenge) || challenge.ExpiresAtUtc < DateTimeOffset.UtcNow || challenge.Code != code)
        return Results.BadRequest(ApiErrorResponse.Create("INVALID_OTP", "کد تأیید اشتباه یا منقضی است.", 400, ctx.TraceIdentifier));

    var token = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).Replace('+', '-').Replace('/', '_').TrimEnd('=');
    var expiresAt = DateTimeOffset.UtcNow.AddDays(7);
    var fullName = "کاربر اشراق";

    var db = ctx.RequestServices.GetService<IdentityDbContext>();
    if (db is not null)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Phone == phone);
        if (user is null)
        {
            var newId = $"usr-{phone}";
            user = new UserEntity
            {
                UserId = newId,
                Phone = phone,
                FullName = fullName,
                LastLoginAtUtc = DateTimeOffset.UtcNow,
                CreatedAtUtc = DateTimeOffset.UtcNow,
                UpdatedAtUtc = DateTimeOffset.UtcNow,
            };
            db.Users.Add(user);
            var evt = new UserRegisteredEvent($"evt-{Guid.NewGuid():N}"[..16], ctx.TraceIdentifier, newId, phone, "", DateTimeOffset.UtcNow);
            db.OutboxMessages.Add(new OutboxMessageEntity
            {
                Id = evt.EventId,
                EventType = evt.EventType,
                CorrelationId = evt.CorrelationId,
                IdempotencyKey = evt.IdempotencyKey,
                PayloadJson = JsonSerializer.Serialize(evt),
                OccurredAtUtc = evt.OccurredAtUtc,
            });
        }
        else
        {
            user.LastLoginAtUtc = DateTimeOffset.UtcNow;
            user.UpdatedAtUtc = DateTimeOffset.UtcNow;
            fullName = string.IsNullOrWhiteSpace(user.FullName) ? fullName : user.FullName;
        }
        db.AuthSessions.Add(new AuthSessionEntity { TokenHash = HashToken(token), Phone = phone, ExpiresAtUtc = expiresAt });
        await db.SaveChangesAsync();
    }
    else
    {
        var matchedUser = users.Values.FirstOrDefault(u => u.Phone == phone);
        fullName = matchedUser?.FullName ?? fullName;
        sessions[token] = new AuthSessionRecord(token, phone, fullName, expiresAt);
    }

    ctx.Response.Cookies.Append("eshragh_app_session", token, BuildSessionCookieOptions(expiresAt));
    return Results.Ok(ApiOkResponse<object>.Success(new { authenticated = true, phone, fullName }, ctx.TraceIdentifier));
});

api.MapGet("/session", async (HttpContext ctx) =>
{
    var token = ctx.Request.Cookies["eshragh_app_session"];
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
        return Results.Ok(ApiOkResponse<object>.Success(new
        {
            authenticated = true,
            phone = session.Phone,
            fullName = user?.FullName ?? "کاربر اشراق",
        }, ctx.TraceIdentifier));
    }

    if (!sessions.TryGetValue(token, out var memSession) || memSession.ExpiresAtUtc < DateTimeOffset.UtcNow)
        return Results.Ok(ApiOkResponse<object>.Success(new { authenticated = false }, ctx.TraceIdentifier));

    return Results.Ok(ApiOkResponse<object>.Success(new { authenticated = true, phone = memSession.Phone, fullName = memSession.FullName }, ctx.TraceIdentifier));
});

api.MapPost("/logout", async (HttpContext ctx) =>
{
    var token = ctx.Request.Cookies["eshragh_app_session"];
    if (!string.IsNullOrWhiteSpace(token))
    {
        var db = ctx.RequestServices.GetService<IdentityDbContext>();
        if (db is not null)
        {
            var hash = HashToken(token);
            var existing = await db.AuthSessions.FirstOrDefaultAsync(s => s.TokenHash == hash);
            if (existing is not null)
            {
                db.AuthSessions.Remove(existing);
                await db.SaveChangesAsync();
            }
        }
        else
        {
            sessions.TryRemove(token, out _);
        }
    }
    ctx.Response.Cookies.Delete("eshragh_app_session", new CookieOptions { Path = "/" });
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
    var effectivePhone = ctx.User.IsAdminOrDeveloper() && !string.IsNullOrWhiteSpace(req.Phone)
        ? req.Phone.Trim()
        : ctx.User.GetPhone();

    var db = ctx.RequestServices.GetService<IdentityDbContext>();
    var intentId = Convert.ToBase64String(RandomNumberGenerator.GetBytes(12)).Replace('+', '-').Replace('/', '_').TrimEnd('=');

    if (db is not null)
    {
        var link = await db.BaleChatLinks.AsNoTracking().FirstOrDefaultAsync(b => b.Phone == effectivePhone);
        if (link is null)
            return Results.BadRequest(ApiErrorResponse.Create("BALE_NOT_LINKED", "این کاربر در ربات بله احراز و متصل نشده است.", 400, ctx.TraceIdentifier));

        db.BaleCallbackIntents.Add(new BaleCallbackIntentEntity
        {
            IntentId = intentId,
            Phone = effectivePhone,
            ChatId = link.ChatId,
            TargetPath = req.TargetPath ?? "/notifications",
            ExpiresAtUtc = DateTimeOffset.UtcNow.AddDays(7),
        });
        await db.SaveChangesAsync();
    }
    else
    {
        if (!baleLinks.TryGetValue(effectivePhone, out var linkedChatId))
            return Results.BadRequest(ApiErrorResponse.Create("BALE_NOT_LINKED", "این کاربر در ربات بله احراز و متصل نشده است.", 400, ctx.TraceIdentifier));

        baleIntents[intentId] = new BaleCallbackIntent(intentId, effectivePhone, linkedChatId, req.TargetPath ?? "/notifications", DateTimeOffset.UtcNow.AddDays(7));
    }

    return Results.Ok(ApiOkResponse<object>.Success(new
    {
        callbackData = BaleSecurityRules.BuildCallbackData(intentId),
        intentId,
    }, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.Authenticated);

api.MapPost("/bale/intents/{intentId}/mint", async (string intentId, MintBaleLinkRequest req, HttpContext ctx) =>
{
    var code = Convert.ToBase64String(RandomNumberGenerator.GetBytes(8)).Replace('+', '-').Replace('/', '_').TrimEnd('=');
    var db = ctx.RequestServices.GetService<IdentityDbContext>();
    if (db is not null)
    {
        var intent = await db.BaleCallbackIntents.AsNoTracking().FirstOrDefaultAsync(i => i.IntentId == intentId);
        if (intent is null)
            return Results.BadRequest(ApiErrorResponse.Create("INTENT_EXPIRED", "درخواست نامعتبر یا منقضی شده است.", 400, ctx.TraceIdentifier));

        var activeLink = await db.BaleChatLinks.AsNoTracking().FirstOrDefaultAsync(b => b.Phone == intent.Phone);
        if (activeLink is null || !BaleSecurityRules.CanMintForSender(intent.ChatId, activeLink.ChatId, req.SenderChatId, intent.ExpiresAtUtc, DateTimeOffset.UtcNow))
            return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "این دکمه فقط برای صاحب حساب معتبر است.", 403, ctx.TraceIdentifier), statusCode: 403);

        db.BaleMagicLinks.Add(new BaleMagicLinkEntity
        {
            Code = code,
            Phone = intent.Phone,
            ChatId = intent.ChatId,
            TargetPath = intent.TargetPath,
            MaxUses = 1,
            ExpiresAtUtc = DateTimeOffset.UtcNow.AddSeconds(60),
        });
        await db.SaveChangesAsync();
    }
    else
    {
        if (!baleIntents.TryGetValue(intentId, out var memIntent))
            return Results.BadRequest(ApiErrorResponse.Create("INTENT_EXPIRED", "درخواست نامعتبر یا منقضی شده است.", 400, ctx.TraceIdentifier));

        if (!baleLinks.TryGetValue(memIntent.Phone, out var activeChatId) ||
            !BaleSecurityRules.CanMintForSender(memIntent.ChatId, activeChatId, req.SenderChatId, memIntent.ExpiresAtUtc, DateTimeOffset.UtcNow))
            return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "این دکمه فقط برای صاحب حساب معتبر است.", 403, ctx.TraceIdentifier), statusCode: 403);

        magicLinks[code] = new OneTimeMagicLink(code, memIntent.Phone, memIntent.ChatId, memIntent.TargetPath, DateTimeOffset.UtcNow.AddSeconds(60));
    }

    return Results.Ok(ApiOkResponse<object>.Success(new
    {
        shortUrl = $"https://masalname.ir/l/{code}",
        expiresInSeconds = 60,
        singleUse = true,
    }, ctx.TraceIdentifier));
});

api.MapPost("/bale/links/{code}/consume", async (string code, HttpContext ctx) =>
{
    var token = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).Replace('+', '-').Replace('/', '_').TrimEnd('=');
    var expiresAt = DateTimeOffset.UtcNow.AddDays(7);
    string phone;
    string targetPath;

    var db = ctx.RequestServices.GetService<IdentityDbContext>();
    if (db is not null)
    {
        var link = await db.BaleMagicLinks.FirstOrDefaultAsync(l => l.Code == code);
        if (link is null || !BaleSecurityRules.IsMagicLinkValid(link.ExpiresAtUtc, link.UsedCount >= link.MaxUses, DateTimeOffset.UtcNow))
            return Results.Json(ApiErrorResponse.Create("LINK_EXPIRED", "این لینک یک‌بارمصرف قبلاً استفاده شده یا منقضی شده است.", 401, ctx.TraceIdentifier), statusCode: 401);

        link.UsedCount += 1;
        phone = link.Phone;
        targetPath = link.TargetPath;
        db.AuthSessions.Add(new AuthSessionEntity { TokenHash = HashToken(token), Phone = phone, ExpiresAtUtc = expiresAt });
        await db.SaveChangesAsync();
    }
    else
    {
        if (!magicLinks.TryRemove(code, out var memLink) || !BaleSecurityRules.IsMagicLinkValid(memLink.ExpiresAtUtc, false, DateTimeOffset.UtcNow))
            return Results.Json(ApiErrorResponse.Create("LINK_EXPIRED", "این لینک یک‌بارمصرف قبلاً استفاده شده یا منقضی شده است.", 401, ctx.TraceIdentifier), statusCode: 401);

        phone = memLink.Phone;
        targetPath = memLink.TargetPath;
        var matchedUser = users.Values.FirstOrDefault(u => u.Phone == phone);
        sessions[token] = new AuthSessionRecord(token, phone, matchedUser?.FullName ?? "کاربر اشراق", expiresAt);
    }

    ctx.Response.Cookies.Append("eshragh_app_session", token, BuildSessionCookieOptions(expiresAt));
    return Results.Ok(ApiOkResponse<object>.Success(new { authenticated = true, phone, targetPath }, ctx.TraceIdentifier));
});

app.Run();

public partial class Program;

record ManagedUserDto(string Id, string Phone, string FullName, string Username, string Province, string RoleLabel, string AccessRole, bool IdentityVerified, bool BaleLinked);
record UpdateManagedUserRequest(string? AccessRole, bool? IdentityVerified);
record SendOtpRequest(string Phone, string? Channel);
record VerifyOtpRequest(string Phone, string Code);
record CreateBaleIntentRequest(string Phone, string? TargetPath);
record MintBaleLinkRequest(string SenderChatId);
record OtpChallenge(string Code, DateTimeOffset ExpiresAtUtc);
record AuthSessionRecord(string Token, string Phone, string FullName, DateTimeOffset ExpiresAtUtc);
record BaleCallbackIntent(string IntentId, string Phone, string ChatId, string TargetPath, DateTimeOffset ExpiresAtUtc);
record ValidateSessionRequest(string? Token);
record OneTimeMagicLink(string Code, string Phone, string ChatId, string TargetPath, DateTimeOffset ExpiresAtUtc);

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
            var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token))).ToLowerInvariant();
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
