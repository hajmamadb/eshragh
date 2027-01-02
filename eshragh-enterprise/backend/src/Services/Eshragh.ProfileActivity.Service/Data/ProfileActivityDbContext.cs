using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.ProfileActivity.Service.Data;

public sealed class ProfileActivityDbContext(DbContextOptions<ProfileActivityDbContext> options) : DbContext(options)
{
    public DbSet<ActivityCardEntity> ActivityCards => Set<ActivityCardEntity>();
    public DbSet<GroupEntity> Groups => Set<GroupEntity>();
    public DbSet<GroupMemberEntity> GroupMembers => Set<GroupMemberEntity>();
    public DbSet<GroupMediaEntity> GroupMedia => Set<GroupMediaEntity>();
    public DbSet<CollaborationRequestEntity> CollaborationRequests => Set<CollaborationRequestEntity>();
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

        modelBuilder.Entity<GroupEntity>(e =>
        {
            e.ToTable("groups");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.Slug).HasColumnName("slug");
            e.Property(x => x.Name).HasColumnName("name");
            e.Property(x => x.Description).HasColumnName("description");
            e.Property(x => x.Category).HasColumnName("category");
            e.Property(x => x.Province).HasColumnName("province");
            e.Property(x => x.CoverPreset).HasColumnName("cover_preset");
            e.Property(x => x.OwnerUserId).HasColumnName("owner_user_id");
            e.Property(x => x.OwnerPhone).HasColumnName("owner_phone");
            e.Property(x => x.IsActive).HasColumnName("is_active");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
            e.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at_utc");
        });

        modelBuilder.Entity<GroupMemberEntity>(e =>
        {
            e.ToTable("group_members");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.GroupId).HasColumnName("group_id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.UserPhone).HasColumnName("user_phone");
            e.Property(x => x.FullName).HasColumnName("full_name");
            e.Property(x => x.MemberRole).HasColumnName("member_role");
            e.Property(x => x.JoinedAtUtc).HasColumnName("joined_at_utc");
        });

        modelBuilder.Entity<GroupMediaEntity>(e =>
        {
            e.ToTable("group_media");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.GroupId).HasColumnName("group_id");
            e.Property(x => x.Title).HasColumnName("title");
            e.Property(x => x.MediaType).HasColumnName("media_type");
            e.Property(x => x.Url).HasColumnName("url");
            e.Property(x => x.UploadedBy).HasColumnName("uploaded_by");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.Entity<CollaborationRequestEntity>(e =>
        {
            e.ToTable("collaboration_requests");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.SenderUserId).HasColumnName("sender_user_id");
            e.Property(x => x.SenderPhone).HasColumnName("sender_phone");
            e.Property(x => x.SenderName).HasColumnName("sender_name");
            e.Property(x => x.TargetUserId).HasColumnName("target_user_id");
            e.Property(x => x.TargetPhone).HasColumnName("target_phone");
            e.Property(x => x.TargetCardId).HasColumnName("target_card_id");
            e.Property(x => x.Message).HasColumnName("message");
            e.Property(x => x.Status).HasColumnName("status");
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

public sealed class GroupEntity
{
    public string Id { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public string Province { get; set; } = string.Empty;
    public string CoverPreset { get; set; } = "classic-navy";
    public string OwnerUserId { get; set; } = string.Empty;
    public string OwnerPhone { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class GroupMemberEntity
{
    public string Id { get; set; } = string.Empty;
    public string GroupId { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public string UserPhone { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string MemberRole { get; set; } = "member";
    public DateTimeOffset JoinedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class GroupMediaEntity
{
    public string Id { get; set; } = string.Empty;
    public string GroupId { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string MediaType { get; set; } = "image";
    public string Url { get; set; } = string.Empty;
    public string UploadedBy { get; set; } = string.Empty;
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class CollaborationRequestEntity
{
    public string Id { get; set; } = string.Empty;
    public string SenderUserId { get; set; } = string.Empty;
    public string SenderPhone { get; set; } = string.Empty;
    public string SenderName { get; set; } = string.Empty;
    public string TargetUserId { get; set; } = string.Empty;
    public string TargetPhone { get; set; } = string.Empty;
    public string TargetCardId { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string Status { get; set; } = "pending";
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}
