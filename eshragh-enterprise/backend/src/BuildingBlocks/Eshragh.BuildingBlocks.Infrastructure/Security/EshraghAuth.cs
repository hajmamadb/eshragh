using System.Collections.Concurrent;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using Eshragh.BuildingBlocks.Contracts.Common;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Eshragh.BuildingBlocks.Infrastructure.Security;

public static class EshraghRoles
{
    public const string User = "user";
    public const string Expert = "expert";
    public const string Reviewer = "reviewer";
    public const string Admin = "admin";
    public const string Developer = "developer";

    public static readonly string[] All = [User, Expert, Reviewer, Admin, Developer];
    public static readonly string[] ReviewerOrAbove = [Reviewer, Expert, Admin, Developer];
    public static readonly string[] AdminOrDeveloper = [Admin, Developer];

    public static string Normalize(string? role)
    {
        var r = (role ?? string.Empty).Trim().ToLowerInvariant();
        return r switch
        {
            Developer => Developer,
            Admin => Admin,
            Reviewer => Reviewer,
            Expert => Expert,
            _ => User,
        };
    }
}

public static class EshraghPolicies
{
    public const string Authenticated = "EshraghAuthenticated";
    public const string ReviewerOrAbove = "EshraghReviewerOrAbove";
    public const string AdminOnly = "EshraghAdminOnly";
}

public sealed class EshraghAuthOptions
{
    public const string SectionName = "Auth";
    public const string SchemeName = "EshraghSession";

    public string SessionCookieName { get; set; } = "eshragh_app_session";
    public string IdentityBaseUrl { get; set; } = "http://127.0.0.1:5101";
    public string InternalEventKey { get; set; } = string.Empty;
    public bool AllowSignedTestHeader { get; set; }
    public string TestSigningSecret { get; set; } = string.Empty;
}

public sealed record ValidatedSessionUser(string UserId, string Phone, string FullName, string Role);

public interface ISessionValidator
{
    Task<ValidatedSessionUser?> ValidateTokenAsync(string token, CancellationToken ct = default);
}

public sealed class HttpIdentitySessionValidator(
    IHttpClientFactory httpClientFactory,
    EshraghAuthOptions authOptions,
    Messaging.OutboxRelayOptions? relayOptions = null) : ISessionValidator
{
    private readonly ConcurrentDictionary<string, (ValidatedSessionUser? User, DateTimeOffset ExpiresAtUtc)> _cache = new();

    public async Task<ValidatedSessionUser?> ValidateTokenAsync(string token, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(token))
            return null;

        var keyHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
        if (_cache.TryGetValue(keyHash, out var cached) && cached.ExpiresAtUtc > DateTimeOffset.UtcNow)
            return cached.User;

        var internalKey = !string.IsNullOrWhiteSpace(authOptions.InternalEventKey)
            ? authOptions.InternalEventKey
            : (relayOptions?.InternalEventKey ?? string.Empty);

        if (string.IsNullOrWhiteSpace(internalKey) || string.IsNullOrWhiteSpace(authOptions.IdentityBaseUrl))
            return null;

        try
        {
            var client = httpClientFactory.CreateClient("EshraghIdentityAuth");
            using var req = new HttpRequestMessage(HttpMethod.Post, $"{authOptions.IdentityBaseUrl.TrimEnd('/')}/internal/sessions/validate")
            {
                Content = JsonContent.Create(new { token }),
            };
            req.Headers.TryAddWithoutValidation("X-Internal-Event-Key", internalKey);

            using var resp = await client.SendAsync(req, ct);
            if (!resp.IsSuccessStatusCode)
            {
                _cache[keyHash] = (null, DateTimeOffset.UtcNow.AddSeconds(3));
                return null;
            }

            var user = await resp.Content.ReadFromJsonAsync<ValidatedSessionUser>(cancellationToken: ct);
            _cache[keyHash] = (user, DateTimeOffset.UtcNow.AddSeconds(user is not null ? 10 : 3));
            return user;
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            return null;
        }
    }
}

public static class TestAuthHeaderSigner
{
    public const string HeaderName = "X-Test-Auth";
    public const string SignatureHeaderName = "X-Test-Auth-Signature";

    public static string Sign(string payload, string secret)
    {
        var keyBytes = Encoding.UTF8.GetBytes(secret);
        var dataBytes = Encoding.UTF8.GetBytes(payload);
        return Convert.ToHexString(HMACSHA256.HashData(keyBytes, dataBytes)).ToLowerInvariant();
    }

    public static ValidatedSessionUser? TryVerify(HttpRequest request, string secret)
    {
        if (string.IsNullOrWhiteSpace(secret))
            return null;

        var payload = request.Headers[HeaderName].FirstOrDefault();
        var sig = request.Headers[SignatureHeaderName].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(payload) || string.IsNullOrWhiteSpace(sig))
            return null;

        var expected = Encoding.UTF8.GetBytes(Sign(payload, secret));
        var actual = Encoding.UTF8.GetBytes(sig.Trim().ToLowerInvariant());
        if (expected.Length != actual.Length || !CryptographicOperations.FixedTimeEquals(expected, actual))
            return null;

        var parts = payload.Split('|');
        if (parts.Length < 3)
            return null;

        var userId = parts[0].Trim();
        var phone = parts[1].Trim();
        var role = EshraghRoles.Normalize(parts[2]);
        var fullName = parts.Length >= 4 ? parts[3].Trim() : phone;
        if (string.IsNullOrWhiteSpace(userId) || string.IsNullOrWhiteSpace(phone))
            return null;

        return new ValidatedSessionUser(userId, phone, fullName, role);
    }
}

public sealed class EshraghSessionAuthHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    ISessionValidator sessionValidator,
    EshraghAuthOptions authOptions,
    IHostEnvironment environment)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        // NEVER trust X-Verified-Reviewer-Id or X-Actor-Type headers.
        ValidatedSessionUser? validated = null;

        if (!environment.IsProduction() &&
            authOptions.AllowSignedTestHeader &&
            !string.IsNullOrWhiteSpace(authOptions.TestSigningSecret))
        {
            validated = TestAuthHeaderSigner.TryVerify(Request, authOptions.TestSigningSecret);
        }

        if (validated is null)
        {
            var token = Request.Cookies[authOptions.SessionCookieName];
            if (string.IsNullOrWhiteSpace(token))
                return AuthenticateResult.NoResult();

            validated = await sessionValidator.ValidateTokenAsync(token, Context.RequestAborted);
            if (validated is null)
                return AuthenticateResult.Fail("INVALID_OR_EXPIRED_SESSION");
        }

        var normalizedRole = EshraghRoles.Normalize(validated.Role);
        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, validated.UserId),
            new Claim(ClaimTypes.MobilePhone, validated.Phone),
            new Claim(ClaimTypes.Name, validated.FullName),
            new Claim(ClaimTypes.Role, normalizedRole),
            new Claim("actor_type", "human"),
        };

        var identity = new ClaimsIdentity(claims, EshraghAuthOptions.SchemeName);
        var principal = new ClaimsPrincipal(identity);
        var ticket = new AuthenticationTicket(principal, EshraghAuthOptions.SchemeName);
        return AuthenticateResult.Success(ticket);
    }

    protected override async Task HandleChallengeAsync(AuthenticationProperties properties)
    {
        Response.StatusCode = StatusCodes.Status401Unauthorized;
        Response.ContentType = "application/json; charset=utf-8";
        var error = ApiErrorResponse.Create(
            "AUTH_REQUIRED",
            "برای دسترسی به این بخش ابتدا وارد سامانه شوید.",
            StatusCodes.Status401Unauthorized,
            Context.TraceIdentifier);
        await Response.WriteAsJsonAsync(error);
    }

    protected override async Task HandleForbiddenAsync(AuthenticationProperties properties)
    {
        Response.StatusCode = StatusCodes.Status403Forbidden;
        Response.ContentType = "application/json; charset=utf-8";
        var error = ApiErrorResponse.Create(
            "FORBIDDEN",
            "نقش کاربری شما مجوز انجام این عملیات را ندارد.",
            StatusCodes.Status403Forbidden,
            Context.TraceIdentifier);
        await Response.WriteAsJsonAsync(error);
    }
}

public static class EshraghUserContext
{
    public static string GetUserId(this ClaimsPrincipal user) =>
        user.FindFirstValue(ClaimTypes.NameIdentifier) ?? string.Empty;

    public static string GetPhone(this ClaimsPrincipal user) =>
        user.FindFirstValue(ClaimTypes.MobilePhone) ?? string.Empty;

    public static string GetFullName(this ClaimsPrincipal user) =>
        user.FindFirstValue(ClaimTypes.Name) ?? string.Empty;

    public static string GetRole(this ClaimsPrincipal user) =>
        EshraghRoles.Normalize(user.FindFirstValue(ClaimTypes.Role));

    public static string GetActorType(this ClaimsPrincipal user) =>
        user.FindFirstValue("actor_type") ?? string.Empty;

    public static bool IsAdminOrDeveloper(this ClaimsPrincipal user)
    {
        var role = user.GetRole();
        return role is EshraghRoles.Admin or EshraghRoles.Developer;
    }

    public static bool IsReviewerOrAbove(this ClaimsPrincipal user)
    {
        var role = user.GetRole();
        return role is EshraghRoles.Reviewer or EshraghRoles.Expert or EshraghRoles.Admin or EshraghRoles.Developer;
    }

    public static bool EnsureMatchesSessionUser(
        ClaimsPrincipal user,
        string? requestedUserId,
        string? requestedPhone)
    {
        if (user.IsAdminOrDeveloper())
            return true;

        if (!string.IsNullOrWhiteSpace(requestedUserId) &&
            !string.Equals(requestedUserId.Trim(), user.GetUserId(), StringComparison.Ordinal))
        {
            return false;
        }

        if (!string.IsNullOrWhiteSpace(requestedPhone) &&
            !string.Equals(requestedPhone.Trim(), user.GetPhone(), StringComparison.Ordinal))
        {
            return false;
        }

        return true;
    }
}

public static class EshraghCookiePolicy
{
    public const string SessionCookieName = "eshragh_app_session";
    public static readonly TimeSpan SessionLifetime = TimeSpan.FromDays(7);

    public static CookieOptions BuildSessionCookieOptions(bool isProduction, DateTimeOffset expiresAtUtc) => new()
    {
        HttpOnly = true,
        Secure = isProduction,
        SameSite = SameSiteMode.Lax,
        Path = "/",
        Expires = expiresAtUtc,
    };

    public static CookieOptions BuildDeleteCookieOptions(bool isProduction) => new()
    {
        HttpOnly = true,
        Secure = isProduction,
        SameSite = SameSiteMode.Lax,
        Path = "/",
    };
}

public static class EshraghAuthExtensions
{
    public static EshraghAuthOptions AddEshraghAuth(
        this IServiceCollection services,
        IConfiguration config,
        IHostEnvironment environment,
        bool useHttpSessionValidator = true)
    {
        var authOptions = config.GetSection(EshraghAuthOptions.SectionName).Get<EshraghAuthOptions>() ?? new EshraghAuthOptions();

        // Allow falling back to OutboxRelay:InternalEventKey if Auth:InternalEventKey isn't duplicated.
        if (string.IsNullOrWhiteSpace(authOptions.InternalEventKey))
        {
            authOptions.InternalEventKey = config["OutboxRelay:InternalEventKey"] ?? string.Empty;
        }

        services.AddSingleton(authOptions);
        services.AddHttpClient("EshraghIdentityAuth", c => c.Timeout = TimeSpan.FromSeconds(5));

        if (useHttpSessionValidator)
        {
            services.AddSingleton<ISessionValidator, HttpIdentitySessionValidator>();
        }

        services.AddAuthentication(EshraghAuthOptions.SchemeName)
            .AddScheme<AuthenticationSchemeOptions, EshraghSessionAuthHandler>(EshraghAuthOptions.SchemeName, _ => { });

        services.AddAuthorization(options =>
        {
            options.AddPolicy(EshraghPolicies.Authenticated, policy =>
                policy.RequireAuthenticatedUser().RequireRole(EshraghRoles.All));

            options.AddPolicy(EshraghPolicies.ReviewerOrAbove, policy =>
                policy.RequireAuthenticatedUser().RequireRole(EshraghRoles.ReviewerOrAbove));

            options.AddPolicy(EshraghPolicies.AdminOnly, policy =>
                policy.RequireAuthenticatedUser().RequireRole(EshraghRoles.AdminOrDeveloper));
        });

        return authOptions;
    }

    public static WebApplication UseEshraghAuth(this WebApplication app)
    {
        app.UseAuthentication();
        app.UseAuthorization();
        return app;
    }

    /// <summary>
    /// Strips untrusted internal/spoofable headers at the external API Gateway edge.
    /// </summary>
    public static WebApplication UseStripUntrustedHeaders(this WebApplication app)
    {
        app.Use(async (ctx, next) =>
        {
            ctx.Request.Headers.Remove("X-Verified-Reviewer-Id");
            ctx.Request.Headers.Remove("X-Actor-Type");
            ctx.Request.Headers.Remove("X-Internal-Event-Key");
            await next();
        });
        return app;
    }
}
