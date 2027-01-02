using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.SmartDossier.Service.Data;

public sealed class SmartDossierDbContext(DbContextOptions<SmartDossierDbContext> options) : DbContext(options)
{
    public DbSet<SkillCatalogEntity> Catalog => Set<SkillCatalogEntity>();
    public DbSet<DossierCaseEntity> Cases => Set<DossierCaseEntity>();
    public DbSet<VerificationQueueItemEntity> QueueItems => Set<VerificationQueueItemEntity>();
    public DbSet<EvidenceRecordEntity> EvidenceRecords => Set<EvidenceRecordEntity>();
    public DbSet<DossierPolicyVersionEntity> PolicyVersions => Set<DossierPolicyVersionEntity>();
    public DbSet<DossierNotificationEntity> Notifications => Set<DossierNotificationEntity>();
    public DbSet<DossierAuditLogEntity> AuditLogs => Set<DossierAuditLogEntity>();
    public DbSet<DossierFeedbackEntity> Feedback => Set<DossierFeedbackEntity>();
    public DbSet<RoleDocumentEntity> RoleDocuments => Set<RoleDocumentEntity>();
    public DbSet<RoleQaSessionEntity> RoleQaSessions => Set<RoleQaSessionEntity>();
    public DbSet<OutboxMessageEntity> OutboxMessages => Set<OutboxMessageEntity>();
    public DbSet<InboxMessageEntity> InboxMessages => Set<InboxMessageEntity>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<SkillCatalogEntity>(e =>
        {
            e.ToTable("smart_skill_catalog");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.Role).HasColumnName("role");
            e.Property(x => x.Domain).HasColumnName("domain");
            e.Property(x => x.Specialty).HasColumnName("specialty");
            e.Property(x => x.Tendency).HasColumnName("tendency");
            e.Property(x => x.SkillTitle).HasColumnName("skill_title");
            e.Property(x => x.RequiredDocs).HasColumnName("required_docs");
            e.Property(x => x.Description).HasColumnName("description");
            e.Property(x => x.VerificationRulesJson).HasColumnName("verification_rules_json").HasColumnType("jsonb");
            e.Property(x => x.Active).HasColumnName("active");
            e.Property(x => x.SortOrder).HasColumnName("sort_order");
            e.Property(x => x.Version).HasColumnName("version");
            e.Property(x => x.LegacyId).HasColumnName("legacy_id");
            e.Property(x => x.MetadataJson).HasColumnName("metadata_json").HasColumnType("jsonb");
            e.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at_utc");
        });

        modelBuilder.Entity<DossierCaseEntity>(e =>
        {
            e.ToTable("dossier_cases");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.ActivityCardId).HasColumnName("activity_card_id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.UserPhone).HasColumnName("user_phone");
            e.Property(x => x.ActivityTitle).HasColumnName("activity_title");
            e.Property(x => x.CaseStatus).HasColumnName("case_status");
            e.Property(x => x.PolicyVersion).HasColumnName("policy_version");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
            e.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at_utc");
        });

        modelBuilder.Entity<VerificationQueueItemEntity>(e =>
        {
            e.ToTable("verification_queue_items");
            e.HasKey(x => x.FieldItemId);
            e.Property(x => x.FieldItemId).HasColumnName("field_item_id");
            e.Property(x => x.CaseId).HasColumnName("case_id");
            e.Property(x => x.ActivityCardId).HasColumnName("activity_card_id");
            e.Property(x => x.FieldKey).HasColumnName("field_key");
            e.Property(x => x.Status).HasColumnName("status");
            e.Property(x => x.ConfidencePct).HasColumnName("confidence_pct");
            e.Property(x => x.ReviewerId).HasColumnName("reviewer_id");
            e.Property(x => x.ReviewerNote).HasColumnName("reviewer_note");
            e.Property(x => x.ReviewedAtUtc).HasColumnName("reviewed_at_utc");
            e.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at_utc");
        });

        modelBuilder.Entity<EvidenceRecordEntity>(e =>
        {
            e.ToTable("evidence_records");
            e.HasKey(x => x.EvidenceId);
            e.Property(x => x.EvidenceId).HasColumnName("evidence_id");
            e.Property(x => x.CaseId).HasColumnName("case_id");
            e.Property(x => x.FieldKey).HasColumnName("field_key");
            e.Property(x => x.SourceType).HasColumnName("source_type");
            e.Property(x => x.SourceReference).HasColumnName("source_reference");
            e.Property(x => x.Claim).HasColumnName("claim");
            e.Property(x => x.ReliabilityScore).HasColumnName("reliability_score");
            e.Property(x => x.DirectnessScore).HasColumnName("directness_score");
            e.Property(x => x.FreshnessScore).HasColumnName("freshness_score");
            e.Property(x => x.ContradictionStatus).HasColumnName("contradiction_status");
            e.Property(x => x.PrivacyStatus).HasColumnName("privacy_status");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.Entity<DossierPolicyVersionEntity>(e =>
        {
            e.ToTable("dossier_policy_versions");
            e.HasKey(x => x.Version);
            e.Property(x => x.Version).HasColumnName("version");
            e.Property(x => x.PolicyJson).HasColumnName("policy_json").HasColumnType("jsonb");
            e.Property(x => x.ChangedBy).HasColumnName("changed_by");
            e.Property(x => x.Reason).HasColumnName("reason");
            e.Property(x => x.IsActive).HasColumnName("is_active");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.Entity<DossierNotificationEntity>(e =>
        {
            e.ToTable("dossier_notifications");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.UserPhone).HasColumnName("user_phone");
            e.Property(x => x.CardId).HasColumnName("card_id");
            e.Property(x => x.CaseId).HasColumnName("case_id");
            e.Property(x => x.FieldKey).HasColumnName("field_key");
            e.Property(x => x.Title).HasColumnName("title");
            e.Property(x => x.Message).HasColumnName("message");
            e.Property(x => x.Status).HasColumnName("status");
            e.Property(x => x.ActionUrl).HasColumnName("action_url");
            e.Property(x => x.ReadAtUtc).HasColumnName("read_at_utc");
            e.Property(x => x.DismissedAtUtc).HasColumnName("dismissed_at_utc");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.Entity<DossierAuditLogEntity>(e =>
        {
            e.ToTable("dossier_audit_logs");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.CaseId).HasColumnName("case_id");
            e.Property(x => x.FieldKey).HasColumnName("field_key");
            e.Property(x => x.Action).HasColumnName("action");
            e.Property(x => x.ActorId).HasColumnName("actor_id");
            e.Property(x => x.ActorType).HasColumnName("actor_type");
            e.Property(x => x.CorrelationId).HasColumnName("correlation_id");
            e.Property(x => x.Reason).HasColumnName("reason");
            e.Property(x => x.DetailsJson).HasColumnName("details_json").HasColumnType("jsonb");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.Entity<DossierFeedbackEntity>(e =>
        {
            e.ToTable("dossier_feedback");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.CaseId).HasColumnName("case_id");
            e.Property(x => x.UserPhone).HasColumnName("user_phone");
            e.Property(x => x.Rating).HasColumnName("rating");
            e.Property(x => x.Comment).HasColumnName("comment");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.Entity<RoleDocumentEntity>(e =>
        {
            e.ToTable("role_documents");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.OwnerUserId).HasColumnName("owner_user_id");
            e.Property(x => x.OwnerPhone).HasColumnName("owner_phone");
            e.Property(x => x.CardId).HasColumnName("card_id");
            e.Property(x => x.CaseId).HasColumnName("case_id");
            e.Property(x => x.FieldKey).HasColumnName("field_key");
            e.Property(x => x.FileName).HasColumnName("file_name");
            e.Property(x => x.StorageKey).HasColumnName("storage_key");
            e.Property(x => x.MimeType).HasColumnName("mime_type");
            e.Property(x => x.ByteSize).HasColumnName("byte_size");
            e.Property(x => x.Sha256Hash).HasColumnName("sha256_hash");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.Entity<RoleQaSessionEntity>(e =>
        {
            e.ToTable("role_qa_sessions");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.UserPhone).HasColumnName("user_phone");
            e.Property(x => x.InitialDescription).HasColumnName("initial_description");
            e.Property(x => x.Status).HasColumnName("status");
            e.Property(x => x.ActivityCardId).HasColumnName("activity_card_id");
            e.Property(x => x.QuestionsJson).HasColumnName("questions_json").HasColumnType("jsonb");
            e.Property(x => x.AnswersJson).HasColumnName("answers_json").HasColumnType("jsonb");
            e.Property(x => x.RecommendationsJson).HasColumnName("recommendations_json").HasColumnType("jsonb");
            e.Property(x => x.SavedSelectionJson).HasColumnName("saved_selection_json").HasColumnType("jsonb");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
            e.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at_utc");
        });

        modelBuilder.ConfigureOutboxInbox();
    }
}

public sealed class SkillCatalogEntity
{
    public string Id { get; set; } = string.Empty;
    public string Role { get; set; } = string.Empty;
    public string Domain { get; set; } = string.Empty;
    public string Specialty { get; set; } = string.Empty;
    public string Tendency { get; set; } = string.Empty;
    public string SkillTitle { get; set; } = string.Empty;
    public string RequiredDocs { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string VerificationRulesJson { get; set; } = "{}";
    public bool Active { get; set; } = true;
    public int SortOrder { get; set; }
    public int Version { get; set; } = 1;
    public string? LegacyId { get; set; }
    public string MetadataJson { get; set; } = "{}";
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class DossierCaseEntity
{
    public string Id { get; set; } = string.Empty;
    public string ActivityCardId { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public string UserPhone { get; set; } = string.Empty;
    public string ActivityTitle { get; set; } = string.Empty;
    public string CaseStatus { get; set; } = "ready_for_human_review";
    public int PolicyVersion { get; set; } = 1;
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class VerificationQueueItemEntity
{
    public string FieldItemId { get; set; } = string.Empty;
    public string CaseId { get; set; } = string.Empty;
    public string ActivityCardId { get; set; } = string.Empty;
    public string FieldKey { get; set; } = string.Empty;
    public string Status { get; set; } = "ai_inferred";
    public decimal ConfidencePct { get; set; }
    public string? ReviewerId { get; set; }
    public string? ReviewerNote { get; set; }
    public DateTimeOffset? ReviewedAtUtc { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class EvidenceRecordEntity
{
    public string EvidenceId { get; set; } = string.Empty;
    public string CaseId { get; set; } = string.Empty;
    public string FieldKey { get; set; } = string.Empty;
    public string SourceType { get; set; } = "user_text";
    public string SourceReference { get; set; } = string.Empty;
    public string Claim { get; set; } = string.Empty;
    public decimal ReliabilityScore { get; set; }
    public decimal DirectnessScore { get; set; }
    public decimal FreshnessScore { get; set; }
    public string ContradictionStatus { get; set; } = "none";
    public string PrivacyStatus { get; set; } = "sanitized";
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class DossierPolicyVersionEntity
{
    public int Version { get; set; }
    public string PolicyJson { get; set; } = "{}";
    public string ChangedBy { get; set; } = "system";
    public string Reason { get; set; } = string.Empty;
    public bool IsActive { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class DossierNotificationEntity
{
    public string Id { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public string UserPhone { get; set; } = string.Empty;
    public string CardId { get; set; } = string.Empty;
    public string CaseId { get; set; } = string.Empty;
    public string FieldKey { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string Status { get; set; } = "info";
    public string? ActionUrl { get; set; }
    public DateTimeOffset? ReadAtUtc { get; set; }
    public DateTimeOffset? DismissedAtUtc { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class DossierAuditLogEntity
{
    public string Id { get; set; } = string.Empty;
    public string CaseId { get; set; } = string.Empty;
    public string FieldKey { get; set; } = string.Empty;
    public string Action { get; set; } = string.Empty;
    public string ActorId { get; set; } = string.Empty;
    public string ActorType { get; set; } = "human";
    public string CorrelationId { get; set; } = string.Empty;
    public string Reason { get; set; } = string.Empty;
    public string DetailsJson { get; set; } = "{}";
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class DossierFeedbackEntity
{
    public string Id { get; set; } = string.Empty;
    public string CaseId { get; set; } = string.Empty;
    public string UserPhone { get; set; } = string.Empty;
    public int Rating { get; set; }
    public string Comment { get; set; } = string.Empty;
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class RoleDocumentEntity
{
    public string Id { get; set; } = string.Empty;
    public string OwnerUserId { get; set; } = string.Empty;
    public string OwnerPhone { get; set; } = string.Empty;
    public string CardId { get; set; } = string.Empty;
    public string CaseId { get; set; } = string.Empty;
    public string FieldKey { get; set; } = string.Empty;
    public string FileName { get; set; } = string.Empty;
    public string StorageKey { get; set; } = string.Empty;
    public string MimeType { get; set; } = string.Empty;
    public long ByteSize { get; set; }
    public string Sha256Hash { get; set; } = string.Empty;
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class RoleQaSessionEntity
{
    public string Id { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public string UserPhone { get; set; } = string.Empty;
    public string InitialDescription { get; set; } = string.Empty;
    public string Status { get; set; } = "in_progress";
    public string? ActivityCardId { get; set; }
    public string QuestionsJson { get; set; } = "[]";
    public string AnswersJson { get; set; } = "[]";
    public string RecommendationsJson { get; set; } = "[]";
    public string? SavedSelectionJson { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}
