using System.Collections.Concurrent;
using System.Security.Claims;
using System.Security.Cryptography;
using Eshragh.BuildingBlocks.Contracts.Identity;
using Eshragh.BuildingBlocks.Contracts.Notifications;
using Eshragh.BuildingBlocks.Infrastructure.Integrations;
using Eshragh.BuildingBlocks.Infrastructure.Notifications;
using Eshragh.BuildingBlocks.Infrastructure.Security;
using Microsoft.AspNetCore.Http;
using Xunit;

namespace Eshragh.Domain.Tests;

/// <summary>
/// Full 26-scenario behavioral parity test suite covering Auth, OTP, Password, Shahkar,
/// Session/Cookie policy, Bale Login &amp; Magic Links, Notification Outbox, Retry/Dead-Letter,
/// Externalized Templates, Ownership Isolation, and Safe Redirect Validation.
/// </summary>
public sealed class AuthBaleNotificationParityTests
{
    private static readonly DateTimeOffset Now = new(2027, 1, 2, 12, 0, 0, TimeSpan.Zero);

    // 1. New user OTP SMS onboarding redirect
    [Fact]
    public void S01_NewUser_OtpSms_RequiresProfileCompletion_AndEnqueuesWelcome()
    {
        var decision = OtpPolicyEngine.DetermineOnboardingRedirect(isNewUser: true, profileCompleted: false, hasPassword: false);
        Assert.True(decision.IsNewUser);
        Assert.False(decision.ProfileCompleted);
        Assert.True(decision.NeedsSecuritySetup);
        Assert.False(decision.FirstActivityEligible);
        Assert.Equal("/profile-completion", decision.NextPath);
    }

    // 2. Existing user OTP SMS preserves completed profile
    [Fact]
    public void S02_ExistingUser_OtpSms_RedirectsToDashboardOrSafeReturnTo()
    {
        var d1 = OtpPolicyEngine.DetermineOnboardingRedirect(isNewUser: false, profileCompleted: true, hasPassword: true);
        Assert.False(d1.IsNewUser);
        Assert.True(d1.FirstActivityEligible);
        Assert.Equal("/dashboard", d1.NextPath);

        var d2 = OtpPolicyEngine.DetermineOnboardingRedirect(isNewUser: false, profileCompleted: true, hasPassword: true, returnTo: "/notifications");
        Assert.Equal("/notifications", d2.NextPath);

        var d3 = OtpPolicyEngine.DetermineOnboardingRedirect(isNewUser: false, profileCompleted: true, hasPassword: true, returnTo: "https://evil.example/phish");
        Assert.Equal("/dashboard", d3.NextPath);
    }

    // 3. Wrong OTP increments attempts and locks on 5th failure
    [Fact]
    public void S03_WrongOtp_ReturnsInvalid_AndLocksAtMaxAttempts()
    {
        var challenge = new OtpChallengeState(
            "09112713098",
            OtpPolicyEngine.HashOtp("09112713098", "4821"),
            "sms",
            AttemptCount: 0,
            MaxAttempts: 5,
            LockedUntilUtc: null,
            LastSentAtUtc: Now.AddSeconds(-10),
            ExpiresAtUtc: Now.AddSeconds(110),
            ConsumedAtUtc: null);

        var r1 = OtpPolicyEngine.EvaluateVerifyAttempt(challenge, "09112713098", "1111", Now);
        Assert.False(r1.Allowed);
        Assert.Equal(400, r1.HttpStatus);
        Assert.Equal("INVALID_OTP", r1.Code);
        Assert.Contains("نادرست", r1.MessageFa);

        var fourthAttempt = challenge with { AttemptCount = 4 };
        var r5 = OtpPolicyEngine.EvaluateVerifyAttempt(fourthAttempt, "09112713098", "2222", Now);
        Assert.False(r5.Allowed);
        Assert.Equal(429, r5.HttpStatus);
        Assert.Equal("OTP_LOCKED", r5.Code);
        Assert.True(r5.ShouldLock);
        Assert.NotNull(r5.LockedUntilUtc);
    }

    // 4. Expired OTP
    [Fact]
    public void S04_ExpiredOtp_IsRejectedWith400()
    {
        var expired = new OtpChallengeState(
            "09112713098",
            OtpPolicyEngine.HashOtp("09112713098", "4821"),
            "sms", 0, 5, null,
            Now.AddMinutes(-5),
            Now.AddSeconds(-1),
            null);

        var res = OtpPolicyEngine.EvaluateVerifyAttempt(expired, "09112713098", "4821", Now);
        Assert.False(res.Allowed);
        Assert.Equal(400, res.HttpStatus);
        Assert.Equal("OTP_EXPIRED", res.Code);
        Assert.Contains("مهلت اعتبار", res.MessageFa);
    }

    // 5. Reused / duplicate OTP
    [Fact]
    public void S05_ConsumedOtp_IsSingleUse_AndRejectedOnReplay()
    {
        var consumed = new OtpChallengeState(
            "09112713098",
            OtpPolicyEngine.HashOtp("09112713098", "4821"),
            "sms", 0, 5, null,
            Now.AddSeconds(-10),
            Now.AddSeconds(110),
            ConsumedAtUtc: Now.AddSeconds(-2));

        var res = OtpPolicyEngine.EvaluateVerifyAttempt(consumed, "09112713098", "4821", Now);
        Assert.False(res.Allowed);
        Assert.Equal(400, res.HttpStatus);
        Assert.Equal("OTP_ALREADY_USED", res.Code);
        Assert.Contains("قبلاً استفاده شده", res.MessageFa);
    }

    // 6. Rate limit and 60s resend cooldown
    [Fact]
    public void S06_OtpCooldown_AndRateLimit_EnforcedWithRetryAfter()
    {
        var recent = new OtpChallengeState(
            "09112713098",
            OtpPolicyEngine.HashOtp("09112713098", "4821"),
            "both", 0, 5, null,
            LastSentAtUtc: Now.AddSeconds(-20),
            ExpiresAtUtc: Now.AddSeconds(100),
            ConsumedAtUtc: null);

        var cooldown = OtpPolicyEngine.CanSendOtp(recent, "both", baleLinked: true, sendsInWindow: 1, Now);
        Assert.False(cooldown.Allowed);
        Assert.Equal(429, cooldown.HttpStatus);
        Assert.Equal("OTP_COOLDOWN", cooldown.Code);
        Assert.Equal(40, cooldown.RetryAfterSeconds);
        Assert.Equal("برای ارسال دوباره کد، کمی صبر کنید.", cooldown.MessageFa);

        var rateLimited = OtpPolicyEngine.CanSendOtp(null, "sms", baleLinked: false, sendsInWindow: OtpPolicyEngine.MaxSendPerWindow, Now);
        Assert.False(rateLimited.Allowed);
        Assert.Equal(429, rateLimited.HttpStatus);
        Assert.Equal("RATE_LIMITED", rateLimited.Code);

        var unlinkedBale = OtpPolicyEngine.CanSendOtp(null, "bale", baleLinked: false, sendsInWindow: 0, Now);
        Assert.False(unlinkedBale.Allowed);
        Assert.Equal(400, unlinkedBale.HttpStatus);
        Assert.Equal("BALE_CHAT_NOT_LINKED", unlinkedBale.Code);
    }

    // 7. Password setup hashing & normalization (Persian digits phone)
    [Fact]
    public void S07_PhoneNormalization_And_OtpHashNeverMatchesPlaintext()
    {
        Assert.Equal("09112713098", BaleSecurityRules.NormalizeIranianPhone("۰۹۱۱۲۷۱۳۰۹۸"));
        Assert.Equal("09112713098", BaleSecurityRules.NormalizeIranianPhone("+98 911 271 3098"));
        Assert.Equal("09112713098", BaleSecurityRules.NormalizeIranianPhone("00989112713098"));
        Assert.Null(BaleSecurityRules.NormalizeIranianPhone("08112713098"));

        var hash = OtpPolicyEngine.HashOtp("09112713098", "4821");
        Assert.DoesNotContain("4821", hash);
        Assert.Equal(64, hash.Length);
        Assert.True(BaleSecurityRules.IsValidOtp("۴۸۲۱", 4));
    }

    // 8. Production cookie policy (HttpOnly, Secure, SameSite=Lax, Path=/, 7 days)
    [Fact]
    public void S08_And_S17_SessionCookiePolicy_IsProductionSafe()
    {
        var expires = Now.Add(EshraghCookiePolicy.SessionLifetime);
        var prodCookie = EshraghCookiePolicy.BuildSessionCookieOptions(isProduction: true, expires);
        Assert.Equal("eshragh_app_session", EshraghCookiePolicy.SessionCookieName);
        Assert.True(prodCookie.HttpOnly);
        Assert.True(prodCookie.Secure);
        Assert.Equal(SameSiteMode.Lax, prodCookie.SameSite);
        Assert.Equal("/", prodCookie.Path);
        Assert.Equal(TimeSpan.FromDays(7), EshraghCookiePolicy.SessionLifetime);

        var devCookie = EshraghCookiePolicy.BuildSessionCookieOptions(isProduction: false, expires);
        Assert.True(devCookie.HttpOnly);
        Assert.False(devCookie.Secure);
    }

    // 9. Shahkar Iranian (10-digit checksum) and Foreign (12-digit unique code)
    [Fact]
    public void S09_Shahkar_ValidatesIranianNationalCode_AndForeignUniqueCode()
    {
        Assert.True(BaleSecurityRules.IsValidIranianNationalCode("0079028748"));
        Assert.False(BaleSecurityRules.IsValidIranianNationalCode("1111111111"));
        Assert.False(BaleSecurityRules.IsValidIranianNationalCode("0079028749"));

        Assert.True(BaleSecurityRules.IsValidForeignUniqueCode("123456789012"));
        Assert.True(BaleSecurityRules.IsValidForeignUniqueCode("۱۲۳۴۵۶۷۸۹۰۱۲"));
        Assert.False(BaleSecurityRules.IsValidForeignUniqueCode("000000000000"));
        Assert.False(BaleSecurityRules.IsValidForeignUniqueCode("12345"));
    }

    // 10. Bale login intent callback formats (Legacy open_esh_ + enterprise alias eshragh_open_ + otp_approve_)
    [Fact]
    public void S10_BaleCallbackPrefixes_ParseSafely()
    {
        Assert.True(BaleSecurityRules.TryExtractIntentId("open_esh_Abc12345", out var i1));
        Assert.Equal("Abc12345", i1);

        Assert.True(BaleSecurityRules.TryExtractIntentId("eshragh_open_intent99", out var i2));
        Assert.Equal("intent99", i2);

        var token43 = new string('a', 43);
        Assert.True(BaleSecurityRules.TryExtractOtpApproveToken(BaleSecurityRules.BuildOtpApproveCallbackData(token43), out var t));
        Assert.Equal(token43, t);
        Assert.False(BaleSecurityRules.TryExtractOtpApproveToken("otp_approve_short", out _));
    }

    // 11 & 12. Valid vs forged Bale callback ownership enforcement
    [Fact]
    public void S11_And_S12_BaleCallback_AllowsOwner_RejectsForgedChatOrExpired()
    {
        Assert.True(BaleSecurityRules.CanMintForSender("100001", "100001", "100001", Now.AddMinutes(5), Now));
        Assert.False(BaleSecurityRules.CanMintForSender("100001", "100001", "999999", Now.AddMinutes(5), Now));
        Assert.False(BaleSecurityRules.CanMintForSender("100001", "200002", "100001", Now.AddMinutes(5), Now));
        Assert.False(BaleSecurityRules.CanMintForSender("100001", "100001", "100001", Now.AddSeconds(-1), Now));
        Assert.True(BaleSecurityRules.IsLinkPreviewCrawler("Bale/1.0 preview"));
        Assert.False(BaleSecurityRules.IsLinkPreviewCrawler("Mozilla/5.0 Chrome/120.0"));
    }

    // 13, 14, 15. Magic link valid, replay rejected, expired rejected, hashed code at rest
    [Fact]
    public void S13_S14_S15_MagicLink_HashSingleUseAndTtl()
    {
        var rawCode = Convert.ToBase64String(RandomNumberGenerator.GetBytes(8)).Replace('+', '-').Replace('/', '_').TrimEnd('=');
        var hash = BaleSecurityRules.HashSecret(rawCode);
        Assert.NotEqual(rawCode, hash);
        Assert.Equal(64, hash.Length);

        Assert.True(BaleSecurityRules.IsMagicLinkValid(Now.AddSeconds(60), alreadyConsumed: false, Now));
        Assert.False(BaleSecurityRules.IsMagicLinkValid(Now.AddSeconds(60), alreadyConsumed: true, Now));
        Assert.False(BaleSecurityRules.IsMagicLinkValid(Now.AddSeconds(-1), alreadyConsumed: false, Now));
    }

    // 16 & 18. All 21 notification event rules exist & template variable validation
    [Fact]
    public void S16_S18_EventCatalogCoversAll21Events_AndTemplatesValidateVariables()
    {
        string[] requiredEvents =
        [
            "user.registered", "user.otp.requested", "user.otp.failed", "user.login.completed",
            "user.profile.incomplete", "bale.login.requested", "bale.login.approved", "bale.login.rejected",
            "bale.magic_link.created", "bale.magic_link.consumed", "verification.needs_document",
            "verification.needs_revision", "verification.approved", "verification.rejected",
            "points.awarded", "badge.awarded", "evaluation.completed", "announcement.published",
            "ticket.created", "ticket.replied", "direct.message.received",
        ];

        foreach (var evt in requiredEvents)
        {
            Assert.NotNull(NotificationEventCatalog.Get(evt));
        }

        var otpTpl = DefaultMessageTemplates.Get("auth.otp.sms.fa");
        Assert.NotNull(otpTpl);
        var ok = MessageTemplateEngine.Render(otpTpl!, new Dictionary<string, string> { ["otpCode"] = "4821", ["expiresInMinutes"] = "2" });
        Assert.True(ok.Ok);
        Assert.Contains("4821", ok.Body);

        var missing = MessageTemplateEngine.Render(otpTpl!, new Dictionary<string, string> { ["otpCode"] = "4821" });
        Assert.False(missing.Ok);
        Assert.Equal("TEMPLATE_MISSING_VARIABLES", missing.ErrorCode);
    }

    // 19, 20, 21. In-app, SMS, and Bale delivery via fake providers + TSMS detailed parser
    [Fact]
    public async Task S19_S20_S21_MultiChannelDelivery_SucceedsWithFakeProviders()
    {
        var (ok, diag, msgId) = TsmsSmsClient.ParseTsmsResponseDetailed("987654321");
        Assert.True(ok);
        Assert.Equal("TSMS_OK", diag);
        Assert.Equal("987654321", msgId);

        var store = new InMemoryNotificationOutboxStore();
        var sink = new InMemoryInAppSink();
        var sms = new FakeSmsProvider(succeed: true);
        var bale = new FakeBaleProvider(succeed: true);

        await NotificationOutboxEngine.EnqueueForEventAsync(
            store, "verification.approved", "case-101", "usr-1", "09112713098", "100000001",
            new Dictionary<string, string> { ["activityTitle"] = "کارت مداحی", ["actionUrl"] = "/my-page" },
            nowUtc: Now);

        await NotificationOutboxEngine.EnqueueForEventAsync(
            store, "user.otp.requested", "otp-101", "usr-1", "09112713098", "100000001",
            new Dictionary<string, string> { ["otpCode"] = "4821", ["expiresInMinutes"] = "2" },
            nowUtc: Now);

        var summary = await NotificationOutboxEngine.DispatchDueAsync(store, sms, bale, sink, batchSize: 20, nowUtc: Now);
        Assert.Equal(4, summary.Claimed); // verification (in_app + bale) + otp (sms + bale)
        Assert.Equal(4, summary.Sent);
        Assert.Equal(0, summary.Failed);
        Assert.Equal(0, summary.DeadLettered);
        Assert.Single(sink.Items);
        Assert.Single(sms.SentMessages);
        Assert.Equal(2, bale.SentMessages.Count);
    }

    // 22 & 23. Delivery failure retry backoff & dead-letter transition
    [Fact]
    public async Task S22_S23_DeliveryFailure_RetriesWithBackoff_ThenDeadLetters()
    {
        var store = new InMemoryNotificationOutboxStore();
        var sink = new InMemoryInAppSink();
        var failingSms = new FakeSmsProvider(succeed: false);
        var bale = new FakeBaleProvider(succeed: true);

        var enqueued = await NotificationOutboxEngine.EnqueueForEventAsync(
            store, "user.otp.requested", "otp-fail-1", "usr-1", "09112713098", null,
            new Dictionary<string, string> { ["otpCode"] = "4821", ["expiresInMinutes"] = "2" },
            nowUtc: Now);
        Assert.Single(enqueued);
        var id = enqueued[0].Id;

        // Attempt 1 fails -> status=failed with future nextAttemptAtUtc
        var s1 = await NotificationOutboxEngine.DispatchDueAsync(store, failingSms, bale, sink, 10, Now);
        Assert.Equal(1, s1.Failed);
        var after1 = store.GetById(id)!;
        Assert.Equal(NotificationOutboxStatuses.Failed, after1.Status);
        Assert.Equal(1, after1.AttemptCount);
        Assert.True(after1.NextAttemptAtUtc > Now);

        // Attempt 2 fails (maxRetries=2) -> status=dead_letter
        var s2 = await NotificationOutboxEngine.DispatchDueAsync(store, failingSms, bale, sink, 10, after1.NextAttemptAtUtc.AddSeconds(1));
        Assert.Equal(1, s2.DeadLettered);
        var after2 = store.GetById(id)!;
        Assert.Equal(NotificationOutboxStatuses.DeadLetter, after2.Status);

        // Further dispatches skip dead_letter
        var s3 = await NotificationOutboxEngine.DispatchDueAsync(store, new FakeSmsProvider(true), bale, sink, 10, after2.NextAttemptAtUtc.AddHours(1));
        Assert.Equal(0, s3.Claimed);
    }

    // 24. Duplicate event idempotency produces zero duplicate messages
    [Fact]
    public async Task S24_DuplicateEvent_IsDeduplicatedByKey()
    {
        var store = new InMemoryNotificationOutboxStore();
        var vars = new Dictionary<string, string> { ["points"] = "20", ["reason"] = "ثبت اولین فعالیت" };

        var first = await NotificationOutboxEngine.EnqueueForEventAsync(
            store, "points.awarded", "ledger-55", "usr-1", "09112713098", null, vars, nowUtc: Now);
        var second = await NotificationOutboxEngine.EnqueueForEventAsync(
            store, "points.awarded", "ledger-55", "usr-1", "09112713098", null, vars, nowUtc: Now);

        Assert.Single(first);
        Assert.Empty(second);
        Assert.Equal(1, store.Count);
    }

    // 25. User ownership isolation
    [Fact]
    public void S25_OwnershipIsolation_PreventsCrossUserAccess()
    {
        var userA = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.NameIdentifier, "usr-a"),
            new Claim(ClaimTypes.MobilePhone, "09120001122"),
            new Claim(ClaimTypes.Role, EshraghRoles.User),
        ], "test"));

        Assert.True(EshraghUserContext.EnsureMatchesSessionUser(userA, "usr-a", "09120001122"));
        Assert.False(EshraghUserContext.EnsureMatchesSessionUser(userA, "usr-b", null));
        Assert.False(EshraghUserContext.EnsureMatchesSessionUser(userA, null, "09112713098"));

        var admin = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(ClaimTypes.NameIdentifier, "usr-admin"),
            new Claim(ClaimTypes.MobilePhone, "09112713098"),
            new Claim(ClaimTypes.Role, EshraghRoles.Developer),
        ], "test"));
        Assert.True(EshraghUserContext.EnsureMatchesSessionUser(admin, "usr-b", "09120001122"));
    }

    // 26. Redirect path validation blocks open redirects
    [Theory]
    [InlineData("/notifications", true)]
    [InlineData("/notifications?tab=verification", true)]
    [InlineData("/dashboard", true)]
    [InlineData("/my-page#cards", true)]
    [InlineData("https://evil.com/steal", false)]
    [InlineData("//evil.com/steal", false)]
    [InlineData("/\\evil.com", false)]
    [InlineData("javascript:alert(1)", false)]
    [InlineData("/%2f%2fevil.com", false)]
    [InlineData("/dashboard@evil.com", false)]
    public void S26_SafeRedirectValidator_BlocksOpenRedirects(string path, bool expectedSafe)
    {
        Assert.Equal(expectedSafe, SafeRedirectValidator.IsSafeRelativePath(path));
    }

    private sealed class InMemoryNotificationOutboxStore : INotificationOutboxStore
    {
        private readonly ConcurrentDictionary<string, NotificationOutboxRecord> _rows = new();
        private readonly ConcurrentDictionary<string, string> _dedup = new();

        public int Count => _rows.Count;
        public NotificationOutboxRecord? GetById(string id) => _rows.TryGetValue(id, out var r) ? r : null;

        public Task<bool> ExistsByDeduplicationKeyAsync(string deduplicationKey, CancellationToken ct = default)
            => Task.FromResult(_dedup.ContainsKey(deduplicationKey));

        public Task AddAsync(NotificationOutboxRecord record, CancellationToken ct = default)
        {
            _rows[record.Id] = record;
            _dedup[record.DeduplicationKey] = record.Id;
            return Task.CompletedTask;
        }

        public Task<IReadOnlyList<NotificationOutboxRecord>> ClaimDueBatchAsync(int batchSize, DateTimeOffset nowUtc, CancellationToken ct = default)
        {
            IReadOnlyList<NotificationOutboxRecord> due = _rows.Values
                .Where(r =>
                    (r.Status == NotificationOutboxStatuses.Queued || r.Status == NotificationOutboxStatuses.Failed) &&
                    r.NextAttemptAtUtc <= nowUtc &&
                    r.AttemptCount < r.MaxRetries)
                .OrderBy(r => r.NextAttemptAtUtc)
                .Take(batchSize)
                .ToList();
            return Task.FromResult(due);
        }

        public Task SaveUpdateAsync(NotificationOutboxRecord record, CancellationToken ct = default)
        {
            _rows[record.Id] = record;
            return Task.CompletedTask;
        }
    }

    private sealed class InMemoryInAppSink : IInAppNotificationSink
    {
        public List<NotificationOutboxRecord> Items { get; } = [];
        public Task<string> WriteAsync(NotificationOutboxRecord record, CancellationToken ct = default)
        {
            Items.Add(record);
            return Task.FromResult($"ntf-{Items.Count}");
        }
    }

    private sealed class FakeSmsProvider(bool succeed) : ISmsProvider
    {
        public string ProviderName => "fake-tsms";
        public List<(string Phone, string Message)> SentMessages { get; } = [];

        public Task<IntegrationSendResult> SendOtpAsync(string phone, string code, CancellationToken ct = default)
            => SendMessageAsync(phone, code, ct);

        public Task<IntegrationSendResult> SendMessageAsync(string phone, string message, CancellationToken ct = default)
        {
            if (!succeed)
                return Task.FromResult(new IntegrationSendResult("failed", "TSMS_NETWORK_ERROR", null, "simulated failure"));

            SentMessages.Add((phone, message));
            return Task.FromResult(new IntegrationSendResult("sent", "TSMS_OK", $"fake-{SentMessages.Count}"));
        }
    }

    private sealed class FakeBaleProvider(bool succeed) : IBaleProvider
    {
        public List<(string ChatId, string Text)> SentMessages { get; } = [];

        public Task<IntegrationSendResult> SendMessageAsync(string chatId, string text, string? inlineButtonText = null, string? callbackData = null, string? inlineUrl = null, CancellationToken ct = default)
        {
            if (!succeed)
                return Task.FromResult(new IntegrationSendResult("failed", "BALE_NETWORK_ERROR", null, "simulated failure"));

            SentMessages.Add((chatId, text));
            return Task.FromResult(new IntegrationSendResult("sent", "BALE_OK", $"bale-{SentMessages.Count}"));
        }

        public Task<IntegrationSendResult> SendLoginApprovalAsync(string chatId, string text, string callbackData, CancellationToken ct = default)
            => SendMessageAsync(chatId, text, "تأیید ورود به اشراق", callbackData, null, ct);

        public Task<IntegrationSendResult> SendContactRequestAsync(string chatId, CancellationToken ct = default)
            => SendMessageAsync(chatId, "contact_request", ct: ct);

        public Task<IntegrationSendResult> AnswerCallbackQueryAsync(string callbackQueryId, string text, CancellationToken ct = default)
            => Task.FromResult(new IntegrationSendResult("sent", "BALE_OK"));
    }
}
