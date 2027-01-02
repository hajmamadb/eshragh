namespace Eshragh.BuildingBlocks.Contracts.Notifications;

public static class NotificationOutboxStatuses
{
    public const string Queued = "queued";
    public const string Sending = "sending";
    public const string Sent = "sent";
    public const string Delivered = "delivered";
    public const string Failed = "failed";
    public const string DeadLetter = "dead_letter";
    public const string Cancelled = "cancelled";
}

public static class NotificationChannels
{
    public const string InApp = "in_app";
    public const string Sms = "sms";
    public const string Bale = "bale";
}

public sealed record NotificationEventRule(
    string EventType,
    bool SendSms,
    bool SendBale,
    bool SendInApp,
    string Audience,
    int DelaySeconds,
    int MaxRetries,
    string? SmsTemplateCode,
    string? BaleTemplateCode,
    string? InAppTemplateCode,
    string ConditionDescription,
    string DefaultPriority,
    string Category,
    string DefaultActionUrl)
{
    public string BuildDeduplicationKey(string entityOrEventId, string channel)
        => $"{EventType}::{entityOrEventId}::{channel}";
}

/// <summary>
/// Standardized contract for all 21 auth, Bale, verification, gamification, and communications events.
/// </summary>
public static class NotificationEventCatalog
{
    public static readonly IReadOnlyList<NotificationEventRule> All =
    [
        new("user.registered", false, false, true, "کاربر جدید", 0, 3, null, null, "user.registered.fa", "اولین ثبت‌نام کاربر در سامانه", "normal", "system", "/profile-completion"),
        new("user.otp.requested", true, true, false, "کاربر متقاضی ورود", 0, 2, "auth.otp.sms.fa", "auth.otp.bale.fa", null, "ارسال کد تأیید ۴ رقمی بر اساس کانال انتخابی", "high", "auth", "/auth"),
        new("user.otp.failed", false, false, true, "مالک حساب", 0, 2, null, null, "user.otp.failed.fa", "ثبت تلاش ناموفق OTP", "high", "security", "/security-setup"),
        new("user.login.completed", false, false, true, "کاربر واردشده", 0, 2, null, null, "user.login.completed.fa", "اتمام موفق ورود", "low", "auth", "/dashboard"),
        new("user.profile.incomplete", false, false, true, "کاربر با پروفایل ناقص", 0, 2, null, null, "user.profile.incomplete.fa", "عدم تکمیل اطلاعات پایه پس از ورود", "normal", "system", "/profile-completion"),
        new("bale.login.requested", false, true, false, "مالک chat_id متصل", 0, 2, null, "bale.login.requested.fa", null, "وجود chat_id فعال هنگام درخواست OTP بله/both", "high", "bale", "/auth"),
        new("bale.login.approved", false, true, true, "مالک حساب بله", 0, 3, null, "bale.login.approved.fa", "bale.login.approved.fa", "تأیید callback از chat_id مالک حساب", "high", "bale", "/dashboard"),
        new("bale.login.rejected", false, true, false, "درخواست‌دهنده در بله", 0, 2, null, "bale.login.rejected.fa", null, "انقضا یا عدم تطابق مالکیت callback", "normal", "bale", "/auth"),
        new("bale.magic_link.created", false, true, false, "مالک chat_id متصل", 0, 2, null, "bale.magic-link.created.fa", null, "صدور لینک یک‌بارمصرف ۶۰ ثانیه‌ای", "high", "bale", "/notifications"),
        new("bale.magic_link.consumed", false, false, true, "کاربر واردشده", 0, 2, null, null, "bale.magic-link.consumed.fa", "مصرف موفق لینک یک‌بارمصرف بله", "normal", "bale", "/notifications"),
        new("verification.needs_document", false, true, true, "مالک فعالیت", 0, 4, null, "verification.needs-document.fa", "verification.needs-document.fa", "تصمیم کارشناس: نیازمند مدرک", "high", "verification", "/my-page"),
        new("verification.needs_revision", false, true, true, "مالک فعالیت", 0, 4, null, "verification.needs-revision.fa", "verification.needs-revision.fa", "تصمیم کارشناس: نیازمند اصلاح", "high", "verification", "/my-page"),
        new("verification.approved", false, true, true, "مالک فعالیت", 0, 4, null, "verification.approved.fa", "verification.approved.fa", "تأیید انسانی مؤلفه یا پرونده", "normal", "verification", "/my-page"),
        new("verification.rejected", false, true, true, "مالک فعالیت", 0, 4, null, "verification.rejected.fa", "verification.rejected.fa", "رد انسانی مؤلفه یا پرونده", "high", "verification", "/my-page"),
        new("points.awarded", false, false, true, "کاربر دریافت‌کننده امتیاز", 0, 3, null, null, "points.awarded.fa", "ثبت رویداد امتیاز جدید در دفتر کل", "normal", "points", "/points"),
        new("badge.awarded", false, true, true, "کاربر دریافت‌کننده نشان", 0, 3, null, "badge.awarded.fa", "badge.awarded.fa", "اعطای نشان تخصصی معتبر", "normal", "points", "/points"),
        new("evaluation.completed", false, true, true, "مالک فعالیت ارزیابی‌شده", 0, 3, null, "evaluation.completed.fa", "evaluation.completed.fa", "ثبت ارزیابی چهارشاخصه", "normal", "evaluation", "/points"),
        new("announcement.published", false, true, true, "مخاطبان اطلاعیه", 0, 4, null, "announcement.published.fa", "announcement.published.fa", "انتشار اطلاعیه؛ ارسال بله در صورت فعال بودن sendViaBale", "normal", "announcements", "/notifications"),
        new("ticket.created", false, false, true, "ثبت‌کننده تیکت", 0, 3, null, null, "ticket.created.fa", "ثبت موفق تیکت پشتیبانی", "normal", "support", "/notifications"),
        new("ticket.replied", false, true, true, "ثبت‌کننده تیکت", 0, 4, null, "ticket.replied.fa", "ticket.replied.fa", "پاسخ مدیر به تیکت پشتیبانی", "high", "support", "/notifications"),
        new("direct.message.received", false, false, true, "گیرنده پیام مستقیم", 0, 3, null, null, "direct.message.received.fa", "ارسال پیام جدید در دایرکت", "normal", "direct_message", "/direct"),
    ];

    private static readonly Dictionary<string, NotificationEventRule> ByEvent =
        All.ToDictionary(r => r.EventType, StringComparer.OrdinalIgnoreCase);

    public static NotificationEventRule? Get(string eventType)
    {
        if (string.IsNullOrWhiteSpace(eventType))
            return null;

        var key = eventType.Trim();
        if (ByEvent.TryGetValue(key, out var rule))
            return rule;

        // Map PascalCase domain event names to canonical dot-notation event types.
        return key switch
        {
            "UserRegistered" => ByEvent["user.registered"],
            "ProfileCompleted" => ByEvent["user.profile.incomplete"],
            "BaleLoginApproved" => ByEvent["bale.login.approved"],
            "BaleMagicLinkConsumed" => ByEvent["bale.magic_link.consumed"],
            "PerformanceEvaluated" => ByEvent["evaluation.completed"],
            "AnnouncementPublished" => ByEvent["announcement.published"],
            "SupportTicketCreated" => ByEvent["ticket.created"],
            "SupportTicketReplied" => ByEvent["ticket.replied"],
            "DirectMessageSent" => ByEvent["direct.message.received"],
            "PointsAwarded" => ByEvent["points.awarded"],
            "BadgeAwarded" => ByEvent["badge.awarded"],
            _ => null,
        };
    }
}
