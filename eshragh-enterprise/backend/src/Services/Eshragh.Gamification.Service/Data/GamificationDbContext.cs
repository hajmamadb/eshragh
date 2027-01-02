using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.Gamification.Service.Data;

public sealed class GamificationDbContext(DbContextOptions<GamificationDbContext> options) : DbContext(options)
{
    public DbSet<PointLedgerEntity> PointLedger => Set<PointLedgerEntity>();
    public DbSet<ProcessedIdempotencyKeyEntity> ProcessedKeys => Set<ProcessedIdempotencyKeyEntity>();
    public DbSet<GamificationConfigEntity> Configs => Set<GamificationConfigEntity>();
    public DbSet<GamificationUserBadgeEntity> UserBadges => Set<GamificationUserBadgeEntity>();
    public DbSet<GamificationApprovalEntity> Approvals => Set<GamificationApprovalEntity>();
    public DbSet<GamificationFraudAlertEntity> FraudAlerts => Set<GamificationFraudAlertEntity>();
    public DbSet<GamificationAuditEntity> AuditLogs => Set<GamificationAuditEntity>();
    public DbSet<OutboxMessageEntity> OutboxMessages => Set<OutboxMessageEntity>();
    public DbSet<InboxMessageEntity> InboxMessages => Set<InboxMessageEntity>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<PointLedgerEntity>(e =>
        {
            e.ToTable("point_ledger");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.EventType).HasColumnName("event_type");
            e.Property(x => x.PointType).HasColumnName("point_type");
            e.Property(x => x.Amount).HasColumnName("amount");
            e.Property(x => x.Status).HasColumnName("status");
            e.Property(x => x.Reason).HasColumnName("reason");
            e.Property(x => x.SourceId).HasColumnName("source_id");
            e.Property(x => x.IdempotencyKey).HasColumnName("idempotency_key");
            e.Property(x => x.PayloadJson).HasColumnName("payload_json").HasColumnType("jsonb");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
            e.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at_utc");
        });

        modelBuilder.Entity<ProcessedIdempotencyKeyEntity>(e =>
        {
            e.ToTable("processed_idempotency_keys");
            e.HasKey(x => x.IdempotencyKey);
            e.Property(x => x.IdempotencyKey).HasColumnName("idempotency_key");
            e.Property(x => x.ProcessedAtUtc).HasColumnName("processed_at_utc");
        });

        modelBuilder.Entity<GamificationConfigEntity>(e =>
        {
            e.ToTable("gamification_configs");
            e.HasKey(x => new { x.CollectionName, x.ItemId });
            e.Property(x => x.CollectionName).HasColumnName("collection_name");
            e.Property(x => x.ItemId).HasColumnName("item_id");
            e.Property(x => x.PayloadJson).HasColumnName("payload_json").HasColumnType("jsonb");
            e.Property(x => x.Active).HasColumnName("active");
            e.Property(x => x.SortOrder).HasColumnName("sort_order");
            e.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at_utc");
        });

        modelBuilder.Entity<GamificationUserBadgeEntity>(e =>
        {
            e.ToTable("gamification_user_badges");
            e.HasKey(x => x.GrantId);
            e.Property(x => x.GrantId).HasColumnName("grant_id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.BadgeId).HasColumnName("badge_id");
            e.Property(x => x.Status).HasColumnName("status");
            e.Property(x => x.Reason).HasColumnName("reason");
            e.Property(x => x.SourceEventId).HasColumnName("source_event_id");
            e.Property(x => x.GrantedAtUtc).HasColumnName("granted_at_utc");
            e.Property(x => x.RevokedAtUtc).HasColumnName("revoked_at_utc");
        });

        modelBuilder.Entity<GamificationApprovalEntity>(e =>
        {
            e.ToTable("gamification_approvals");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.ApprovalType).HasColumnName("approval_type");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.TargetId).HasColumnName("target_id");
            e.Property(x => x.PointsReward).HasColumnName("points_reward");
            e.Property(x => x.Status).HasColumnName("status");
            e.Property(x => x.ReviewerId).HasColumnName("reviewer_id");
            e.Property(x => x.ReviewerNote).HasColumnName("reviewer_note");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
            e.Property(x => x.DecidedAtUtc).HasColumnName("decided_at_utc");
        });

        modelBuilder.Entity<GamificationFraudAlertEntity>(e =>
        {
            e.ToTable("gamification_fraud_alerts");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.Severity).HasColumnName("severity");
            e.Property(x => x.Reason).HasColumnName("reason");
            e.Property(x => x.Status).HasColumnName("status");
            e.Property(x => x.ResolutionNote).HasColumnName("resolution_note");
            e.Property(x => x.ResolvedBy).HasColumnName("resolved_by");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
            e.Property(x => x.ResolvedAtUtc).HasColumnName("resolved_at_utc");
        });

        modelBuilder.Entity<GamificationAuditEntity>(e =>
        {
            e.ToTable("gamification_audit_logs");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.Action).HasColumnName("action");
            e.Property(x => x.EntityType).HasColumnName("entity_type");
            e.Property(x => x.EntityId).HasColumnName("entity_id");
            e.Property(x => x.ActorId).HasColumnName("actor_id");
            e.Property(x => x.DetailsJson).HasColumnName("details_json").HasColumnType("jsonb");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.ConfigureOutboxInbox();
    }
}

public sealed class PointLedgerEntity
{
    public string Id { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public string EventType { get; set; } = string.Empty;
    public string PointType { get; set; } = "xp";
    public int Amount { get; set; }
    public string Status { get; set; } = "active";
    public string Reason { get; set; } = string.Empty;
    public string? SourceId { get; set; }
    public string? IdempotencyKey { get; set; }
    public string PayloadJson { get; set; } = "{}";
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class ProcessedIdempotencyKeyEntity
{
    public string IdempotencyKey { get; set; } = string.Empty;
    public DateTimeOffset ProcessedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class GamificationConfigEntity
{
    public string CollectionName { get; set; } = string.Empty;
    public string ItemId { get; set; } = string.Empty;
    public string PayloadJson { get; set; } = "{}";
    public bool Active { get; set; } = true;
    public int SortOrder { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class GamificationUserBadgeEntity
{
    public string GrantId { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public string BadgeId { get; set; } = string.Empty;
    public string Status { get; set; } = "active";
    public string Reason { get; set; } = string.Empty;
    public string? SourceEventId { get; set; }
    public DateTimeOffset GrantedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? RevokedAtUtc { get; set; }
}

public sealed class GamificationApprovalEntity
{
    public string Id { get; set; } = string.Empty;
    public string ApprovalType { get; set; } = "mission";
    public string UserId { get; set; } = string.Empty;
    public string TargetId { get; set; } = string.Empty;
    public int PointsReward { get; set; }
    public string Status { get; set; } = "pending";
    public string? ReviewerId { get; set; }
    public string? ReviewerNote { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? DecidedAtUtc { get; set; }
}

public sealed class GamificationFraudAlertEntity
{
    public string Id { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public string Severity { get; set; } = "medium";
    public string Reason { get; set; } = string.Empty;
    public string Status { get; set; } = "open";
    public string? ResolutionNote { get; set; }
    public string? ResolvedBy { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? ResolvedAtUtc { get; set; }
}

public sealed class GamificationAuditEntity
{
    public string Id { get; set; } = string.Empty;
    public string Action { get; set; } = string.Empty;
    public string EntityType { get; set; } = string.Empty;
    public string EntityId { get; set; } = string.Empty;
    public string ActorId { get; set; } = string.Empty;
    public string DetailsJson { get; set; } = "{}";
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}
