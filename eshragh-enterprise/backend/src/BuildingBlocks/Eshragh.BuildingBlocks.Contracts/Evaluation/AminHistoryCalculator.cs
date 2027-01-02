namespace Eshragh.BuildingBlocks.Contracts.Evaluation;

/// <summary>
/// Pure deterministic calculator for Amin verified history.
/// Self-declared dates/durations NEVER contribute to verified Amin months.
/// </summary>
public static class AminHistoryCalculator
{
    public static AminHistoryResult Calculate(
        bool startDateVerifiedByHuman,
        int declaredMonths,
        int verifiedMonths,
        int policyVersion = 1)
    {
        if (!startDateVerifiedByHuman || verifiedMonths <= 0)
        {
            return new AminHistoryResult(
                VerifiedMonths: 0,
                CalculatedFromVerifiedOnly: true,
                PolicyVersion: policyVersion,
                SummaryFa: declaredMonths > 0
                    ? "سابقه خوداظهاری تا پیش از تأیید انسانی تاریخ شروع در محاسبه امین لحاظ نمی‌شود."
                    : "هنوز سابقه تأییدشده‌ای توسط کارشناس انسانی ثبت نشده است.");
        }

        return new AminHistoryResult(
            VerifiedMonths: verifiedMonths,
            CalculatedFromVerifiedOnly: true,
            PolicyVersion: policyVersion,
            SummaryFa: $"{verifiedMonths} ماه سابقه تأییدشده توسط کارشناس انسانی در امتیاز امین لحاظ شد.");
    }
}

public sealed record AminHistoryResult(
    int VerifiedMonths,
    bool CalculatedFromVerifiedOnly,
    int PolicyVersion,
    string SummaryFa);
