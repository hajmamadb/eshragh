namespace Eshragh.BuildingBlocks.Contracts.Identity;

/// <summary>
/// Security invariants for 4-digit OTP and Bale 2-step owner-bound inline callback login.
/// </summary>
public static class BaleSecurityRules
{
    public const string CallbackPrefix = "open_esh_";

    public static bool IsValidOtp(string? code, int expectedDigits = 4)
    {
        if (string.IsNullOrEmpty(code) || expectedDigits < 4 || expectedDigits > 6)
            return false;

        if (code.Length != expectedDigits)
            return false;

        foreach (var ch in code)
        {
            if (ch is < '0' or > '9')
                return false;
        }

        return true;
    }

    public static string BuildCallbackData(string intentId)
        => $"{CallbackPrefix}{intentId}";

    public static bool TryExtractIntentId(string? callbackData, out string intentId)
    {
        intentId = string.Empty;
        if (string.IsNullOrWhiteSpace(callbackData) ||
            !callbackData.StartsWith(CallbackPrefix, StringComparison.Ordinal))
        {
            return false;
        }

        var extracted = callbackData[CallbackPrefix.Length..].Trim();
        if (string.IsNullOrEmpty(extracted))
            return false;

        intentId = extracted;
        return true;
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
}
