using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.ProfileActivity.Service.Data;

public sealed class ProfileActivityDbContext(DbContextOptions<ProfileActivityDbContext> options) : DbContext(options)
{
    public DbSet<ActivityCardEntity> ActivityCards => Set<ActivityCardEntity>();
    public DbSet<OutboxMessageEntity> OutboxMessages => Set<OutboxMessageEntity>();
    public DbSet<InboxMessageEntity> InboxMessages => Set<InboxMessageEntity>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<ActivityCardEntity>(e =>
        {
            e.ToTable("activity_cards");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.OwnerPhone).HasColumnName("owner_phone");
            e.Property(x => x.Title).HasColumnName("title");
            e.Property(x => x.Summary).HasColumnName("summary");
            e.Property(x => x.PrimaryRole).HasColumnName("primary_role");
            e.Property(x => x.Specialty).HasColumnName("specialty");
            e.Property(x => x.PublishStatus).HasColumnName("publish_status");
            e.Property(x => x.CardsCount).HasColumnName("cards_count");
            e.Property(x => x.SkillsJson).HasColumnName("skills_json").HasColumnType("jsonb");
            e.Property(x => x.ActivityJson).HasColumnName("activity_json").HasColumnType("jsonb");
            e.Property(x => x.ArchivedAtUtc).HasColumnName("archived_at_utc");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
            e.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at_utc");
        });

        modelBuilder.ConfigureOutboxInbox();
    }
}

public sealed class ActivityCardEntity
{
    public string Id { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public string OwnerPhone { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Summary { get; set; } = string.Empty;
    public string PrimaryRole { get; set; } = string.Empty;
    public string Specialty { get; set; } = string.Empty;
    public string PublishStatus { get; set; } = "pending_human_review";
    public int CardsCount { get; set; } = 1;
    public string SkillsJson { get; set; } = "[]";
    public string ActivityJson { get; set; } = "{}";
    public DateTimeOffset? ArchivedAtUtc { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}
