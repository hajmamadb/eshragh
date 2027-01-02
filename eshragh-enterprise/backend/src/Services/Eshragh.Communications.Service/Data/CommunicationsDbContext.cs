using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.Communications.Service.Data;

public sealed class CommunicationsDbContext(DbContextOptions<CommunicationsDbContext> options) : DbContext(options)
{
    public DbSet<AnnouncementEntity> Announcements => Set<AnnouncementEntity>();
    public DbSet<SupportTicketEntity> SupportTickets => Set<SupportTicketEntity>();
    public DbSet<DirectThreadEntity> DirectThreads => Set<DirectThreadEntity>();
    public DbSet<DirectMessageEntity> DirectMessages => Set<DirectMessageEntity>();
    public DbSet<UserNotificationEntity> UserNotifications => Set<UserNotificationEntity>();
    public DbSet<OutboxMessageEntity> OutboxMessages => Set<OutboxMessageEntity>();
    public DbSet<InboxMessageEntity> InboxMessages => Set<InboxMessageEntity>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<AnnouncementEntity>(e =>
        {
            e.ToTable("announcements");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.Title).HasColumnName("title");
            e.Property(x => x.Body).HasColumnName("body");
            e.Property(x => x.SendViaBale).HasColumnName("send_via_bale");
            e.Property(x => x.CreatedBy).HasColumnName("created_by");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.Entity<SupportTicketEntity>(e =>
        {
            e.ToTable("support_tickets");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.TrackingCode).HasColumnName("tracking_code");
            e.Property(x => x.ReporterPhone).HasColumnName("reporter_phone");
            e.Property(x => x.ReporterName).HasColumnName("reporter_name");
            e.Property(x => x.Subject).HasColumnName("subject");
            e.Property(x => x.Description).HasColumnName("description");
            e.Property(x => x.Status).HasColumnName("status");
            e.Property(x => x.AdminNote).HasColumnName("admin_note");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
            e.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at_utc");
        });

        modelBuilder.Entity<DirectThreadEntity>(e =>
        {
            e.ToTable("direct_threads");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.ParticipantOnePhone).HasColumnName("participant_one_phone");
            e.Property(x => x.ParticipantTwoPhone).HasColumnName("participant_two_phone");
            e.Property(x => x.Subject).HasColumnName("subject");
            e.Property(x => x.ArchivedByOne).HasColumnName("archived_by_one");
            e.Property(x => x.ArchivedByTwo).HasColumnName("archived_by_two");
            e.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at_utc");
        });

        modelBuilder.Entity<DirectMessageEntity>(e =>
        {
            e.ToTable("direct_messages");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.ThreadId).HasColumnName("thread_id");
            e.Property(x => x.SenderPhone).HasColumnName("sender_phone");
            e.Property(x => x.RecipientPhone).HasColumnName("recipient_phone");
            e.Property(x => x.BodyText).HasColumnName("body_text");
            e.Property(x => x.SentAtUtc).HasColumnName("sent_at_utc");
            e.Property(x => x.ReadAtUtc).HasColumnName("read_at_utc");
        });

        modelBuilder.Entity<UserNotificationEntity>(e =>
        {
            e.ToTable("user_notifications");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.UserPhone).HasColumnName("user_phone");
            e.Property(x => x.Category).HasColumnName("category");
            e.Property(x => x.Title).HasColumnName("title");
            e.Property(x => x.Body).HasColumnName("body");
            e.Property(x => x.Severity).HasColumnName("severity");
            e.Property(x => x.ActionUrl).HasColumnName("action_url");
            e.Property(x => x.RelatedEntityId).HasColumnName("related_entity_id");
            e.Property(x => x.ReadAtUtc).HasColumnName("read_at_utc");
            e.Property(x => x.DismissedAtUtc).HasColumnName("dismissed_at_utc");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.ConfigureOutboxInbox();
    }
}

public sealed class AnnouncementEntity
{
    public string Id { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;
    public bool SendViaBale { get; set; }
    public string CreatedBy { get; set; } = "مدیر سامانه";
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class SupportTicketEntity
{
    public string Id { get; set; } = string.Empty;
    public string TrackingCode { get; set; } = string.Empty;
    public string ReporterPhone { get; set; } = string.Empty;
    public string ReporterName { get; set; } = string.Empty;
    public string Subject { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string Status { get; set; } = "new";
    public string? AdminNote { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class DirectThreadEntity
{
    public string Id { get; set; } = string.Empty;
    public string ParticipantOnePhone { get; set; } = string.Empty;
    public string ParticipantTwoPhone { get; set; } = string.Empty;
    public string Subject { get; set; } = string.Empty;
    public bool ArchivedByOne { get; set; }
    public bool ArchivedByTwo { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class DirectMessageEntity
{
    public string Id { get; set; } = string.Empty;
    public string ThreadId { get; set; } = string.Empty;
    public string SenderPhone { get; set; } = string.Empty;
    public string RecipientPhone { get; set; } = string.Empty;
    public string BodyText { get; set; } = string.Empty;
    public DateTimeOffset SentAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? ReadAtUtc { get; set; }
}

public sealed class UserNotificationEntity
{
    public string Id { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public string UserPhone { get; set; } = string.Empty;
    public string Category { get; set; } = "system";
    public string Title { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;
    public string Severity { get; set; } = "info";
    public string? ActionUrl { get; set; }
    public string? RelatedEntityId { get; set; }
    public DateTimeOffset? ReadAtUtc { get; set; }
    public DateTimeOffset? DismissedAtUtc { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}
