using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.SmartDossier.Service.Data;

public sealed class SmartDossierDbContext(DbContextOptions<SmartDossierDbContext> options) : DbContext(options)
{
    public DbSet<SkillCatalogEntity> Catalog => Set<SkillCatalogEntity>();
    public DbSet<DossierCaseEntity> Cases => Set<DossierCaseEntity>();
    public DbSet<VerificationQueueItemEntity> QueueItems => Set<VerificationQueueItemEntity>();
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
