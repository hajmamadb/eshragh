using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace Eshragh.BuildingBlocks.Contracts.Identity;

/// <summary>
/// Security invariants for 4-digit OTP, phone/ID normalization, safe redirects,
/// and Bale 2-step owner-bound inline callback login.
/// </summary>
public static partial class BaleSecurityRules
{
    public const string CallbackPrefix = "open_esh_";
    public const string LegacyEnterpriseAliasPrefix = "eshragh_open_";
    public const string OtpApprovePrefix = "otp_approve_";

    [GeneratedRegex(@"^otp_approve_[A-Za-z0-9_-]{43}$", RegexOptions.CultureInvariant)]
    private static partial Regex OtpApproveRegex();

    [GeneratedRegex(@"^open_esh_([A-Za-z0-9_-]{8,32})$", RegexOptions.CultureInvariant)]
    private static partial Regex OpenEshRegex();

    [GeneratedRegex(@"^eshragh_open_([A-Za-z0-9_-]{4,64})$", RegexOptions.CultureInvariant)]
    private static partial Regex EsraghOpenRegex();

    [GeneratedRegex(@"^09\d{9}$", RegexOptions.CultureInvariant)]
    private static partial Regex IranianMobileRegex();

    [GeneratedRegex(@"Bale|TelegramBot|WhatsApp|Slackbot|Twitterbot|facebookexternalhit|Discordbot|LinkedInBot|Googlebot|bingbot|crawler|spider|preview|curl|wget|python-requests", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex LinkPreviewCrawlerRegex();

    public static string NormalizeDigits(string? input)
    {
        if (string.IsNullOrEmpty(input))
            return string.Empty;

        var sb = new StringBuilder(input.Length);
        foreach (var ch in input)
        {
            if (ch is >= '۰' and <= '۹')
                sb.Append((char)('0' + (ch - '۰')));
            else if (ch is >= '٠' and <= '٩')
                sb.Append((char)('0' + (ch - '٠')));
            else
                sb.Append(ch);
        }
        return sb.ToString();
    }

    public static string? NormalizeIranianPhone(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            return null;

        var normalized = NormalizeDigits(raw);
        var digits = new string(normalized.Where(char.IsDigit).ToArray());
        var local = digits.StartsWith("0098", StringComparison.Ordinal)
            ? $"0{digits[4..]}"
            : digits.StartsWith("98", StringComparison.Ordinal) && digits.Length == 12
                ? $"0{digits[2..]}"
                : digits;

        return IranianMobileRegex().IsMatch(local) ? local : null;
    }

    public static string HashSecret(string raw)
        => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(raw ?? string.Empty))).ToLowerInvariant();

    public static bool FixedTimeEquals(string? a, string? b)
    {
        if (a is null || b is null)
            return false;

        var aBytes = Encoding.UTF8.GetBytes(a);
        var bBytes = Encoding.UTF8.GetBytes(b);
        return aBytes.Length == bBytes.Length && CryptographicOperations.FixedTimeEquals(aBytes, bBytes);
    }

    public static string MaskChatId(string? chatId)
    {
        var clean = (chatId ?? string.Empty).Trim();
        if (clean.Length <= 4)
            return "****";
        return $"****{clean[^4..]}";
    }

    public static bool IsValidOtp(string? code, int expectedDigits = 4)
    {
        var normalized = NormalizeDigits(code).Trim();
        if (string.IsNullOrEmpty(normalized) || expectedDigits < 4 || expectedDigits > 6)
            return false;

        if (normalized.Length != expectedDigits)
            return false;

        foreach (var ch in normalized)
        {
            if (ch is < '0' or > '9')
                return false;
        }

        return true;
    }

    public static bool IsValidIranianNationalCode(string? code)
    {
        var cleaned = NormalizeDigits(code).Trim();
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

    public static bool IsValidForeignUniqueCode(string? code)
    {
        var cleaned = NormalizeDigits(code).Trim();
        if (cleaned.Length != 12 || !cleaned.All(char.IsDigit))
            return false;
        return cleaned.Any(c => c != '0');
    }

    public static string BuildCallbackData(string intentId)
        => $"{CallbackPrefix}{intentId}";

    public static string BuildOtpApproveCallbackData(string token)
        => $"{OtpApprovePrefix}{token}";

    public static bool TryExtractOtpApproveToken(string? callbackData, out string token)
    {
        token = string.Empty;
        if (string.IsNullOrWhiteSpace(callbackData) || !OtpApproveRegex().IsMatch(callbackData))
            return false;

        token = callbackData[OtpApprovePrefix.Length..];
        return true;
    }

    public static bool TryExtractIntentId(string? callbackData, out string intentId)
    {
        intentId = string.Empty;
        if (string.IsNullOrWhiteSpace(callbackData))
            return false;

        var m1 = OpenEshRegex().Match(callbackData);
        if (m1.Success)
        {
            intentId = m1.Groups[1].Value;
            return true;
        }

        // Backward-compatible prefix match for legacy enterprise tests/buttons.
        if (callbackData.StartsWith(CallbackPrefix, StringComparison.Ordinal))
        {
            var extracted = callbackData[CallbackPrefix.Length..].Trim();
            if (!string.IsNullOrEmpty(extracted) && extracted.All(c => char.IsLetterOrDigit(c) || c is '_' or '-'))
            {
                intentId = extracted;
                return true;
            }
        }

        var m2 = EsraghOpenRegex().Match(callbackData);
        if (m2.Success)
        {
            intentId = m2.Groups[1].Value;
            return true;
        }

        return false;
    }

    public static bool CanMintForSender(
        string? expectedChatId,
        string? activeLinkedChatId,
        string? senderChatId,
        DateTimeOffset intentExpiresAtUtc,
        DateTimeOffset nowUtc)
    {
        if (intentExpiresAtUtc < nowUtc)
            return false;

        if (string.IsNullOrWhiteSpace(expectedChatId) ||
            string.IsNullOrWhiteSpace(activeLinkedChatId) ||
            string.IsNullOrWhiteSpace(senderChatId))
        {
            return false;
        }

        return string.Equals(expectedChatId, activeLinkedChatId, StringComparison.Ordinal) &&
               string.Equals(expectedChatId, senderChatId, StringComparison.Ordinal);
    }

    public static bool IsMagicLinkValid(
        DateTimeOffset expiresAtUtc,
        bool alreadyConsumed,
        DateTimeOffset nowUtc)
        => !alreadyConsumed && expiresAtUtc >= nowUtc;

    public static bool IsLinkPreviewCrawler(string? userAgent)
        => !string.IsNullOrWhiteSpace(userAgent) && LinkPreviewCrawlerRegex().IsMatch(userAgent);

    public static string? BuildBaleBotUrl(string? botUsername)
    {
        var clean = (botUsername ?? string.Empty).Trim().TrimStart('@');
        if (string.IsNullOrEmpty(clean) || clean.Length < 2 || clean.Length > 64)
            return null;
        if (!clean.All(c => char.IsLetterOrDigit(c) || c is '.' or '_' or '-'))
            return null;
        return $"https://ble.ir/{Uri.EscapeDataString(clean)}";
    }
}

/// <summary>
/// Strict relative-path validator preventing open redirects in Bale magic links and auth returnTo parameters.
/// </summary>
public static class SafeRedirectValidator
{
    private static readonly string[] AllowedPrefixes =
    [
        "/dashboard",
        "/notifications",
        "/my-page",
        "/points",
        "/direct",
        "/activity",
        "/profile-completion",
        "/security-setup",
        "/explore",
        "/services",
        "/role-qa",
        "/group",
        "/workspace",
        "/admin",
    ];

    public static bool IsSafeRelativePath(string? targetPath)
    {
        if (string.IsNullOrWhiteSpace(targetPath))
            return false;

        var trimmed = targetPath.Trim();
        if (!trimmed.StartsWith('/') || trimmed.StartsWith("//", StringComparison.Ordinal))
            return false;

        if (trimmed.Contains('\\') || trimmed.Contains('@'))
            return false;

        foreach (var ch in trimmed)
        {
            if (char.IsControl(ch) || char.IsWhiteSpace(ch))
                return false;
        }

        if (trimmed.Contains("://", StringComparison.Ordinal) ||
            trimmed.StartsWith("/javascript:", StringComparison.OrdinalIgnoreCase) ||
            trimmed.StartsWith("/data:", StringComparison.OrdinalIgnoreCase))
            return false;

        // Decode once to block encoded tricks like /%2f%2fevil.com
        var decoded = Uri.UnescapeDataString(trimmed);
        if (decoded.StartsWith("//", StringComparison.Ordinal) || decoded.Contains('\\') || decoded.Contains("://", StringComparison.Ordinal))
            return false;

        var pathOnly = trimmed.Split(['?', '#'], 2)[0];
        if (pathOnly == "/")
            return true;

        return AllowedPrefixes.Any(prefix =>
            string.Equals(pathOnly, prefix, StringComparison.OrdinalIgnoreCase) ||
            pathOnly.StartsWith(prefix + "/", StringComparison.OrdinalIgnoreCase));
    }

    public static string ValidateOrDefault(string? targetPath, string fallback = "/notifications")
        => IsSafeRelativePath(targetPath) ? targetPath!.Trim() : fallback;

    public static string AppendAutoLoginFlag(string? targetPath)
    {
        var clean = ValidateOrDefault(targetPath, "/dashboard");
        var hashSplit = clean.Split('#', 2);
        var pathAndQuery = hashSplit[0];
        var sep = pathAndQuery.Contains('?') ? '&' : '?';
        return hashSplit.Length == 2
            ? $"{pathAndQuery}{sep}bale_auto=1#{hashSplit[1]}"
            : $"{pathAndQuery}{sep}bale_auto=1";
    }
}
