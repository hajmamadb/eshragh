using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Eshragh.BuildingBlocks.Infrastructure.Integrations;

public sealed class IntegrationOptions
{
    public const string SectionName = "Integrations";

    // TSMS SMS OTP
    public string TsmsUsername { get; set; } = string.Empty;
    public string TsmsPassword { get; set; } = string.Empty;
    public string TsmsSender { get; set; } = string.Empty;
    public string WebOtpDomain { get; set; } = "masalname.ir";
    public bool EnableOutboundSms { get; set; }

    // Bale Bot
    public string BaleBotToken { get; set; } = string.Empty;
    public string BaleBotUsername { get; set; } = string.Empty;
    public string BaleWebhookSecret { get; set; } = string.Empty;
    public string OtpMessageTemplate { get; set; } = "کد ورود شما به اشراق:{otp}\nwww.masalname.ir";
    public bool EnableOutboundBale { get; set; }

    // OpenAI-compatible AI Pre-Review (ISMC / GapGPT / etc.)
    public string AiBaseUrl { get; set; } = string.Empty;
    public string AiApiKey { get; set; } = string.Empty;
    public string AiModel { get; set; } = "qwen38";
    public bool EnableAi { get; set; }

    public bool IsTsmsConfigured =>
        !string.IsNullOrWhiteSpace(TsmsUsername) &&
        !string.IsNullOrWhiteSpace(TsmsPassword) &&
        !string.IsNullOrWhiteSpace(TsmsSender);

    public bool IsBaleConfigured =>
        !string.IsNullOrWhiteSpace(BaleBotToken) &&
        Regex.IsMatch(BaleBotToken.Trim(), "^[A-Za-z0-9:_-]+$");

    public bool IsAiConfigured =>
        !string.IsNullOrWhiteSpace(AiBaseUrl) &&
        !string.IsNullOrWhiteSpace(AiApiKey) &&
        Uri.TryCreate(AiBaseUrl.Trim(), UriKind.Absolute, out _);
}

public static partial class PiiMasker
{
    [GeneratedRegex(@"(?<!\d)09\d{9}(?!\d)", RegexOptions.CultureInvariant)]
    private static partial Regex MobileRegex();

    [GeneratedRegex(@"\b\d{10}\b", RegexOptions.CultureInvariant)]
    private static partial Regex NationalIdRegex();

    [GeneratedRegex(@"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", RegexOptions.CultureInvariant)]
    private static partial Regex EmailRegex();

    public static string MaskSensitiveData(string? input) =>
        MaskSensitiveData(input, out _);

    public static string MaskSensitiveData(string? input, out bool redacted)
    {
        if (string.IsNullOrEmpty(input))
        {
            redacted = false;
            return string.Empty;
        }

        var result = MobileRegex().Replace(input, "[شماره-تماس-پوشانده-شد]");
        result = EmailRegex().Replace(result, "[ایمیل-پوشانده-شد]");
        result = NationalIdRegex().Replace(result, "[کد-ملی-پوشانده-شد]");
        redacted = !string.Equals(result, input, StringComparison.Ordinal);
        return result;
    }
}

public sealed record IntegrationSendResult(
    string Status,
    string DiagnosticCode,
    string? ProviderMessageId = null,
    string? FailureMessage = null);

public interface ISmsProvider
{
    string ProviderName { get; }
    Task<IntegrationSendResult> SendOtpAsync(string phone, string code, CancellationToken ct = default);
    Task<IntegrationSendResult> SendMessageAsync(string phone, string message, CancellationToken ct = default);
}

public interface IBaleProvider
{
    Task<IntegrationSendResult> SendMessageAsync(
        string chatId,
        string text,
        string? inlineButtonText = null,
        string? callbackData = null,
        string? inlineUrl = null,
        CancellationToken ct = default);

    Task<IntegrationSendResult> SendLoginApprovalAsync(
        string chatId,
        string text,
        string callbackData,
        CancellationToken ct = default);

    Task<IntegrationSendResult> SendContactRequestAsync(
        string chatId,
        CancellationToken ct = default);

    Task<IntegrationSendResult> AnswerCallbackQueryAsync(
        string callbackQueryId,
        string text,
        CancellationToken ct = default);
}

public sealed class TsmsSmsClient(IHttpClientFactory httpClientFactory, IntegrationOptions options) : ISmsProvider
{
    private const string TsmsSendUrl = "http://tsms.ir/url/tsmshttp.php";
    public string ProviderName => "tsms";

    public static string FormatWebOtpSms(string template, string code, string domain = "masalname.ir")
    {
        var baseTemplate = string.IsNullOrWhiteSpace(template)
            ? "کد ورود شما به اشراق:{otp}\nwww.masalname.ir"
            : template.Trim();

        var message = Regex.IsMatch(baseTemplate, @"\{otp\}", RegexOptions.IgnoreCase)
            ? Regex.Replace(baseTemplate, @"\{otp\}", code, RegexOptions.IgnoreCase)
            : $"{baseTemplate}\n{code}";

        if (!Regex.IsMatch(code, @"^\d{4,6}$"))
            return message;

        var trimmedDomain = (domain ?? "").Trim().ToLowerInvariant();
        if (!IsValidDomain(trimmedDomain))
            return message;

        var bindingLine = $"@{trimmedDomain} #{code}";
        if (message.TrimEnd().EndsWith(bindingLine, StringComparison.Ordinal))
            return message;

        return $"{message.TrimEnd()}\n\n{bindingLine}";
    }

    public static (bool Success, string DiagnosticCode) ParseTsmsResponse(string? raw)
    {
        var (ok, diag, _) = ParseTsmsResponseDetailed(raw);
        return (ok, diag);
    }

    public static (bool Success, string DiagnosticCode, string? ProviderMessageId) ParseTsmsResponseDetailed(string? raw)
    {
        var trimmed = (raw ?? string.Empty).Trim();
        if (string.IsNullOrEmpty(trimmed) || !Regex.IsMatch(trimmed, @"^-?\d+(?:[\s,;]+-?\d+)*$"))
            return (false, "TSMS_NON_NUMERIC_RESPONSE", null);

        var parts = Regex.Split(trimmed, @"[\s,;]+").Where(p => p.Length > 0).ToList();
        foreach (var part in parts)
        {
            if (!long.TryParse(part, out var num) || num <= 14)
                return (false, $"TSMS_CODE_{part}", null);
        }
        return (true, "TSMS_OK", parts[0]);
    }

    public async Task<IntegrationSendResult> SendOtpAsync(string phone, string code, CancellationToken ct = default)
    {
        var message = FormatWebOtpSms(options.OtpMessageTemplate, code, options.WebOtpDomain);
        return await SendMessageAsync(phone, message, ct);
    }

    public async Task<IntegrationSendResult> SendMessageAsync(string phone, string message, CancellationToken ct = default)
    {
        if (!options.IsTsmsConfigured || !options.EnableOutboundSms)
            return new IntegrationSendResult("simulated", "SIMULATED");

        var url = $"{TsmsSendUrl}?from={Uri.EscapeDataString(options.TsmsSender)}&to={Uri.EscapeDataString(phone)}&username={Uri.EscapeDataString(options.TsmsUsername)}&password={Uri.EscapeDataString(options.TsmsPassword)}&message={Uri.EscapeDataString(message)}";

        for (var attempt = 0; attempt < 2; attempt++)
        {
            try
            {
                var client = httpClientFactory.CreateClient("TsmsClient");
                using var resp = await client.GetAsync(url, ct);
                if (!resp.IsSuccessStatusCode)
                    return new IntegrationSendResult("failed", $"TSMS_HTTP_{(int)resp.StatusCode}", null, $"HTTP {(int)resp.StatusCode}");

                var raw = await resp.Content.ReadAsStringAsync(ct);
                var (ok, diag, providerId) = ParseTsmsResponseDetailed(raw);
                return new IntegrationSendResult(ok ? "sent" : "failed", diag, providerId, ok ? null : diag);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                if (attempt == 1)
                    return new IntegrationSendResult("failed", "TSMS_NETWORK_ERROR", null, "ارتباط با سرویس TSMS برقرار نشد.");
            }
        }
        return new IntegrationSendResult("failed", "TSMS_NETWORK_ERROR", null, "ارتباط با سرویس TSMS برقرار نشد.");
    }

    private static bool IsValidDomain(string domain)
    {
        if (domain.Length is < 3 or > 253) return false;
        var labels = domain.Split('.');
        return labels.Length >= 2 && labels.All(l =>
            l.Length is >= 1 and <= 63 &&
            Regex.IsMatch(l, @"^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$", RegexOptions.IgnoreCase));
    }
}

public sealed class BaleBotClient(IHttpClientFactory httpClientFactory, IntegrationOptions options) : IBaleProvider
{
    private const string BaleApiBaseUrl = "https://tapi.bale.ai";

    public async Task<IntegrationSendResult> SendLoginApprovalAsync(
        string chatId,
        string text,
        string callbackData,
        CancellationToken ct = default)
    {
        if (!Regex.IsMatch(callbackData ?? string.Empty, @"^otp_approve_[A-Za-z0-9_-]{43}$"))
            return new IntegrationSendResult("failed", "BALE_INVALID_CALLBACK_DATA", null, "شناسه تأیید ورود بله معتبر نیست.");

        return await SendMessageAsync(
            chatId,
            text,
            inlineButtonText: "تأیید ورود به اشراق",
            callbackData: callbackData,
            ct: ct);
    }

    public async Task<IntegrationSendResult> SendContactRequestAsync(
        string chatId,
        CancellationToken ct = default)
    {
        if (!options.IsBaleConfigured || !options.EnableOutboundBale)
            return new IntegrationSendResult("skipped", "BALE_DISABLED_OR_UNCONFIGURED");

        if (!Regex.IsMatch((chatId ?? "").Trim(), @"^\d+$"))
            return new IntegrationSendResult("failed", "BALE_INVALID_ARGUMENT");

        var payload = new Dictionary<string, object?>
        {
            ["chat_id"] = chatId.Trim(),
            ["text"] = "برای اتصال ربات و دریافت هم‌زمان کد ورود، شمارهٔ همراه خود را با دکمهٔ زیر ارسال کنید.",
            ["reply_markup"] = new
            {
                keyboard = new[]
                {
                    new[] { new { text = "اشتراک‌گذاری شمارهٔ همراه", request_contact = true } },
                },
            },
        };
        return await CallBaleApiAsync("sendMessage", payload, ct);
    }

    public async Task<IntegrationSendResult> SendMessageAsync(
        string chatId,
        string text,
        string? inlineButtonText = null,
        string? callbackData = null,
        string? inlineUrl = null,
        CancellationToken ct = default)
    {
        if (!options.IsBaleConfigured || !options.EnableOutboundBale)
            return new IntegrationSendResult("skipped", "BALE_DISABLED_OR_UNCONFIGURED");

        if (!Regex.IsMatch((chatId ?? "").Trim(), @"^\d+$") || string.IsNullOrWhiteSpace(text))
            return new IntegrationSendResult("failed", "BALE_INVALID_ARGUMENT");

        object? replyMarkup = null;
        if (!string.IsNullOrWhiteSpace(inlineButtonText))
        {
            if (!string.IsNullOrWhiteSpace(callbackData))
            {
                replyMarkup = new
                {
                    inline_keyboard = new[]
                    {
                        new[] { new { text = inlineButtonText.Trim(), callback_data = callbackData.Trim() } },
                    },
                };
            }
            else if (!string.IsNullOrWhiteSpace(inlineUrl) &&
                     Uri.TryCreate(inlineUrl.Trim(), UriKind.Absolute, out var uri) &&
                     (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps))
            {
                replyMarkup = new
                {
                    inline_keyboard = new[]
                    {
                        new[] { new { text = inlineButtonText.Trim(), url = uri.ToString() } },
                    },
                };
            }
        }

        var payload = new Dictionary<string, object?>
        {
            ["chat_id"] = (chatId ?? string.Empty).Trim(),
            ["text"] = text.Length > 4096 ? text[..4096] : text,
        };
        if (replyMarkup is not null)
            payload["reply_markup"] = replyMarkup;

        return await CallBaleApiAsync("sendMessage", payload, ct);
    }

    public async Task<IntegrationSendResult> AnswerCallbackQueryAsync(
        string callbackQueryId,
        string text,
        CancellationToken ct = default)
    {
        if (!options.IsBaleConfigured || !options.EnableOutboundBale)
            return new IntegrationSendResult("skipped", "BALE_DISABLED_OR_UNCONFIGURED");

        var payload = new
        {
            callback_query_id = callbackQueryId,
            text = text.Length > 200 ? text[..200] : text,
        };
        return await CallBaleApiAsync("answerCallbackQuery", payload, ct);
    }

    private async Task<IntegrationSendResult> CallBaleApiAsync(string method, object payload, CancellationToken ct)
    {
        try
        {
            var client = httpClientFactory.CreateClient("BaleClient");
            using var resp = await client.PostAsJsonAsync(
                $"{BaleApiBaseUrl}/bot{options.BaleBotToken.Trim()}/{method}",
                payload,
                ct);
            if (!resp.IsSuccessStatusCode)
                return new IntegrationSendResult("failed", $"BALE_HTTP_{(int)resp.StatusCode}");

            var body = await resp.Content.ReadAsStringAsync(ct);
            using var doc = JsonDocument.Parse(body);
            var ok = doc.RootElement.TryGetProperty("ok", out var okProp) && okProp.ValueKind == JsonValueKind.True;
            string? messageId = null;
            if (ok && doc.RootElement.TryGetProperty("result", out var resEl) &&
                resEl.ValueKind == JsonValueKind.Object &&
                resEl.TryGetProperty("message_id", out var midEl))
            {
                messageId = midEl.ToString();
            }
            return new IntegrationSendResult(ok ? "sent" : "failed", ok ? "BALE_OK" : "BALE_API_REJECTED", messageId, ok ? null : "BALE_API_REJECTED");
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            return new IntegrationSendResult("failed", "BALE_NETWORK_ERROR");
        }
    }
}

public sealed record CatalogCandidate(string Id, string Role, string Domain, string Specialty, string Skill, string RequiredDocs);

public sealed record MatchedSkillSuggestion(string SkillId, string Role, string Skill, int ConfidencePct, string Reason);

public sealed record PreReviewResult(
    string ProposedStatus,
    bool CanAutoApprove,
    int AiConfidence,
    bool PiiMasked,
    string MaskedSummary,
    IReadOnlyList<MatchedSkillSuggestion> MatchedSkills,
    IReadOnlyList<string> EvidenceGaps,
    string Provider);

public sealed class AiPreReviewClient(IHttpClientFactory httpClientFactory, IntegrationOptions options)
{
    public const int MaxUnverifiedConfidence = 88;
    public const string ForcedProposedStatus = "pending_human_review";

    public async Task<PreReviewResult> PreReviewAsync(
        string title,
        string summary,
        IReadOnlyList<string> links,
        IReadOnlyList<CatalogCandidate> catalog,
        CancellationToken ct = default)
    {
        var maskedTitle = PiiMasker.MaskSensitiveData(title, out var titleRedacted);
        var maskedSummary = PiiMasker.MaskSensitiveData(summary, out var summaryRedacted);
        var piiMasked = titleRedacted || summaryRedacted;

        var validIds = catalog.ToDictionary(c => c.Id, StringComparer.OrdinalIgnoreCase);
        var evidenceGaps = new List<string>();
        if (links.Count == 0)
            evidenceGaps.Add("لینک محیط فعالیت یا نمونه اثر ثبت نشده است.");
        if (maskedSummary.Trim().Length < 25)
            evidenceGaps.Add("شرح فعالیت کوتاه است؛ جزئیات نقش واقعی و خروجی‌ها باید تکمیل شود.");

        if (options.IsAiConfigured && options.EnableAi && catalog.Count > 0)
        {
            var aiResult = await TryCallOpenAiCompatibleAsync(maskedTitle, maskedSummary, links, catalog, validIds, ct);
            if (aiResult is not null)
            {
                var cappedConfidence = Math.Clamp(aiResult.RawConfidence, 10, MaxUnverifiedConfidence);
                var gaps = aiResult.EvidenceGaps.Count > 0 ? aiResult.EvidenceGaps : evidenceGaps;
                return new PreReviewResult(
                    ProposedStatus: ForcedProposedStatus,
                    CanAutoApprove: false,
                    AiConfidence: cappedConfidence,
                    PiiMasked: piiMasked,
                    MaskedSummary: maskedSummary,
                    MatchedSkills: aiResult.MatchedSkills,
                    EvidenceGaps: gaps,
                    Provider: $"ai:{options.AiModel}");
            }
        }

        // Deterministic catalog-constrained fallback
        var matched = MatchByKeywords(maskedTitle, maskedSummary, catalog);
        var fallbackConfidence = matched.Count > 0 ? Math.Min(72, MaxUnverifiedConfidence) : 35;
        if (matched.Count == 0)
            evidenceGaps.Add("مهارت منطبق با کاتالوگ ۳۰۱ مهارت به‌صورت خودکار یافت نشد؛ نیازمند بررسی کارشناس.");
        else
            evidenceGaps.Add("تأیید مالکیت محیط و اصالت آثار همچنان نیازمند بررسی انسانی است.");

        return new PreReviewResult(
            ProposedStatus: ForcedProposedStatus,
            CanAutoApprove: false,
            AiConfidence: fallbackConfidence,
            PiiMasked: piiMasked,
            MaskedSummary: maskedSummary,
            MatchedSkills: matched,
            EvidenceGaps: evidenceGaps,
            Provider: "fallback-catalog");
    }

    private sealed record AiRawParsed(int RawConfidence, IReadOnlyList<MatchedSkillSuggestion> MatchedSkills, IReadOnlyList<string> EvidenceGaps);

    private async Task<AiRawParsed?> TryCallOpenAiCompatibleAsync(
        string maskedTitle,
        string maskedSummary,
        IReadOnlyList<string> links,
        IReadOnlyList<CatalogCandidate> catalog,
        Dictionary<string, CatalogCandidate> validById,
        CancellationToken ct)
    {
        try
        {
            var baseUrl = options.AiBaseUrl.Trim().TrimEnd('/');
            var endpoint = baseUrl.EndsWith("/chat/completions", StringComparison.OrdinalIgnoreCase)
                ? baseUrl
                : $"{baseUrl}/chat/completions";

            // Send concise catalog list (strictly official codes)
            var catalogLines = string.Join('\n', catalog.Take(120).Select(c => $"{c.Id}|{c.Role}|{c.Specialty}|{c.Skill}"));
            var systemPrompt = "شما دستیار پیش‌بررسی سامانه اشراق هستید. فقط از کدهای رسمی کاتالوگ زیر انتخاب کنید و هرگز تأیید نهایی صادر نکنید. پاسخ را فقط به صورت JSON برگردانید با کلیدهای confidence (عدد 1 تا 88)، skillIds (آرایه رشته)، evidenceGaps (آرایه رشته فارسی).";
            var userPrompt = $"عنوان: {maskedTitle}\nشرح: {maskedSummary}\nلینک‌ها: {string.Join(", ", links)}\nکاتالوگ:\n{catalogLines}";

            var client = httpClientFactory.CreateClient("AiClient");
            using var req = new HttpRequestMessage(HttpMethod.Post, endpoint);
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", options.AiApiKey.Trim());
            req.Content = JsonContent.Create(new
            {
                model = options.AiModel,
                temperature = 0.1,
                max_tokens = 350,
                messages = new[]
                {
                    new { role = "system", content = systemPrompt },
                    new { role = "user", content = userPrompt },
                },
            });

            using var resp = await client.SendAsync(req, ct);
            if (!resp.IsSuccessStatusCode)
                return null;

            var body = await resp.Content.ReadAsStringAsync(ct);
            using var doc = JsonDocument.Parse(body);
            var content = doc.RootElement
                .GetProperty("choices")[0]
                .GetProperty("message")
                .GetProperty("content")
                .GetString();
            if (string.IsNullOrWhiteSpace(content))
                return null;

            var jsonMatch = Regex.Match(content, @"\{[\s\S]*\}");
            if (!jsonMatch.Success)
                return null;

            using var parsed = JsonDocument.Parse(jsonMatch.Value);
            var root = parsed.RootElement;
            var rawConf = root.TryGetProperty("confidence", out var cProp) && cProp.TryGetInt32(out var ci) ? ci : 60;
            var matched = new List<MatchedSkillSuggestion>();
            if (root.TryGetProperty("skillIds", out var sArr) && sArr.ValueKind == JsonValueKind.Array)
            {
                foreach (var el in sArr.EnumerateArray())
                {
                    var id = el.GetString()?.Trim();
                    if (!string.IsNullOrEmpty(id) && validById.TryGetValue(id, out var entry))
                    {
                        matched.Add(new MatchedSkillSuggestion(
                            entry.Id,
                            entry.Role,
                            entry.Skill,
                            Math.Clamp(rawConf, 10, MaxUnverifiedConfidence),
                            "پیشنهاد هوش مصنوعی منطبق بر کاتالوگ رسمی (نیازمند بررسی انسانی)"));
                    }
                }
            }

            var gaps = new List<string>();
            if (root.TryGetProperty("evidenceGaps", out var gArr) && gArr.ValueKind == JsonValueKind.Array)
            {
                foreach (var el in gArr.EnumerateArray())
                {
                    var g = el.GetString()?.Trim();
                    if (!string.IsNullOrEmpty(g)) gaps.Add(g);
                }
            }

            return new AiRawParsed(rawConf, matched.Take(5).ToList(), gaps.Take(5).ToList());
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            return null;
        }
    }

    private static List<MatchedSkillSuggestion> MatchByKeywords(
        string title,
        string summary,
        IReadOnlyList<CatalogCandidate> catalog)
    {
        var haystack = $"{title} {summary}";
        var tokens = Regex.Split(haystack, @"[\s،,.;:()\-_/]+")
            .Where(t => t.Length >= 3)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();

        if (tokens.Length == 0)
            return [];

        var scored = new List<(CatalogCandidate Entry, int Score)>();
        foreach (var entry in catalog)
        {
            var entryText = $"{entry.Role} {entry.Domain} {entry.Specialty} {entry.Skill}";
            var hits = tokens.Count(t => entryText.Contains(t, StringComparison.OrdinalIgnoreCase));
            if (hits > 0)
                scored.Add((entry, hits));
        }

        return scored
            .OrderByDescending(x => x.Score)
            .ThenBy(x => x.Entry.Id, StringComparer.OrdinalIgnoreCase)
            .Take(3)
            .Select(x => new MatchedSkillSuggestion(
                x.Entry.Id,
                x.Entry.Role,
                x.Entry.Skill,
                Math.Min(50 + (x.Score * 8), 75),
                "تطبیق کلیدواژه با کاتالوگ رسمی ۳۰۱ مهارت (نیازمند بررسی انسانی)"))
            .ToList();
    }
}

public static class IntegrationExtensions
{
    public static IntegrationOptions AddEshraghIntegrations(this IServiceCollection services, IConfiguration config)
    {
        var options = config.GetSection(IntegrationOptions.SectionName).Get<IntegrationOptions>() ?? new IntegrationOptions();
        services.AddSingleton(options);
        services.AddHttpClient("TsmsClient", c => c.Timeout = TimeSpan.FromSeconds(15));
        services.AddHttpClient("BaleClient", c => c.Timeout = TimeSpan.FromSeconds(10));
        services.AddHttpClient("AiClient", c => c.Timeout = TimeSpan.FromSeconds(15));
        services.AddSingleton<TsmsSmsClient>();
        services.AddSingleton<ISmsProvider>(sp => sp.GetRequiredService<TsmsSmsClient>());
        services.AddSingleton<BaleBotClient>();
        services.AddSingleton<IBaleProvider>(sp => sp.GetRequiredService<BaleBotClient>());
        services.AddSingleton<AiPreReviewClient>();
        return options;
    }
}
