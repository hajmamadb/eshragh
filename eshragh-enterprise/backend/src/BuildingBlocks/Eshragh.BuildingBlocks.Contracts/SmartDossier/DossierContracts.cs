namespace Eshragh.BuildingBlocks.Contracts.SmartDossier;

/// <summary>
/// Non-negotiable Eshragh business invariants for the 28-field Smart Dossier workflow.
/// </summary>
public static class DossierRules
{
    public static readonly IReadOnlyList<string> OfficialFieldKeys =
    [
        "title",
        "summary",
        "roles",
        "domain",
        "specialty",
        "tendency",
        "skills",
        "content_topics",
        "activity_categories",
        "audience_type",
        "geography_scope",
        "participation_type",
        "real_outputs",
        "start_date",
        "end_date_or_ongoing",
        "experience_duration",
        "environments",
        "platform_or_domain",
        "environment_ownership",
        "members_count",
        "avg_views",
        "publish_regularity",
        "engagement_rate",
        "attachments",
        "screenshots",
        "media_samples",
        "user_role_in_sample",
        "evidence_field_mapping",
    ];

    /// <summary>
    /// Terminal statuses that ONLY a verified human specialist is permitted to assign.
    /// AI is strictly prohibited from setting any of these statuses.
    /// </summary>
    public static readonly IReadOnlySet<string> HumanOnlyCaseStatuses = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        "approved",
        "approved_with_conditions",
        "rejected",
        "referred_for_specialist_review",
    };

    public static readonly IReadOnlySet<string> AllowedFieldStatuses = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        "user_declared",
        "ai_inferred",
        "supported_by_evidence",
        "pending_human_review",
        "verified_by_human",
        "needs_document",
        "needs_revision",
        "referred_to_specialist",
        "rejected_by_human",
        "conflicting",
        "closed_by_user",
        "expired",
        "not_applicable",
    };

    private static readonly IReadOnlySet<string> UnresolvedFieldStatuses = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        "ai_inferred",
        "user_declared",
        "needs_document",
        "needs_revision",
        "pending_human_review",
        "conflicting",
        "expired",
    };

    public static bool IsOfficialFieldKey(string fieldKey)
        => OfficialFieldKeys.Contains(fieldKey, StringComparer.OrdinalIgnoreCase);

    public static bool IsHumanOnlyStatus(string status)
        => HumanOnlyCaseStatuses.Contains(status);

    /// <summary>
    /// Validates final case approval invariants strictly on the server side.
    /// </summary>
    public static FinalApprovalValidationResult ValidateCaseFinalApproval(
        string? actorType,
        string? requestedStatus,
        string? reviewerId,
        IReadOnlyCollection<ReviewedFieldDecision>? reviewedFields,
        IReadOnlyCollection<string>? mandatoryFieldKeys,
        string? reviewerNote = null,
        decimal? evaluationScore = null,
        bool requireNoteAndScore = false)
    {
        var normalizedActor = (actorType ?? "").Trim();
        var normalizedStatus = (requestedStatus ?? "").Trim();

        if (string.IsNullOrWhiteSpace(normalizedStatus))
        {
            return new FinalApprovalValidationResult(false, "VALIDATION_ERROR", "وضعیت نهایی پرونده مشخص نشده است.");
        }

        if (normalizedActor.Equals("ai", StringComparison.OrdinalIgnoreCase) && IsHumanOnlyStatus(normalizedStatus))
        {
            return new FinalApprovalValidationResult(
                false,
                "HUMAN_REVIEW_REQUIRED",
                "هوش مصنوعی هرگز مجاز به صدور تأیید نهایی، رد یا ارجاع تخصصی نیست.");
        }

        if (string.IsNullOrWhiteSpace(reviewerId))
        {
            return new FinalApprovalValidationResult(
                false,
                "AUTH_REQUIRED",
                "شناسه کارشناس احرازشده در نشست یافت نشد.");
        }

        if (reviewedFields is null || reviewedFields.Count == 0)
        {
            return new FinalApprovalValidationResult(
                false,
                "VALIDATION_ERROR",
                "تأیید نهایی پرونده با فهرست خالی فیلدهای بررسی‌شده مجاز نیست.");
        }

        foreach (var decision in reviewedFields)
        {
            if (string.IsNullOrWhiteSpace(decision.FieldKey) || !IsOfficialFieldKey(decision.FieldKey))
            {
                return new FinalApprovalValidationResult(
                    false,
                    "VALIDATION_ERROR",
                    $"کلید فیلد «{decision.FieldKey}» در فهرست رسمی ۲۸ مؤلفه کارت فعالیت وجود ندارد.");
            }

            if (string.IsNullOrWhiteSpace(decision.Status) || !AllowedFieldStatuses.Contains(decision.Status))
            {
                return new FinalApprovalValidationResult(
                    false,
                    "VALIDATION_ERROR",
                    $"وضعیت «{decision.Status}» برای فیلد «{decision.FieldKey}» معتبر نیست.");
            }
        }

        if (normalizedStatus.Equals("approved", StringComparison.OrdinalIgnoreCase))
        {
            if (requireNoteAndScore)
            {
                if (string.IsNullOrWhiteSpace(reviewerNote))
                {
                    return new FinalApprovalValidationResult(
                        false,
                        "VALIDATION_ERROR",
                        "ثبت یادداشت کارشناس برای تأیید نهایی پرونده الزامی است.");
                }
                if (evaluationScore is null or < 0m or > 100m)
                {
                    return new FinalApprovalValidationResult(
                        false,
                        "VALIDATION_ERROR",
                        "امتیاز ارزیابی معتبر (۰ تا ۱۰۰) برای تأیید نهایی پرونده الزامی است.");
                }
            }

            var decisionByKey = reviewedFields
                .GroupBy(d => d.FieldKey, StringComparer.OrdinalIgnoreCase)
                .ToDictionary(g => g.Key, g => g.Last().Status, StringComparer.OrdinalIgnoreCase);

            var requiredKeys = mandatoryFieldKeys is { Count: > 0 }
                ? mandatoryFieldKeys
                : OfficialFieldKeys;

            foreach (var requiredKey in requiredKeys)
            {
                if (!decisionByKey.TryGetValue(requiredKey, out var fieldStatus))
                {
                    return new FinalApprovalValidationResult(
                        false,
                        "VALIDATION_ERROR",
                        $"پیش از تأیید نهایی پرونده، فیلد اجباری «{requiredKey}» باید بررسی انسانی داشته باشد.");
                }

                if (UnresolvedFieldStatuses.Contains(fieldStatus))
                {
                    return new FinalApprovalValidationResult(
                        false,
                        "VALIDATION_ERROR",
                        $"فیلد «{requiredKey}» هنوز در وضعیت تعیین‌تکلیف‌نشده ({fieldStatus}) قرار دارد و مانع تأیید نهایی است.");
                }
            }
        }

        return new FinalApprovalValidationResult(true, null, null);
    }

    /// <summary>
    /// Calculates the official 4-indicator weighted performance score:
    /// (Content * Wc + Medium * Wm + Quality * Wq + Impact * Wi) / 100
    /// </summary>
    public static WeightedScoreResult CalculateWeightedScore(
        WeightedIndicatorScores scores,
        WeightedIndicatorWeights weights)
    {
        if (scores.ContentScore is < 0m or > 100m ||
            scores.MediumScore is < 0m or > 100m ||
            scores.QualityScore is < 0m or > 100m ||
            scores.ImpactScore is < 0m or > 100m)
        {
            throw new ArgumentException("امتیاز هر یک از شاخص‌های چهارگانه باید بین ۰ تا ۱۰۰ باشد.");
        }

        var totalWeight = weights.ContentWeight + weights.MediumWeight + weights.QualityWeight + weights.ImpactWeight;
        if (totalWeight != 100m)
        {
            throw new ArgumentException("مجموع وزن شاخص‌های چهارگانه باید دقیقاً برابر ۱۰۰٪ باشد.");
        }

        var raw =
            (scores.ContentScore * weights.ContentWeight) +
            (scores.MediumScore * weights.MediumWeight) +
            (scores.QualityScore * weights.QualityWeight) +
            (scores.ImpactScore * weights.ImpactWeight);

        var finalScore = Math.Round(raw / 100m, 2, MidpointRounding.AwayFromZero);
        var grade = finalScore switch
        {
            >= 85m => "A",
            >= 70m => "B",
            >= 50m => "C",
            _ => "D",
        };

        return new WeightedScoreResult(finalScore, grade);
    }
}

public sealed record ReviewedFieldDecision(string FieldKey, string Status);

public sealed record FinalApprovalValidationResult(
    bool IsValid,
    string? ErrorCode,
    string? MessageFa);

public sealed record WeightedIndicatorScores(
    decimal ContentScore,
    decimal MediumScore,
    decimal QualityScore,
    decimal ImpactScore);

public sealed record WeightedIndicatorWeights(
    decimal ContentWeight = 30m,
    decimal MediumWeight = 20m,
    decimal QualityWeight = 30m,
    decimal ImpactWeight = 20m);

public sealed record WeightedScoreResult(
    decimal FinalScore,
    string Grade);
