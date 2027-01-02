using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.AdminOps.Service.Data;

public sealed class AdminOpsDbContext(DbContextOptions<AdminOpsDbContext> options) : DbContext(options)
{
    public DbSet<PolicyVersionEntity> PolicyVersions => Set<PolicyVersionEntity>();
    public DbSet<AuditLogEntity> AuditLogs => Set<AuditLogEntity>();
    public DbSet<AiModelConfigEntity> AiModels => Set<AiModelConfigEntity>();
    public DbSet<IntegrationConfigEntity> Integrations => Set<IntegrationConfigEntity>();
    public DbSet<IntegrationDeliveryLogEntity> DeliveryLogs => Set<IntegrationDeliveryLogEntity>();
    public DbSet<OutboxMessageEntity> OutboxMessages => Set<OutboxMessageEntity>();
    public DbSet<InboxMessageEntity> InboxMessages => Set<InboxMessageEntity>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<PolicyVersionEntity>(e =>
        {
            e.ToTable("policy_versions");
            e.HasKey(x => x.Version);
            e.Property(x => x.Version).HasColumnName("version");
            e.Property(x => x.RequireHumanFinalApprove).HasColumnName("require_human_final_approve");
            e.Property(x => x.OfficialCatalogTarget).HasColumnName("official_catalog_target");
            e.Property(x => x.ContentWeight).HasColumnName("content_weight");
            e.Property(x => x.MediumWeight).HasColumnName("medium_weight");
            e.Property(x => x.QualityWeight).HasColumnName("quality_weight");
            e.Property(x => x.ImpactWeight).HasColumnName("impact_weight");
            e.Property(x => x.OtpLength).HasColumnName("otp_length");
            e.Property(x => x.BaleTwoStepEnabled).HasColumnName("bale_two_step_enabled");
            e.Property(x => x.BaleMagicLinkTtlSeconds).HasColumnName("bale_magic_link_ttl_seconds");
            e.Property(x => x.RegistrationPoints).HasColumnName("registration_points");
            e.Property(x => x.ProfileCompletedPoints).HasColumnName("profile_completed_points");
            e.Property(x => x.FirstActivityPoints).HasColumnName("first_activity_points");
            e.Property(x => x.UpdatedBy).HasColumnName("updated_by");
            e.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at_utc");
        });

        modelBuilder.Entity<AuditLogEntity>(e =>
        {
            e.ToTable("audit_logs");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.EntityType).HasColumnName("entity_type");
            e.Property(x => x.EntityId).HasColumnName("entity_id");
            e.Property(x => x.EventType).HasColumnName("event_type");
            e.Property(x => x.Actor).HasColumnName("actor");
            e.Property(x => x.Summary).HasColumnName("summary");
            e.Property(x => x.MetadataJson).HasColumnName("metadata_json").HasColumnType("jsonb");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.Entity<AiModelConfigEntity>(e =>
        {
            e.ToTable("ai_model_configs");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.Provider).HasColumnName("provider");
            e.Property(x => x.ModelName).HasColumnName("model_name");
            e.Property(x => x.DisplayName).HasColumnName("display_name");
            e.Property(x => x.EndpointUrl).HasColumnName("endpoint_url");
            e.Property(x => x.Enabled).HasColumnName("enabled");
            e.Property(x => x.IsDefault).HasColumnName("is_default");
            e.Property(x => x.ApiKeyEnvName).HasColumnName("api_key_env_name");
            e.Property(x => x.MaxTokens).HasColumnName("max_tokens");
            e.Property(x => x.Temperature).HasColumnName("temperature");
            e.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at_utc");
        });

        modelBuilder.Entity<IntegrationConfigEntity>(e =>
        {
            e.ToTable("integration_configs");
            e.HasKey(x => x.Provider);
            e.Property(x => x.Provider).HasColumnName("provider");
            e.Property(x => x.Enabled).HasColumnName("enabled");
            e.Property(x => x.SettingsJson).HasColumnName("settings_json").HasColumnType("jsonb");
            e.Property(x => x.UpdatedBy).HasColumnName("updated_by");
            e.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at_utc");
        });

        modelBuilder.Entity<IntegrationDeliveryLogEntity>(e =>
        {
            e.ToTable("integration_delivery_logs");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.Provider).HasColumnName("provider");
            e.Property(x => x.Operation).HasColumnName("operation");
            e.Property(x => x.TargetMasked).HasColumnName("target_masked");
            e.Property(x => x.Success).HasColumnName("success");
            e.Property(x => x.Summary).HasColumnName("summary");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.ConfigureOutboxInbox();
    }
}

public sealed class PolicyVersionEntity
{
    public int Version { get; set; }
    public bool RequireHumanFinalApprove { get; set; } = true;
    public int OfficialCatalogTarget { get; set; } = 301;
    public int ContentWeight { get; set; } = 30;
    public int MediumWeight { get; set; } = 20;
    public int QualityWeight { get; set; } = 30;
    public int ImpactWeight { get; set; } = 20;
    public int OtpLength { get; set; } = 4;
    public bool BaleTwoStepEnabled { get; set; } = true;
    public int BaleMagicLinkTtlSeconds { get; set; } = 60;
    public int RegistrationPoints { get; set; } = 5;
    public int ProfileCompletedPoints { get; set; } = 10;
    public int FirstActivityPoints { get; set; } = 20;
    public string UpdatedBy { get; set; } = "system";
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class AuditLogEntity
{
    public string Id { get; set; } = string.Empty;
    public string EntityType { get; set; } = "system";
    public string EntityId { get; set; } = string.Empty;
    public string EventType { get; set; } = string.Empty;
    public string Actor { get; set; } = "system";
    public string Summary { get; set; } = string.Empty;
    public string MetadataJson { get; set; } = "{}";
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class AiModelConfigEntity
{
    public string Id { get; set; } = string.Empty;
    public string Provider { get; set; } = "openai";
    public string ModelName { get; set; } = string.Empty;
    public string DisplayName { get; set; } = string.Empty;
    public string EndpointUrl { get; set; } = string.Empty;
    public bool Enabled { get; set; }
    public bool IsDefault { get; set; }
    public string ApiKeyEnvName { get; set; } = "AI_API_KEY";
    public int MaxTokens { get; set; } = 2048;
    public decimal Temperature { get; set; } = 0.2m;
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class IntegrationConfigEntity
{
    public string Provider { get; set; } = string.Empty;
    public bool Enabled { get; set; }
    public string SettingsJson { get; set; } = "{}";
    public string UpdatedBy { get; set; } = "system";
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class IntegrationDeliveryLogEntity
{
    public string Id { get; set; } = string.Empty;
    public string Provider { get; set; } = string.Empty;
    public string Operation { get; set; } = string.Empty;
    public string TargetMasked { get; set; } = string.Empty;
    public bool Success { get; set; }
    public string Summary { get; set; } = string.Empty;
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}
