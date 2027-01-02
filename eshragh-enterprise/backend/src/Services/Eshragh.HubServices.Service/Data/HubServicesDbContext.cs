using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.HubServices.Service.Data;

public sealed class HubServicesDbContext(DbContextOptions<HubServicesDbContext> options) : DbContext(options)
{
    public DbSet<HubServiceEntity> Services => Set<HubServiceEntity>();
    public DbSet<HubServiceRequestEntity> Requests => Set<HubServiceRequestEntity>();
    public DbSet<OutboxMessageEntity> OutboxMessages => Set<OutboxMessageEntity>();
    public DbSet<InboxMessageEntity> InboxMessages => Set<InboxMessageEntity>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<HubServiceEntity>(e =>
        {
            e.ToTable("hub_services");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.Title).HasColumnName("title");
            e.Property(x => x.Category).HasColumnName("category");
            e.Property(x => x.CostBaha).HasColumnName("cost_baha");
            e.Property(x => x.CapacityLabel).HasColumnName("capacity_label");
            e.Property(x => x.Summary).HasColumnName("summary");
            e.Property(x => x.TagsJson).HasColumnName("tags_json").HasColumnType("jsonb");
            e.Property(x => x.Status).HasColumnName("status");
            e.Property(x => x.SortOrder).HasColumnName("sort_order");
            e.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at_utc");
        });

        modelBuilder.Entity<HubServiceRequestEntity>(e =>
        {
            e.ToTable("hub_service_requests");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.ServiceId).HasColumnName("service_id");
            e.Property(x => x.ServiceTitle).HasColumnName("service_title");
            e.Property(x => x.UserPhone).HasColumnName("user_phone");
            e.Property(x => x.Note).HasColumnName("note");
            e.Property(x => x.Status).HasColumnName("status");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.ConfigureOutboxInbox();
    }
}

public sealed class HubServiceEntity
{
    public string Id { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public int CostBaha { get; set; }
    public string? CapacityLabel { get; set; }
    public string Summary { get; set; } = string.Empty;
    public string TagsJson { get; set; } = "[]";
    public string Status { get; set; } = "active";
    public int SortOrder { get; set; } = 100;
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class HubServiceRequestEntity
{
    public string Id { get; set; } = string.Empty;
    public string ServiceId { get; set; } = string.Empty;
    public string ServiceTitle { get; set; } = string.Empty;
    public string UserPhone { get; set; } = string.Empty;
    public string? Note { get; set; }
    public string Status { get; set; } = "pending";
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}
