using System.Collections.Concurrent;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Eshragh.BuildingBlocks.Contracts.Common;
using Eshragh.BuildingBlocks.Contracts.Events;
using Eshragh.BuildingBlocks.Contracts.Identity;
using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Eshragh.BuildingBlocks.Infrastructure.Security;
using Eshragh.Identity.Service.Data;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.Identity.Service.Endpoints;

public static class IdentityParityEndpoints
{
    private const int Pbkdf2Iterations = 100_000;
    private const int HashSizeBytes = 32;
    private const int SaltSizeBytes = 16;

    private static readonly ConcurrentDictionary<string, (int Count, DateTimeOffset ResetAt)> RateLimits = new();

    private static bool CheckRateLimit(string key, int maxAttempts, TimeSpan window)
    {
        var now = DateTimeOffset.UtcNow;
        var entry = RateLimits.AddOrUpdate(
            key,
            _ => (1, now.Add(window)),
            (_, existing) => existing.ResetAt <= now
                ? (1, now.Add(window))
                : (existing.Count + 1, existing.ResetAt));
        return entry.Count <= maxAttempts;
    }

    public static (string HashBase64, string SaltBase64) HashPassword(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(SaltSizeBytes);
        var hash = Rfc2898DeriveBytes.Pbkdf2(password, salt, Pbkdf2Iterations, HashAlgorithmName.SHA256, HashSizeBytes);
        return (Convert.ToBase64String(hash), Convert.ToBase64String(salt));
    }

    public static bool VerifyPassword(string password, string? hashBase64, string? saltBase64)
    {
        if (string.IsNullOrWhiteSpace(hashBase64) || string.IsNullOrWhiteSpace(saltBase64))
            return false;
        try
        {
            var salt = Convert.FromBase64String(saltBase64);
            var expected = Convert.FromBase64String(hashBase64);
            var actual = Rfc2898DeriveBytes.Pbkdf2(password, salt, Pbkdf2Iterations, HashAlgorithmName.SHA256, expected.Length);
            return CryptographicOperations.FixedTimeEquals(expected, actual);
        }
        catch
        {
            return false;
        }
    }

    public static bool IsValidIranianNationalId(string? code)
    {
        var cleaned = (code ?? string.Empty).Trim();
        if (cleaned.Length != 10 || !cleaned.All(char.IsDigit))
            return false;
        if (cleaned.Distinct().Count() == 1)
            return false;

        var sum = 0;
        for (var i = 0; i < 9; i++)
            sum += (cleaned[i] - '0') * (10 - i);

        var remainder = sum % 11;
        var check = cleaned[9] - '0';
        return remainder < 2 ? check == remainder : check == 11 - remainder;
    }

    private static string HashSha256(string value) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value))).ToLowerInvariant();

    private static List<PasskeyMetadataDto> ParsePasskeys(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return [];
        try { return JsonSerializer.Deserialize<List<PasskeyMetadataDto>>(json) ?? []; }
        catch { return []; }
    }

    private static async Task<UserEntity> EnsureUserEntityAsync(IdentityDbContext db, string userId, string phone, string fullName)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Phone == phone)
                   ?? await db.Users.FirstOrDefaultAsync(u => u.UserId == userId);
        if (user is not null) return user;

        user = new UserEntity
        {
            UserId = string.IsNullOrWhiteSpace(userId) ? $"usr-{phone}" : userId,
            Phone = phone,
            FullName = string.IsNullOrWhiteSpace(fullName) ? "کاربر اشراق" : fullName,
            CreatedAtUtc = DateTimeOffset.UtcNow,
            UpdatedAtUtc = DateTimeOffset.UtcNow,
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        return user;
    }

    public static void MapIdentityParityEndpoints(
        this RouteGroupBuilder api,
        WebApplication app,
        Func<DateTimeOffset, CookieOptions> cookieOptionsFactory)
    {
        api.MapPost("/password/setup", async (PasswordSetupRequest req, HttpContext ctx) =>
        {
            var password = req.Password ?? string.Empty;
            if (password.Length < 8 || password.Length > 128)
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "گذرواژه باید بین ۸ تا ۱۲۸ کاراکتر باشد.", 400, ctx.TraceIdentifier));

            var db = ctx.RequestServices.GetService<IdentityDbContext>();
            if (db is null)
                return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "ذخیره گذرواژه نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var user = await EnsureUserEntityAsync(db, ctx.User.GetUserId(), ctx.User.GetPhone(), ctx.User.GetFullName());
            if (!string.IsNullOrWhiteSpace(user.PasswordHash) && !string.IsNullOrWhiteSpace(req.CurrentPassword))
            {
                if (!VerifyPassword(req.CurrentPassword, user.PasswordHash, user.PasswordSalt))
                    return Results.Json(ApiErrorResponse.Create("INVALID_PASSWORD", "گذرواژه فعلی نادرست است.", 401, ctx.TraceIdentifier), statusCode: 401);
            }

            var (hash, salt) = HashPassword(password);
            user.PasswordHash = hash;
            user.PasswordSalt = salt;
            user.UpdatedAtUtc = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();

            return Results.Ok(ApiOkResponse<object>.Success(new { configured = true }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapPost("/password/login", async (PasswordLoginRequest req, HttpContext ctx) =>
        {
            var phone = (req.Phone ?? string.Empty).Trim();
            var password = req.Password ?? string.Empty;
            var ip = ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown";
            if (!CheckRateLimit($"pwd:{ip}:{phone}", 8, TimeSpan.FromMinutes(15)))
                return Results.Json(ApiErrorResponse.Create("RATE_LIMITED", "تعداد تلاش‌های ورود بیش از حد مجاز است.", 429, ctx.TraceIdentifier), statusCode: 429);

            if (phone.Length != 11 || !phone.StartsWith("09") || string.IsNullOrEmpty(password))
                return Results.Json(ApiErrorResponse.Create("AUTH_REQUIRED", "شماره یا گذرواژه نامعتبر است.", 401, ctx.TraceIdentifier), statusCode: 401);

            var db = ctx.RequestServices.GetService<IdentityDbContext>();
            if (db is null)
                return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "ورود با گذرواژه نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var user = await db.Users.FirstOrDefaultAsync(u => u.Phone == phone);
            if (user is null || !VerifyPassword(password, user.PasswordHash, user.PasswordSalt))
                return Results.Json(ApiErrorResponse.Create("AUTH_REQUIRED", "شماره یا گذرواژه نادرست است.", 401, ctx.TraceIdentifier), statusCode: 401);

            var token = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).Replace('+', '-').Replace('/', '_').TrimEnd('=');
            var expiresAt = DateTimeOffset.UtcNow.AddDays(7);
            var sessionId = Guid.NewGuid().ToString("N")[..12];

            db.AuthSessions.Add(new AuthSessionEntity
            {
                TokenHash = HashSha256(token),
                SessionId = sessionId,
                Phone = phone,
                UserAgent = (ctx.Request.Headers.UserAgent.FirstOrDefault() ?? string.Empty)[..Math.Min(200, (ctx.Request.Headers.UserAgent.FirstOrDefault() ?? string.Empty).Length)],
                IpAddress = ip,
                LastSeenAtUtc = DateTimeOffset.UtcNow,
                CreatedAtUtc = DateTimeOffset.UtcNow,
                ExpiresAtUtc = expiresAt,
            });
            user.LastLoginAtUtc = DateTimeOffset.UtcNow;
            user.UpdatedAtUtc = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();

            ctx.Response.Cookies.Append("eshragh_app_session", token, cookieOptionsFactory(expiresAt));
            return Results.Ok(ApiOkResponse<object>.Success(new
            {
                authenticated = true,
                userId = user.UserId,
                phone = user.Phone,
                fullName = user.FullName,
                accessRole = EshraghRoles.Normalize(user.AccessRole),
                profileCompleted = user.ProfileCompleted,
                sessionId,
            }, ctx.TraceIdentifier));
        });

        api.MapPost("/password/logout", async (HttpContext ctx) =>
        {
            var token = ctx.Request.Cookies["eshragh_app_session"];
            if (!string.IsNullOrWhiteSpace(token))
            {
                var db = ctx.RequestServices.GetService<IdentityDbContext>();
                if (db is not null)
                {
                    var hash = HashSha256(token);
                    var session = await db.AuthSessions.FirstOrDefaultAsync(s => s.TokenHash == hash);
                    if (session is not null)
                    {
                        session.RevokedAtUtc = DateTimeOffset.UtcNow;
                        await db.SaveChangesAsync();
                    }
                }
            }
            ctx.Response.Cookies.Delete("eshragh_app_session", new CookieOptions { Path = "/" });
            return Results.Ok(ApiOkResponse<object>.Success(new { loggedOut = true }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapPost("/password/change", async (PasswordChangeRequest req, HttpContext ctx) =>
        {
            var newPwd = req.NewPassword ?? string.Empty;
            if (newPwd.Length < 8 || newPwd.Length > 128)
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "گذرواژه جدید باید بین ۸ تا ۱۲۸ کاراکتر باشد.", 400, ctx.TraceIdentifier));

            var db = ctx.RequestServices.GetService<IdentityDbContext>();
            if (db is null)
                return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "تغییر گذرواژه نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var user = await EnsureUserEntityAsync(db, ctx.User.GetUserId(), ctx.User.GetPhone(), ctx.User.GetFullName());
            if (!VerifyPassword(req.CurrentPassword ?? string.Empty, user.PasswordHash, user.PasswordSalt))
                return Results.Json(ApiErrorResponse.Create("INVALID_PASSWORD", "گذرواژه فعلی نادرست است.", 401, ctx.TraceIdentifier), statusCode: 401);

            var (hash, salt) = HashPassword(newPwd);
            user.PasswordHash = hash;
            user.PasswordSalt = salt;
            user.UpdatedAtUtc = DateTimeOffset.UtcNow;

            if (req.RevokeOtherSessions)
            {
                var currentToken = ctx.Request.Cookies[EshraghCookiePolicy.SessionCookieName];
                var currentHash = string.IsNullOrWhiteSpace(currentToken) ? string.Empty : HashSha256(currentToken);
                var now = DateTimeOffset.UtcNow;
                var others = await db.AuthSessions.Where(s => s.Phone == user.Phone && s.RevokedAtUtc == null && s.TokenHash != currentHash).ToListAsync();
                foreach (var s in others) s.RevokedAtUtc = now;
            }
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { changed = true }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapPost("/password/reset", async (PasswordResetRequest req, HttpContext ctx) =>
        {
            var phone = BaleSecurityRules.NormalizeIranianPhone(req.Phone);
            var newPwd = req.NewPassword ?? string.Empty;
            if (phone is null || newPwd.Length < 8 || newPwd.Length > 128)
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "شماره همراه یا گذرواژه جدید معتبر نیست.", 400, ctx.TraceIdentifier));

            var db = ctx.RequestServices.GetService<IdentityDbContext>();
            if (db is null)
                return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "بازیابی گذرواژه نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var now = DateTimeOffset.UtcNow;
            var challengeEntity = await db.OtpChallenges.FirstOrDefaultAsync(o => o.Phone == phone);
            var state = challengeEntity is null
                ? null
                : new OtpChallengeState(challengeEntity.Phone, challengeEntity.CodeHash, challengeEntity.Channel, challengeEntity.AttemptCount, challengeEntity.MaxAttempts, challengeEntity.LockedUntilUtc, challengeEntity.LastSentAtUtc, challengeEntity.ExpiresAtUtc, challengeEntity.ConsumedAtUtc);

            var eval = OtpPolicyEngine.EvaluateVerifyAttempt(state, phone, req.Code, now);
            if (!eval.Allowed)
            {
                if (challengeEntity is not null && eval.Code is "INVALID_OTP" or "OTP_LOCKED")
                {
                    challengeEntity.AttemptCount += 1;
                    if (eval.ShouldLock) challengeEntity.LockedUntilUtc = eval.LockedUntilUtc;
                    await db.SaveChangesAsync();
                }
                return Results.Json(ApiErrorResponse.Create(eval.Code, eval.MessageFa, eval.HttpStatus, ctx.TraceIdentifier), statusCode: eval.HttpStatus);
            }

            var user = await db.Users.FirstOrDefaultAsync(u => u.Phone == phone);
            if (user is null)
                return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "حساب کاربری با این شماره یافت نشد.", 404, ctx.TraceIdentifier));

            if (challengeEntity is not null) challengeEntity.ConsumedAtUtc = now;
            var (hash, salt) = HashPassword(newPwd);
            user.PasswordHash = hash;
            user.PasswordSalt = salt;
            user.UpdatedAtUtc = now;

            var activeSessions = await db.AuthSessions.Where(s => s.Phone == phone && s.RevokedAtUtc == null).ToListAsync();
            foreach (var s in activeSessions) s.RevokedAtUtc = now;

            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { reset = true }, ctx.TraceIdentifier));
        });

        api.MapPost("/session/refresh", async (HttpContext ctx) =>
        {
            var token = ctx.Request.Cookies[EshraghCookiePolicy.SessionCookieName];
            if (string.IsNullOrWhiteSpace(token))
                return Results.Json(ApiErrorResponse.Create("AUTH_REQUIRED", "نشست فعالی وجود ندارد.", 401, ctx.TraceIdentifier), statusCode: 401);

            var db = ctx.RequestServices.GetService<IdentityDbContext>();
            if (db is null)
                return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "تمدید نشست نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var oldHash = HashSha256(token);
            var now = DateTimeOffset.UtcNow;
            var existing = await db.AuthSessions.FirstOrDefaultAsync(s => s.TokenHash == oldHash);
            if (existing is null || existing.RevokedAtUtc is not null || existing.ExpiresAtUtc < now)
                return Results.Json(ApiErrorResponse.Create("AUTH_REQUIRED", "نشست منقضی یا لغو شده است.", 401, ctx.TraceIdentifier), statusCode: 401);

            existing.RevokedAtUtc = now;
            var newToken = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).Replace('+', '-').Replace('/', '_').TrimEnd('=');
            var expiresAt = now.Add(EshraghCookiePolicy.SessionLifetime);
            db.AuthSessions.Add(new AuthSessionEntity
            {
                TokenHash = HashSha256(newToken),
                SessionId = Guid.NewGuid().ToString("N")[..12],
                Phone = existing.Phone,
                UserAgent = existing.UserAgent,
                IpAddress = existing.IpAddress,
                LastSeenAtUtc = now,
                CreatedAtUtc = now,
                ExpiresAtUtc = expiresAt,
            });
            await db.SaveChangesAsync();
            ctx.Response.Cookies.Append(EshraghCookiePolicy.SessionCookieName, newToken, cookieOptionsFactory(expiresAt));
            return Results.Ok(ApiOkResponse<object>.Success(new { refreshed = true, expiresAtUtc = expiresAt }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapPost("/shahkar/verify", async (ShahkarVerifyRequest req, IConfiguration config, IHttpClientFactory httpClientFactory, HttpContext ctx) =>
        {
            var phone = ctx.User.GetPhone();
            if (!CheckRateLimit($"shahkar:{phone}", 5, TimeSpan.FromMinutes(15)))
                return Results.Json(ApiErrorResponse.Create("RATE_LIMITED", "تعداد درخواست‌های استعلام شاهکار بیش از حد مجاز است.", 429, ctx.TraceIdentifier), statusCode: 429);

            var nationality = string.Equals(req.Nationality, "foreign", StringComparison.OrdinalIgnoreCase) ? "foreign" : "iranian";
            var nationalId = BaleSecurityRules.NormalizeDigits(req.NationalId).Trim();
            var isValid = nationality == "foreign"
                ? BaleSecurityRules.IsValidForeignUniqueCode(nationalId)
                : BaleSecurityRules.IsValidIranianNationalCode(nationalId);

            if (!isValid)
            {
                var errMsg = nationality == "foreign"
                    ? "کد یکتای اتباع باید دقیقاً ۱۲ رقم معتبر باشد."
                    : "کد ملی ۱۰ رقمی نامعتبر است.";
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", errMsg, 400, ctx.TraceIdentifier));
            }

            var db = ctx.RequestServices.GetService<IdentityDbContext>();
            if (db is null)
                return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "استعلام نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var user = await EnsureUserEntityAsync(db, ctx.User.GetUserId(), phone, ctx.User.GetFullName());
            user.Nationality = nationality;
            user.NationalIdHash = HashSha256(nationalId);

            var apiUrl = config["Integrations:ShahkarApiUrl"]?.Trim();
            var apiKey = config["Integrations:ShahkarApiKey"]?.Trim();
            var externalConfigured = !string.IsNullOrWhiteSpace(apiUrl) && !string.IsNullOrWhiteSpace(apiKey);
            var verificationStatus = "pending_external_provider";

            if (externalConfigured)
            {
                try
                {
                    var client = httpClientFactory.CreateClient("ShahkarClient");
                    using var httpReq = new HttpRequestMessage(HttpMethod.Post, apiUrl!)
                    {
                        Content = JsonContent.Create(new
                        {
                            serviceNumber = phone,
                            identificationNo = nationalId,
                            identificationType = nationality == "foreign" ? 1 : 0,
                        }),
                    };
                    httpReq.Headers.TryAddWithoutValidation("Authorization", $"Bearer {apiKey}");
                    using var resp = await client.SendAsync(httpReq, ctx.RequestAborted);
                    if (resp.IsSuccessStatusCode)
                    {
                        var doc = await resp.Content.ReadFromJsonAsync<JsonElement>(cancellationToken: ctx.RequestAborted);
                        var matched = doc.TryGetProperty("matched", out var m) && m.ValueKind == JsonValueKind.True;
                        user.ShahkarVerified = matched;
                        if (matched) user.ShahkarVerifiedAtUtc = DateTimeOffset.UtcNow;
                        verificationStatus = matched ? "verified" : "mismatch";
                    }
                    else
                    {
                        verificationStatus = "provider_error";
                    }
                }
                catch
                {
                    verificationStatus = "provider_unreachable";
                }
            }

            user.UpdatedAtUtc = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();

            return Results.Ok(ApiOkResponse<object>.Success(new
            {
                status = verificationStatus,
                nationality,
                shahkarVerified = user.ShahkarVerified,
                externalProviderConfigured = externalConfigured,
                messageFa = user.ShahkarVerified
                    ? "تطبیق شاهکار با موفقیت تأیید شد."
                    : externalConfigured
                        ? "تطبیق شاهکار تأیید نشد؛ کد هویتی و شماره همراه را بررسی کنید."
                        : "قالب کد هویتی معتبر است و ثبت شد؛ برای تأیید قطعی اتصال سرویس بیرونی شاهکار لازم است.",
            }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapGet("/profile", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<IdentityDbContext>();
            if (db is null)
            {
                return Results.Ok(ApiOkResponse<object>.Success(new
                {
                    userId = ctx.User.GetUserId(),
                    phone = ctx.User.GetPhone(),
                    fullName = ctx.User.GetFullName(),
                    username = "",
                    province = "",
                    roleLabel = "",
                    bio = "",
                    coverPreset = "classic-navy",
                    avatarUrl = "",
                    accessRole = ctx.User.GetRole(),
                    profileCompleted = false,
                    shahkarVerified = false,
                    baleLinked = false,
                }, ctx.TraceIdentifier));
            }

            var user = await EnsureUserEntityAsync(db, ctx.User.GetUserId(), ctx.User.GetPhone(), ctx.User.GetFullName());
            var baleLinked = !string.IsNullOrWhiteSpace(user.Phone) &&
                             await db.BaleChatLinks.AsNoTracking().AnyAsync(b => b.Phone == user.Phone);
            return Results.Ok(ApiOkResponse<object>.Success(ToProfileDto(user, baleLinked), ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapPut("/profile", async (UpdateProfileRequest req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<IdentityDbContext>();
            if (db is null)
                return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "به‌روزرسانی پروفایل نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var user = await EnsureUserEntityAsync(db, ctx.User.GetUserId(), ctx.User.GetPhone(), ctx.User.GetFullName());
            if (!string.IsNullOrWhiteSpace(req.FullName)) user.FullName = req.FullName.Trim()[..Math.Min(120, req.FullName.Trim().Length)];
            if (req.Username is not null) user.Username = req.Username.Trim()[..Math.Min(64, req.Username.Trim().Length)];
            if (req.Province is not null) user.Province = req.Province.Trim()[..Math.Min(64, req.Province.Trim().Length)];
            if (req.RoleLabel is not null) user.RoleLabel = req.RoleLabel.Trim()[..Math.Min(120, req.RoleLabel.Trim().Length)];
            if (req.Bio is not null) user.Bio = req.Bio.Trim()[..Math.Min(600, req.Bio.Trim().Length)];
            if (!string.IsNullOrWhiteSpace(req.CoverPreset)) user.CoverPreset = req.CoverPreset.Trim()[..Math.Min(64, req.CoverPreset.Trim().Length)];
            if (req.AvatarUrl is not null) user.AvatarUrl = req.AvatarUrl.Trim()[..Math.Min(300, req.AvatarUrl.Trim().Length)];
            user.UpdatedAtUtc = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();

            var baleLinked = !string.IsNullOrWhiteSpace(user.Phone) &&
                             await db.BaleChatLinks.AsNoTracking().AnyAsync(b => b.Phone == user.Phone);
            return Results.Ok(ApiOkResponse<object>.Success(ToProfileDto(user, baleLinked), ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapPost("/profile/complete", async (CompleteProfileRequest req, HttpContext ctx) =>
        {
            var fullName = (req.FullName ?? string.Empty).Trim();
            var province = (req.Province ?? string.Empty).Trim();
            var roleLabel = (req.RoleLabel ?? string.Empty).Trim();
            if (string.IsNullOrWhiteSpace(fullName) || string.IsNullOrWhiteSpace(province) || string.IsNullOrWhiteSpace(roleLabel))
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "تکمیل نام، استان و نقش اولیه الزامی است.", 400, ctx.TraceIdentifier));

            var db = ctx.RequestServices.GetService<IdentityDbContext>();
            if (db is null)
                return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "تکمیل پروفایل نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var user = await EnsureUserEntityAsync(db, ctx.User.GetUserId(), ctx.User.GetPhone(), ctx.User.GetFullName());
            user.FullName = fullName[..Math.Min(120, fullName.Length)];
            user.Province = province[..Math.Min(64, province.Length)];
            user.RoleLabel = roleLabel[..Math.Min(120, roleLabel.Length)];
            if (req.Bio is not null) user.Bio = req.Bio.Trim()[..Math.Min(600, req.Bio.Trim().Length)];
            if (!string.IsNullOrWhiteSpace(req.Username)) user.Username = req.Username.Trim()[..Math.Min(64, req.Username.Trim().Length)];

            var firstCompletion = !user.ProfileCompleted;
            user.ProfileCompleted = true;
            user.UpdatedAtUtc = DateTimeOffset.UtcNow;

            var idempotencyKey = $"ProfileCompleted::{user.UserId}";
            if (firstCompletion && !await db.OutboxMessages.AnyAsync(o => o.IdempotencyKey == idempotencyKey))
            {
                var evt = new ProfileCompletedEvent(
                    $"evt-{Guid.NewGuid():N}"[..16],
                    ctx.TraceIdentifier,
                    user.UserId,
                    user.FullName,
                    DateTimeOffset.UtcNow);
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

            await db.SaveChangesAsync();
            var baleLinked = !string.IsNullOrWhiteSpace(user.Phone) &&
                             await db.BaleChatLinks.AsNoTracking().AnyAsync(b => b.Phone == user.Phone);
            return Results.Ok(ApiOkResponse<object>.Success(new
            {
                profile = ToProfileDto(user, baleLinked),
                milestoneAwarded = firstCompletion,
                pointsReward = firstCompletion ? 10 : 0,
            }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapGet("/security/status", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<IdentityDbContext>();
            if (db is null)
            {
                return Results.Ok(ApiOkResponse<object>.Success(new
                {
                    hasPassword = false,
                    shahkarVerified = false,
                    baleLinked = false,
                    passkeys = Array.Empty<PasskeyMetadataDto>(),
                    activeSessions = Array.Empty<object>(),
                }, ctx.TraceIdentifier));
            }

            var phone = ctx.User.GetPhone();
            var user = await EnsureUserEntityAsync(db, ctx.User.GetUserId(), phone, ctx.User.GetFullName());
            var baleLinked = await db.BaleChatLinks.AsNoTracking().AnyAsync(b => b.Phone == phone);
            var currentToken = ctx.Request.Cookies["eshragh_app_session"];
            var currentHash = string.IsNullOrWhiteSpace(currentToken) ? string.Empty : HashSha256(currentToken);
            var now = DateTimeOffset.UtcNow;

            var activeSessions = (await db.AuthSessions.AsNoTracking()
                    .Where(s => s.Phone == phone && s.RevokedAtUtc == null && s.ExpiresAtUtc > now)
                    .OrderByDescending(s => s.CreatedAtUtc)
                    .ToListAsync())
                .Select(s => new
                {
                    sessionId = string.IsNullOrWhiteSpace(s.SessionId) ? s.TokenHash[..8] : s.SessionId,
                    userAgent = string.IsNullOrWhiteSpace(s.UserAgent) ? "نشست وب" : s.UserAgent,
                    ipAddress = s.IpAddress,
                    createdAt = s.CreatedAtUtc,
                    expiresAt = s.ExpiresAtUtc,
                    isCurrent = s.TokenHash == currentHash,
                }).ToList();

            return Results.Ok(ApiOkResponse<object>.Success(new
            {
                hasPassword = !string.IsNullOrWhiteSpace(user.PasswordHash),
                shahkarVerified = user.ShahkarVerified,
                shahkarVerifiedAt = user.ShahkarVerifiedAtUtc,
                baleLinked,
                passkeys = ParsePasskeys(user.PasskeysJson),
                activeSessions,
            }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapPost("/sessions/revoke-all", async (RevokeSessionsRequest? req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<IdentityDbContext>();
            if (db is null)
                return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "مدیریت نشست‌ها نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var phone = ctx.User.GetPhone();
            var keepCurrent = req?.KeepCurrent ?? true;
            var currentToken = ctx.Request.Cookies["eshragh_app_session"];
            var currentHash = string.IsNullOrWhiteSpace(currentToken) ? string.Empty : HashSha256(currentToken);
            var now = DateTimeOffset.UtcNow;

            var toRevoke = await db.AuthSessions
                .Where(s => s.Phone == phone && s.RevokedAtUtc == null && s.ExpiresAtUtc > now)
                .ToListAsync();

            var revokedCount = 0;
            foreach (var session in toRevoke)
            {
                if (keepCurrent && session.TokenHash == currentHash) continue;
                session.RevokedAtUtc = now;
                revokedCount++;
            }
            await db.SaveChangesAsync();

            if (!keepCurrent)
                ctx.Response.Cookies.Delete("eshragh_app_session", new CookieOptions { Path = "/" });

            return Results.Ok(ApiOkResponse<object>.Success(new { revokedCount, keptCurrent = keepCurrent }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapPost("/passkeys", async (RegisterPasskeyRequest req, HttpContext ctx) =>
        {
            if (string.IsNullOrWhiteSpace(req.CredentialId))
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "شناسه کلید عبور الزامی است.", 400, ctx.TraceIdentifier));

            var db = ctx.RequestServices.GetService<IdentityDbContext>();
            if (db is null)
                return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "ثبت Passkey نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var user = await EnsureUserEntityAsync(db, ctx.User.GetUserId(), ctx.User.GetPhone(), ctx.User.GetFullName());
            var list = ParsePasskeys(user.PasskeysJson);
            if (list.All(p => p.CredentialId != req.CredentialId.Trim()))
            {
                list.Add(new PasskeyMetadataDto(
                    req.CredentialId.Trim(),
                    string.IsNullOrWhiteSpace(req.Label) ? "دستگاه احرازشده" : req.Label.Trim()[..Math.Min(80, req.Label.Trim().Length)],
                    DateTimeOffset.UtcNow));
                user.PasskeysJson = JsonSerializer.Serialize(list);
                user.UpdatedAtUtc = DateTimeOffset.UtcNow;
                await db.SaveChangesAsync();
            }

            return Results.Ok(ApiOkResponse<object>.Success(new { passkeys = list }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapDelete("/passkeys/{credentialId}", async (string credentialId, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<IdentityDbContext>();
            if (db is null)
                return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "حذف Passkey نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var user = await EnsureUserEntityAsync(db, ctx.User.GetUserId(), ctx.User.GetPhone(), ctx.User.GetFullName());
            var list = ParsePasskeys(user.PasskeysJson).Where(p => p.CredentialId != credentialId).ToList();
            user.PasskeysJson = JsonSerializer.Serialize(list);
            user.UpdatedAtUtc = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();

            return Results.Ok(ApiOkResponse<object>.Success(new { passkeys = list }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);
    }

    private static object ToProfileDto(UserEntity user, bool baleLinked) => new
    {
        userId = user.UserId,
        phone = user.Phone ?? string.Empty,
        fullName = user.FullName,
        username = user.Username,
        province = user.Province,
        roleLabel = user.RoleLabel,
        bio = user.Bio,
        coverPreset = user.CoverPreset,
        avatarUrl = user.AvatarUrl,
        accessRole = EshraghRoles.Normalize(user.AccessRole),
        profileCompleted = user.ProfileCompleted,
        shahkarVerified = user.ShahkarVerified,
        baleLinked,
    };
}

public sealed record PasswordSetupRequest(string Password, string? CurrentPassword = null);
public sealed record PasswordChangeRequest(string CurrentPassword, string NewPassword, bool RevokeOtherSessions = false);
public sealed record PasswordResetRequest(string Phone, string Code, string NewPassword);
public sealed record PasswordLoginRequest(string Phone, string Password);
public sealed record ShahkarVerifyRequest(string NationalId, string? Nationality = "iranian");
public sealed record UpdateProfileRequest(string? FullName, string? Username, string? Province, string? RoleLabel, string? Bio, string? CoverPreset, string? AvatarUrl);
public sealed record CompleteProfileRequest(string FullName, string Province, string RoleLabel, string? Bio = null, string? Username = null);
public sealed record RevokeSessionsRequest(bool KeepCurrent = true);
public sealed record RegisterPasskeyRequest(string CredentialId, string? Label = null);
public sealed record PasskeyMetadataDto(string CredentialId, string Label, DateTimeOffset CreatedAtUtc);
