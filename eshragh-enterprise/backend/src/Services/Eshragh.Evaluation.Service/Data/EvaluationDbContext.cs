using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.Evaluation.Service.Data;

public sealed class EvaluationDbContext(DbContextOptions<EvaluationDbContext> options) : DbContext(options)
{
    public DbSet<SkillEvaluationEntity> Evaluations => Set<SkillEvaluationEntity>();
    public DbSet<AminHistoryEntity> AminHistory => Set<AminHistoryEntity>();
    public DbSet<EvaluationPolicyEntity> Policies => Set<EvaluationPolicyEntity>();
    public DbSet<DistributorEvaluationEntity> DistributorEvaluations => Set<DistributorEvaluationEntity>();
    public DbSet<RenewalSubmissionEntity> Renewals => Set<RenewalSubmissionEntity>();
    public DbSet<ExpiryReminderRunEntity> ExpiryReminderRuns => Set<ExpiryReminderRunEntity>();
    public DbSet<AminPaymentEntity> AminPayments => Set<AminPaymentEntity>();
    public DbSet<EntityRoleEntity> EntityRoles => Set<EntityRoleEntity>();
    public DbSet<OutboxMessageEntity> OutboxMessages => Set<OutboxMessageEntity>();
    public DbSet<InboxMessageEntity> InboxMessages => Set<InboxMessageEntity>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<SkillEvaluationEntity>(e =>
        {
            e.ToTable("skill_evaluations");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.CaseId).HasColumnName("case_id");
            e.Property(x => x.ActivityCardId).HasColumnName("activity_card_id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.ContentScore).HasColumnName("content_score");
            e.Property(x => x.MediumScore).HasColumnName("medium_score");
            e.Property(x => x.QualityScore).HasColumnName("quality_score");
            e.Property(x => x.ImpactScore).HasColumnName("impact_score");
            e.Property(x => x.WeightsJson).HasColumnName("weights_json").HasColumnType("jsonb");
            e.Property(x => x.FinalScore).HasColumnName("final_score");
            e.Property(x => x.Grade).HasColumnName("grade");
            e.Property(x => x.EvaluatorId).HasColumnName("evaluator_id");
            e.Property(x => x.EvaluatorNote).HasColumnName("evaluator_note");
            e.Property(x => x.EvaluatedAtUtc).HasColumnName("evaluated_at_utc");
        });

        modelBuilder.Entity<AminHistoryEntity>(e =>
        {
            e.ToTable("amin_verified_history");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.CaseId).HasColumnName("case_id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.StartDateVerifiedByHuman).HasColumnName("start_date_verified_by_human");
            e.Property(x => x.DeclaredMonths).HasColumnName("declared_months");
            e.Property(x => x.VerifiedMonths).HasColumnName("verified_months");
            e.Property(x => x.PolicyVersion).HasColumnName("policy_version");
            e.Property(x => x.CalculatedAtUtc).HasColumnName("calculated_at_utc");
        });

        modelBuilder.Entity<EvaluationPolicyEntity>(e =>
        {
            e.ToTable("evaluation_policies");
            e.HasKey(x => x.PolicyKey);
            e.Property(x => x.PolicyKey).HasColumnName("policy_key");
            e.Property(x => x.Version).HasColumnName("version");
            e.Property(x => x.PayloadJson).HasColumnName("payload_json").HasColumnType("jsonb");
            e.Property(x => x.UpdatedBy).HasColumnName("updated_by");
            e.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at_utc");
        });

        modelBuilder.Entity<DistributorEvaluationEntity>(e =>
        {
            e.ToTable("distributor_evaluations");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.ActivityCardId).HasColumnName("activity_card_id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.UserPhone).HasColumnName("user_phone");
            e.Property(x => x.EnvironmentUrl).HasColumnName("environment_url");
            e.Property(x => x.EvaluatorId).HasColumnName("evaluator_id");
            e.Property(x => x.ReachScore).HasColumnName("reach_score");
            e.Property(x => x.RegularityScore).HasColumnName("regularity_score");
            e.Property(x => x.ImpactScore).HasColumnName("impact_score");
            e.Property(x => x.FinalScore).HasColumnName("final_score");
            e.Property(x => x.Grade).HasColumnName("grade");
            e.Property(x => x.HumanVerified).HasColumnName("human_verified");
            e.Property(x => x.Note).HasColumnName("note");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.Entity<RenewalSubmissionEntity>(e =>
        {
            e.ToTable("renewal_submissions");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.ActivityCardId).HasColumnName("activity_card_id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.UserPhone).HasColumnName("user_phone");
            e.Property(x => x.EvidenceNote).HasColumnName("evidence_note");
            e.Property(x => x.Status).HasColumnName("status");
            e.Property(x => x.ReviewerId).HasColumnName("reviewer_id");
            e.Property(x => x.ReviewerNote).HasColumnName("reviewer_note");
            e.Property(x => x.ReviewedAtUtc).HasColumnName("reviewed_at_utc");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.Entity<ExpiryReminderRunEntity>(e =>
        {
            e.ToTable("expiry_reminder_runs");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.TriggeredBy).HasColumnName("triggered_by");
            e.Property(x => x.ScannedCount).HasColumnName("scanned_count");
            e.Property(x => x.RemindersSent).HasColumnName("reminders_sent");
            e.Property(x => x.LeadDays).HasColumnName("lead_days");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.Entity<AminPaymentEntity>(e =>
        {
            e.ToTable("amin_payments");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.AminRecordId).HasColumnName("amin_record_id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.AmountRials).HasColumnName("amount_rials");
            e.Property(x => x.PaymentStatus).HasColumnName("payment_status");
            e.Property(x => x.ReferenceCode).HasColumnName("reference_code");
            e.Property(x => x.UpdatedBy).HasColumnName("updated_by");
            e.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at_utc");
        });

        modelBuilder.Entity<EntityRoleEntity>(e =>
        {
            e.ToTable("entity_roles");
            e.HasKey(x => x.Phone);
            e.Property(x => x.Phone).HasColumnName("phone");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.AccessRole).HasColumnName("access_role");
            e.Property(x => x.LabelFa).HasColumnName("label_fa");
            e.Property(x => x.AssignedBy).HasColumnName("assigned_by");
            e.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at_utc");
        });

        modelBuilder.ConfigureOutboxInbox();
    }
}

public sealed class SkillEvaluationEntity
{
    public string Id { get; set; } = string.Empty;
    public string CaseId { get; set; } = string.Empty;
    public string ActivityCardId { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public decimal ContentScore { get; set; }
    public decimal MediumScore { get; set; }
    public decimal QualityScore { get; set; }
    public decimal ImpactScore { get; set; }
    public string WeightsJson { get; set; } = "{}";
    public decimal FinalScore { get; set; }
    public string Grade { get; set; } = "D";
    public string EvaluatorId { get; set; } = "specialist-session";
    public string EvaluatorNote { get; set; } = string.Empty;
    public DateTimeOffset EvaluatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class AminHistoryEntity
{
    public string Id { get; set; } = string.Empty;
    public string CaseId { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public bool StartDateVerifiedByHuman { get; set; }
    public int DeclaredMonths { get; set; }
    public int VerifiedMonths { get; set; }
    public int PolicyVersion { get; set; } = 1;
    public DateTimeOffset CalculatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class EvaluationPolicyEntity
{
    public string PolicyKey { get; set; } = "default";
    public int Version { get; set; } = 1;
    public string PayloadJson { get; set; } = "{}";
    public string UpdatedBy { get; set; } = "system";
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class DistributorEvaluationEntity
{
    public string Id { get; set; } = string.Empty;
    public string ActivityCardId { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public string UserPhone { get; set; } = string.Empty;
    public string EnvironmentUrl { get; set; } = string.Empty;
    public string EvaluatorId { get; set; } = string.Empty;
    public decimal ReachScore { get; set; }
    public decimal RegularityScore { get; set; }
    public decimal ImpactScore { get; set; }
    public decimal FinalScore { get; set; }
    public string Grade { get; set; } = "C";
    public bool HumanVerified { get; set; } = true;
    public string Note { get; set; } = string.Empty;
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class RenewalSubmissionEntity
{
    public string Id { get; set; } = string.Empty;
    public string ActivityCardId { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public string UserPhone { get; set; } = string.Empty;
    public string EvidenceNote { get; set; } = string.Empty;
    public string Status { get; set; } = "pending";
    public string? ReviewerId { get; set; }
    public string? ReviewerNote { get; set; }
    public DateTimeOffset? ReviewedAtUtc { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class ExpiryReminderRunEntity
{
    public string Id { get; set; } = string.Empty;
    public string TriggeredBy { get; set; } = string.Empty;
    public int ScannedCount { get; set; }
    public int RemindersSent { get; set; }
    public int LeadDays { get; set; } = 30;
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class AminPaymentEntity
{
    public string Id { get; set; } = string.Empty;
    public string AminRecordId { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public long AmountRials { get; set; }
    public string PaymentStatus { get; set; } = "pending";
    public string ReferenceCode { get; set; } = string.Empty;
    public string UpdatedBy { get; set; } = string.Empty;
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class EntityRoleEntity
{
    public string Phone { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public string AccessRole { get; set; } = "user";
    public string LabelFa { get; set; } = string.Empty;
    public string AssignedBy { get; set; } = string.Empty;
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}
