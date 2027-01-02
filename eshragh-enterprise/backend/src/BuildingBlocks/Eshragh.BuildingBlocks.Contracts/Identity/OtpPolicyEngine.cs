namespace Eshragh.BuildingBlocks.Contracts.Identity;

public static class SmsDeliveryStatuses
{
    public const string Queued = "queued";
    public const string Sending = "sending";
    public const string Sent = "sent";
    public const string Delivered = "delivered";
    public const string Failed = "failed";
    public const string Expired = "expired";
}

public sealed record OtpPolicyDecision(
    bool Allowed,
    int HttpStatus,
    string Code,
    string MessageFa,
    int RetryAfterSeconds = 0,
    bool ShouldLock = false,
    DateTimeOffset? LockedUntilUtc = null);

public sealed record OtpChallengeState(
    string Phone,
    string CodeHash,
    string Channel,
    int AttemptCount,
    int MaxAttempts,
    DateTimeOffset? LockedUntilUtc,
    DateTimeOffset LastSentAtUtc,
    DateTimeOffset ExpiresAtUtc,
    DateTimeOffset? ConsumedAtUtc);

public sealed record OnboardingRedirectDecision(
    bool IsNewUser,
    bool ProfileCompleted,
    bool HasPassword,
    bool NeedsSecuritySetup,
    bool FirstActivityEligible,
    string NextPath);

/// <summary>
/// Legacy-parity OTP rules matching server/auth/otp-router.ts and server/sms/tsms.ts.
/// </summary>
public static class OtpPolicyEngine
{
    public const int OtpDigits = 4;
    public const int OtpLifetimeSeconds = 120;
    public const int ResendCooldownSeconds = 60;
    public const int MaxVerifyAttempts = 5;
    public const int LockoutMinutes = 15;
    public const int MaxSendPerWindow = 5;
    public const int RateLimitWindowMinutes = 15;
    public const int PasswordMaxAttempts = 8;
    public const int PasswordRateLimitWindowMinutes = 15;

    public static string HashOtp(string phone, string code)
        => BaleSecurityRules.HashSecret($"{phone.Trim()}:{BaleSecurityRules.NormalizeDigits(code).Trim()}");

    public static OtpPolicyDecision CanSendOtp(
        OtpChallengeState? existing,
        string? channel,
        bool baleLinked,
        int sendsInWindow,
        DateTimeOffset nowUtc)
    {
        var normalizedChannel = (channel ?? "both").Trim().ToLowerInvariant();
        if (normalizedChannel is not ("sms" or "bale" or "both"))
        {
            return new OtpPolicyDecision(
                Allowed: false,
                HttpStatus: 400,
                Code: "VALIDATION_ERROR",
                MessageFa: "کانال ارسال کد تأیید معتبر نیست.");
        }

        if (normalizedChannel == "bale" && !baleLinked)
        {
            return new OtpPolicyDecision(
                Allowed: false,
                HttpStatus: 400,
                Code: "BALE_CHAT_NOT_LINKED",
                MessageFa: "حساب بله شما هنوز به این شماره متصل نشده است. ابتدا ربات بله را راه‌اندازی کنید.");
        }

        if (existing?.LockedUntilUtc is { } lockedUntil && lockedUntil > nowUtc)
        {
            var wait = Math.Max(1, (int)Math.Ceiling((lockedUntil - nowUtc).TotalSeconds));
            return new OtpPolicyDecision(
                Allowed: false,
                HttpStatus: 429,
                Code: "OTP_LOCKED",
                MessageFa: "به دلیل تلاش‌های ناموفق مکرر، درخواست کد موقتاً قفل شده است.",
                RetryAfterSeconds: wait);
        }

        if (sendsInWindow >= MaxSendPerWindow)
        {
            return new OtpPolicyDecision(
                Allowed: false,
                HttpStatus: 429,
                Code: "RATE_LIMITED",
                MessageFa: "تعداد درخواست ارسال کد بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید.",
                RetryAfterSeconds: RateLimitWindowMinutes * 60);
        }

        if (existing is not null)
        {
            var elapsed = (nowUtc - existing.LastSentAtUtc).TotalSeconds;
            if (elapsed >= 0 && elapsed < ResendCooldownSeconds)
            {
                var retryAfter = Math.Max(1, (int)Math.Ceiling(ResendCooldownSeconds - elapsed));
                return new OtpPolicyDecision(
                    Allowed: false,
                    HttpStatus: 429,
                    Code: "OTP_COOLDOWN",
                    MessageFa: "برای ارسال دوباره کد، کمی صبر کنید.",
                    RetryAfterSeconds: retryAfter);
            }
        }

        return new OtpPolicyDecision(true, 200, "OK", "درخواست مجاز است.");
    }

    public static OtpPolicyDecision EvaluateVerifyAttempt(
        OtpChallengeState? challenge,
        string phone,
        string? rawCode,
        DateTimeOffset nowUtc)
    {
        var normalizedCode = BaleSecurityRules.NormalizeDigits(rawCode).Trim();
        if (!BaleSecurityRules.IsValidOtp(normalizedCode, OtpDigits))
        {
            return new OtpPolicyDecision(
                Allowed: false,
                HttpStatus: 400,
                Code: "VALIDATION_ERROR",
                MessageFa: "کد تأیید باید دقیقاً ۴ رقم باشد.");
        }

        if (challenge is null)
        {
            return new OtpPolicyDecision(
                Allowed: false,
                HttpStatus: 400,
                Code: "OTP_EXPIRED",
                MessageFa: "کد تأیید اشتباه یا منقضی است.");
        }

        if (challenge.LockedUntilUtc is { } lockedUntil && lockedUntil > nowUtc)
        {
            var wait = Math.Max(1, (int)Math.Ceiling((lockedUntil - nowUtc).TotalSeconds));
            return new OtpPolicyDecision(
                Allowed: false,
                HttpStatus: 429,
                Code: "OTP_LOCKED",
                MessageFa: "به دلیل تلاش‌های ناموفق مکرر، ورود با کد موقتاً قفل شده است.",
                RetryAfterSeconds: wait);
        }

        if (challenge.ConsumedAtUtc is not null)
        {
            return new OtpPolicyDecision(
                Allowed: false,
                HttpStatus: 400,
                Code: "OTP_ALREADY_USED",
                MessageFa: "این کد تأیید قبلاً استفاده شده است؛ کد جدید درخواست کنید.");
        }

        if (challenge.ExpiresAtUtc < nowUtc)
        {
            return new OtpPolicyDecision(
                Allowed: false,
                HttpStatus: 400,
                Code: "OTP_EXPIRED",
                MessageFa: "مهلت اعتبار کد تأیید به پایان رسیده است؛ دوباره درخواست دهید.");
        }

        var expectedHash = challenge.CodeHash;
        var providedHash = HashOtp(phone, normalizedCode);
        if (!BaleSecurityRules.FixedTimeEquals(expectedHash, providedHash))
        {
            var nextAttempts = challenge.AttemptCount + 1;
            var maxAttempts = challenge.MaxAttempts > 0 ? challenge.MaxAttempts : MaxVerifyAttempts;
            if (nextAttempts >= maxAttempts)
            {
                var lockUntil = nowUtc.AddMinutes(LockoutMinutes);
                return new OtpPolicyDecision(
                    Allowed: false,
                    HttpStatus: 429,
                    Code: "OTP_LOCKED",
                    MessageFa: "تعداد تلاش‌های اشتباه به سقف مجاز رسید؛ حساب به مدت ۱۵ دقیقه قفل شد.",
                    RetryAfterSeconds: LockoutMinutes * 60,
                    ShouldLock: true,
                    LockedUntilUtc: lockUntil);
            }

            return new OtpPolicyDecision(
                Allowed: false,
                HttpStatus: 400,
                Code: "INVALID_OTP",
                MessageFa: $"کد تأیید نادرست است. ({maxAttempts - nextAttempts} تلاش باقی مانده)");
        }

        return new OtpPolicyDecision(true, 200, "OK", "کد تأیید معتبر است.");
    }

    public static OnboardingRedirectDecision DetermineOnboardingRedirect(
        bool isNewUser,
        bool profileCompleted,
        bool hasPassword,
        string? returnTo = null)
    {
        var needsSecuritySetup = !hasPassword;
        var firstActivityEligible = profileCompleted;

        string nextPath;
        if (!profileCompleted)
            nextPath = "/profile-completion";
        else if (needsSecuritySetup)
            nextPath = "/security-setup";
        else if (SafeRedirectValidator.IsSafeRelativePath(returnTo))
            nextPath = returnTo!.Trim();
        else
            nextPath = "/dashboard";

        return new OnboardingRedirectDecision(
            IsNewUser: isNewUser,
            ProfileCompleted: profileCompleted,
            HasPassword: hasPassword,
            NeedsSecuritySetup: needsSecuritySetup,
            FirstActivityEligible: firstActivityEligible,
            NextPath: nextPath);
    }
}
