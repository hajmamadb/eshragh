using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.Gamification.Service.Data;

public sealed class GamificationDbContext(DbContextOptions<GamificationDbContext> options) : DbContext(options)
{
    public DbSet<PointLedgerEntity> PointLedger => Set<PointLedgerEntity>();
    public DbSet<ProcessedIdempotencyKeyEntity> ProcessedKeys => Set<ProcessedIdempotencyKeyEntity>();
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
