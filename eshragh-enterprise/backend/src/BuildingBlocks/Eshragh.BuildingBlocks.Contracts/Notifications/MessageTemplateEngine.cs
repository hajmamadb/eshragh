using System.Text.RegularExpressions;

namespace Eshragh.BuildingBlocks.Contracts.Notifications;

public sealed record MessageTemplateDefinition(
    string Code,
    string Channel,
    string Language,
    string Title,
    string Body,
    IReadOnlyList<string> Variables,
    int Version,
    bool Enabled);

public sealed record RenderedMessageResult(
    bool Ok,
    string Title,
    string Body,
    string? ErrorCode = null,
    string? ErrorMessage = null);

/// <summary>
/// Externalized Persian message template catalog & renderer with strict {{variable}} validation.
/// Matches Legacy wording from server/bale/settings.ts, server/bale/router.ts, and server/sms/tsms.ts.
/// </summary>
public static partial class MessageTemplateEngine
{
    [GeneratedRegex(@"\{\{([A-Za-z0-9_]+)\}\}", RegexOptions.CultureInvariant)]
    private static partial Regex VariablePlaceholderRegex();

    public static RenderedMessageResult Render(
        MessageTemplateDefinition template,
        IReadOnlyDictionary<string, string>? variables = null)
    {
        if (!template.Enabled)
        {
            return new RenderedMessageResult(
                Ok: false,
                Title: string.Empty,
                Body: string.Empty,
                ErrorCode: "TEMPLATE_DISABLED",
                ErrorMessage: $"الگوی پیام «{template.Code}» غیرفعال است.");
        }

        var map = variables is null
            ? new Dictionary<string, string>(StringComparer.Ordinal)
            : new Dictionary<string, string>(variables, StringComparer.Ordinal);

        // Validate every declared required variable is supplied.
        var missing = new List<string>();
        foreach (var requiredVar in template.Variables)
        {
            if (!map.TryGetValue(requiredVar, out var value) || value is null)
                missing.Add(requiredVar);
        }

        // Also catch any undeclared {{placeholder}} present in title/body.
        foreach (Match match in VariablePlaceholderRegex().Matches($"{template.Title}\n{template.Body}"))
        {
            var key = match.Groups[1].Value;
            if (!map.TryGetValue(key, out var val) || val is null)
            {
                if (!missing.Contains(key, StringComparer.Ordinal))
                    missing.Add(key);
            }
        }

        if (missing.Count > 0)
        {
            return new RenderedMessageResult(
                Ok: false,
                Title: string.Empty,
                Body: string.Empty,
                ErrorCode: "TEMPLATE_MISSING_VARIABLES",
                ErrorMessage: $"متغیرهای الزامی الگو مقداردهی نشده‌اند: {string.Join(", ", missing)}");
        }

        var title = ReplaceVariables(template.Title, map);
        var body = ReplaceVariables(template.Body, map);
        return new RenderedMessageResult(Ok: true, Title: title, Body: body);
    }

    private static string ReplaceVariables(string input, IReadOnlyDictionary<string, string> variables)
        => VariablePlaceholderRegex().Replace(input, m =>
            variables.TryGetValue(m.Groups[1].Value, out var value) ? value : m.Value);
}

public static class DefaultMessageTemplates
{
    public static readonly IReadOnlyList<MessageTemplateDefinition> All =
    [
        new(
            Code: "auth.otp.sms.fa",
            Channel: "sms",
            Language: "fa",
            Title: "کد ورود به اشراق",
            Body: "کد ورود شما به اشراق:{{otpCode}}\nمدت اعتبار: {{expiresInMinutes}} دقیقه\nwww.masalname.ir",
            Variables: ["otpCode", "expiresInMinutes"],
            Version: 1,
            Enabled: true),
        new(
            Code: "auth.otp.bale.fa",
            Channel: "bale",
            Language: "fa",
            Title: "کد ورود در بله",
            Body: "کد ورود شما به اشراق:{{otpCode}}\nمدت اعتبار: {{expiresInMinutes}} دقیقه\nwww.masalname.ir",
            Variables: ["otpCode", "expiresInMinutes"],
            Version: 1,
            Enabled: true),
        new(
            Code: "bale.login.requested.fa",
            Channel: "bale",
            Language: "fa",
            Title: "درخواست تأیید ورود سریع در بله",
            Body: "کد ورود شما به اشراق:{{otpCode}}\nمدت اعتبار: {{expiresInMinutes}} دقیقه\nاگر این درخواست از طرف شماست، می‌توانید همین دکمه را بزنید تا بدون واردکردن کد وارد شوید.",
            Variables: ["otpCode", "expiresInMinutes"],
            Version: 1,
            Enabled: true),
        new(
            Code: "bale.login.approved.fa",
            Channel: "bale",
            Language: "fa",
            Title: "ورود با بله تأیید شد",
            Body: "{{userName}} عزیز، تأیید ورود به اشراق با موفقیت انجام شد. اگر صفحهٔ اشراق باز است، آن را باز نگه دارید تا ورود خودکار تکمیل شود.",
            Variables: ["userName"],
            Version: 1,
            Enabled: true),
        new(
            Code: "bale.login.rejected.fa",
            Channel: "bale",
            Language: "fa",
            Title: "ورود با بله رد شد",
            Body: "ورود به اشراق ممکن نشد: {{reason}}. به صفحهٔ ورود برگردید و دوباره درخواست دهید.",
            Variables: ["reason"],
            Version: 1,
            Enabled: true),
        new(
            Code: "bale.magic-link.created.fa",
            Channel: "bale",
            Language: "fa",
            Title: "لینک ورود یک‌بارمصرف اشراق",
            Body: "لینک یک‌بارمصرف و اختصاصی شما برای ورود بدون رمز (فقط برای ۱ بار باز کردن و تا {{expiresInSeconds}} ثانیه معتبر است — آن را برای دیگران نفرستید):\n{{actionUrl}}",
            Variables: ["actionUrl", "expiresInSeconds"],
            Version: 1,
            Enabled: true),
        new(
            Code: "bale.magic-link.consumed.fa",
            Channel: "in_app",
            Language: "fa",
            Title: "ورود امن از طریق لینک یک‌بارمصرف بله",
            Body: "{{userName}} عزیز، ورود یک‌بارمصرف شما از طریق بله با موفقیت ثبت شد.",
            Variables: ["userName"],
            Version: 1,
            Enabled: true),
        new(
            Code: "user.registered.fa",
            Channel: "in_app",
            Language: "fa",
            Title: "به سامانه اشراق خوش آمدید",
            Body: "{{userName}} عزیز، ثبت‌نام شما انجام شد. برای دریافت امتیاز تکمیل پروفایل و ثبت اولین فعالیت، اطلاعات پایه را کامل کنید.",
            Variables: ["userName"],
            Version: 1,
            Enabled: true),
        new(
            Code: "user.profile.incomplete.fa",
            Channel: "in_app",
            Language: "fa",
            Title: "تکمیل اطلاعات پروفایل کاربری",
            Body: "{{userName}} عزیز، لطفاً پروفایل خود را در {{actionUrl}} تکمیل کنید تا دسترسی کامل و امتیاز تکمیل پروفایل فعال شود.",
            Variables: ["userName", "actionUrl"],
            Version: 1,
            Enabled: true),
        new(
            Code: "user.login.completed.fa",
            Channel: "in_app",
            Language: "fa",
            Title: "ورود موفق به حساب کاربری",
            Body: "{{userName}} عزیز، ورود به حساب شما ثبت شد.",
            Variables: ["userName"],
            Version: 1,
            Enabled: true),
        new(
            Code: "user.otp.failed.fa",
            Channel: "in_app",
            Language: "fa",
            Title: "تلاش ناموفق ورود با کد تأیید",
            Body: "یک تلاش ناموفق برای ورود با کد تأیید ثبت شد. اگر این اقدام از طرف شما نبوده، رمز عبور خود را بررسی کنید.",
            Variables: [],
            Version: 1,
            Enabled: true),
        new(
            Code: "verification.needs-document.fa",
            Channel: "bale",
            Language: "fa",
            Title: "نیاز به بارگذاری مدرک تکمیلی",
            Body: "برای تکمیل احراز فعالیت «{{activityTitle}}» نیاز به بارگذاری مدرک جدید دارید. مسیر اقدام: {{actionUrl}}",
            Variables: ["activityTitle", "actionUrl"],
            Version: 1,
            Enabled: true),
        new(
            Code: "verification.needs-revision.fa",
            Channel: "bale",
            Language: "fa",
            Title: "نیاز به اصلاح اطلاعات فعالیت",
            Body: "بخشی از اطلاعات کارت فعالیت «{{activityTitle}}» نیازمند اصلاح است. مسیر اقدام: {{actionUrl}}",
            Variables: ["activityTitle", "actionUrl"],
            Version: 1,
            Enabled: true),
        new(
            Code: "verification.approved.fa",
            Channel: "bale",
            Language: "fa",
            Title: "تأیید احراز در سامانه اشراق",
            Body: "مؤلفه یا پرونده فعالیت «{{activityTitle}}» توسط کارشناس انسانی تأیید شد. جزئیات: {{actionUrl}}",
            Variables: ["activityTitle", "actionUrl"],
            Version: 1,
            Enabled: true),
        new(
            Code: "verification.rejected.fa",
            Channel: "bale",
            Language: "fa",
            Title: "نتیجه بررسی پرونده احراز",
            Body: "بخشی از فعالیت «{{activityTitle}}» در بررسی انسانی تأیید نشد. جزئیات: {{actionUrl}}",
            Variables: ["activityTitle", "actionUrl"],
            Version: 1,
            Enabled: true),
        new(
            Code: "points.awarded.fa",
            Channel: "in_app",
            Language: "fa",
            Title: "امتیاز جدید به کارنامه شما افزوده شد",
            Body: "+{{points}} امتیاز بابت «{{reason}}» در دفتر کل امتیازات شما ثبت شد.",
            Variables: ["points", "reason"],
            Version: 1,
            Enabled: true),
        new(
            Code: "badge.awarded.fa",
            Channel: "bale",
            Language: "fa",
            Title: "نشان تخصصی جدید دریافت کردید",
            Body: "تبریک! نشان «{{badgeTitle}}» به کارنامه شما در سامانه اشراق اضافه شد.",
            Variables: ["badgeTitle"],
            Version: 1,
            Enabled: true),
        new(
            Code: "evaluation.completed.fa",
            Channel: "bale",
            Language: "fa",
            Title: "ارزیابی عملکرد شما ثبت شد",
            Body: "نتیجه ارزیابی تخصصی شما ثبت شد: امتیاز {{score}} (سطح {{grade}}).",
            Variables: ["score", "grade"],
            Version: 1,
            Enabled: true),
        new(
            Code: "announcement.published.fa",
            Channel: "bale",
            Language: "fa",
            Title: "{{title}}",
            Body: "{{body}}\nمشاهده: {{actionUrl}}",
            Variables: ["title", "body", "actionUrl"],
            Version: 1,
            Enabled: true),
        new(
            Code: "ticket.created.fa",
            Channel: "in_app",
            Language: "fa",
            Title: "تیکت پشتیبانی ثبت شد",
            Body: "پیام شما با کد رهگیری {{trackingCode}} ثبت شد و در صف بررسی است.",
            Variables: ["trackingCode"],
            Version: 1,
            Enabled: true),
        new(
            Code: "ticket.replied.fa",
            Channel: "bale",
            Language: "fa",
            Title: "پاسخ جدید پشتیبانی اشراق",
            Body: "به تیکت {{trackingCode}} پاسخ داده شد: {{replySummary}}\nمشاهده: {{actionUrl}}",
            Variables: ["trackingCode", "replySummary", "actionUrl"],
            Version: 1,
            Enabled: true),
        new(
            Code: "direct.message.received.fa",
            Channel: "in_app",
            Language: "fa",
            Title: "پیام مستقیم جدید",
            Body: "{{senderName}}: {{messagePreview}}",
            Variables: ["senderName", "messagePreview"],
            Version: 1,
            Enabled: true),
    ];

    private static readonly Dictionary<string, MessageTemplateDefinition> ByCode =
        All.ToDictionary(t => t.Code, StringComparer.OrdinalIgnoreCase);

    public static MessageTemplateDefinition? Get(string code)
        => ByCode.TryGetValue((code ?? string.Empty).Trim(), out var def) ? def : null;
}
