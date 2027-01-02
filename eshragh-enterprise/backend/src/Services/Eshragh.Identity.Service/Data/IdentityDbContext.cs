using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.Identity.Service.Data;

public sealed class IdentityDbContext(DbContextOptions<IdentityDbContext> options) : DbContext(options)
{
    public DbSet<UserEntity> Users => Set<UserEntity>();
    public DbSet<BaleChatLinkEntity> BaleChatLinks => Set<BaleChatLinkEntity>();
    public DbSet<BaleCallbackIntentEntity> BaleCallbackIntents => Set<BaleCallbackIntentEntity>();
    public DbSet<BaleMagicLinkEntity> BaleMagicLinks => Set<BaleMagicLinkEntity>();
    public DbSet<AuthSessionEntity> AuthSessions => Set<AuthSessionEntity>();
    public DbSet<OutboxMessageEntity> OutboxMessages => Set<OutboxMessageEntity>();
    public DbSet<InboxMessageEntity> InboxMessages => Set<InboxMessageEntity>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<UserEntity>(e =>
        {
            e.ToTable("users");
            e.HasKey(x => x.UserId);
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.Phone).HasColumnName("phone");
            e.Property(x => x.FullName).HasColumnName("full_name");
            e.Property(x => x.Username).HasColumnName("username");
            e.Property(x => x.Province).HasColumnName("province");
            e.Property(x => x.RoleLabel).HasColumnName("role_label");
            e.Property(x => x.AccessRole).HasColumnName("access_role");
            e.Property(x => x.ShahkarVerified).HasColumnName("shahkar_verified");
            e.Property(x => x.PasswordHash).HasColumnName("password_hash");
            e.Property(x => x.PasswordSalt).HasColumnName("password_salt");
            e.Property(x => x.Bio).HasColumnName("bio");
            e.Property(x => x.CoverPreset).HasColumnName("cover_preset");
            e.Property(x => x.AvatarUrl).HasColumnName("avatar_url");
            e.Property(x => x.ProfileCompleted).HasColumnName("profile_completed");
            e.Property(x => x.NationalIdHash).HasColumnName("national_id_hash");
            e.Property(x => x.PasskeysJson).HasColumnName("passkeys_json").HasColumnType("jsonb");
            e.Property(x => x.ShahkarVerifiedAtUtc).HasColumnName("shahkar_verified_at_utc");
            e.Property(x => x.ProfileJson).HasColumnName("profile_json").HasColumnType("jsonb");
            e.Property(x => x.LastLoginAtUtc).HasColumnName("last_login_at_utc");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
            e.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at_utc");
        });

        modelBuilder.Entity<BaleChatLinkEntity>(e =>
        {
            e.ToTable("bale_chat_links");
            e.HasKey(x => x.Phone);
            e.Property(x => x.Phone).HasColumnName("phone");
            e.Property(x => x.ChatId).HasColumnName("chat_id");
            e.Property(x => x.LinkedAtUtc).HasColumnName("linked_at_utc");
        });

        modelBuilder.Entity<BaleCallbackIntentEntity>(e =>
        {
            e.ToTable("bale_callback_intents");
            e.HasKey(x => x.IntentId);
            e.Property(x => x.IntentId).HasColumnName("intent_id");
            e.Property(x => x.Phone).HasColumnName("phone");
            e.Property(x => x.ChatId).HasColumnName("chat_id");
            e.Property(x => x.TargetPath).HasColumnName("target_path");
            e.Property(x => x.Purpose).HasColumnName("purpose");
            e.Property(x => x.ExpiresAtUtc).HasColumnName("expires_at_utc");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.Entity<BaleMagicLinkEntity>(e =>
        {
            e.ToTable("bale_magic_links");
            e.HasKey(x => x.Code);
            e.Property(x => x.Code).HasColumnName("code");
            e.Property(x => x.Phone).HasColumnName("phone");
            e.Property(x => x.ChatId).HasColumnName("chat_id");
            e.Property(x => x.TargetPath).HasColumnName("target_path");
            e.Property(x => x.Purpose).HasColumnName("purpose");
            e.Property(x => x.UsedCount).HasColumnName("used_count");
            e.Property(x => x.MaxUses).HasColumnName("max_uses");
            e.Property(x => x.ExpiresAtUtc).HasColumnName("expires_at_utc");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.Entity<AuthSessionEntity>(e =>
        {
            e.ToTable("auth_sessions");
            e.HasKey(x => x.TokenHash);
            e.Property(x => x.TokenHash).HasColumnName("token_hash");
            e.Property(x => x.SessionId).HasColumnName("session_id");
            e.Property(x => x.Phone).HasColumnName("phone");
            e.Property(x => x.UserAgent).HasColumnName("user_agent");
            e.Property(x => x.IpAddress).HasColumnName("ip_address");
            e.Property(x => x.RevokedAtUtc).HasColumnName("revoked_at_utc");
            e.Property(x => x.LastSeenAtUtc).HasColumnName("last_seen_at_utc");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
            e.Property(x => x.ExpiresAtUtc).HasColumnName("expires_at_utc");
        });

        modelBuilder.ConfigureOutboxInbox();
    }
}

public sealed class UserEntity
{
    public string UserId { get; set; } = string.Empty;
    public string? Phone { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string Username { get; set; } = string.Empty;
    public string Province { get; set; } = string.Empty;
    public string RoleLabel { get; set; } = string.Empty;
    public string AccessRole { get; set; } = "user";
    public bool ShahkarVerified { get; set; }
    public string? PasswordHash { get; set; }
    public string? PasswordSalt { get; set; }
    public string Bio { get; set; } = string.Empty;
    public string CoverPreset { get; set; } = "classic-navy";
    public string AvatarUrl { get; set; } = string.Empty;
    public bool ProfileCompleted { get; set; }
    public string? NationalIdHash { get; set; }
    public string PasskeysJson { get; set; } = "[]";
    public DateTimeOffset? ShahkarVerifiedAtUtc { get; set; }
    public string ProfileJson { get; set; } = "{}";
    public DateTimeOffset? LastLoginAtUtc { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class BaleChatLinkEntity
{
    public string Phone { get; set; } = string.Empty;
    public string ChatId { get; set; } = string.Empty;
    public DateTimeOffset LinkedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class BaleCallbackIntentEntity
{
    public string IntentId { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string ChatId { get; set; } = string.Empty;
    public string TargetPath { get; set; } = "/notifications";
    public string Purpose { get; set; } = "notification";
    public DateTimeOffset ExpiresAtUtc { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class BaleMagicLinkEntity
{
    public string Code { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string ChatId { get; set; } = string.Empty;
    public string TargetPath { get; set; } = "/notifications";
    public string Purpose { get; set; } = "notification";
    public int UsedCount { get; set; }
    public int MaxUses { get; set; } = 1;
    public DateTimeOffset ExpiresAtUtc { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class AuthSessionEntity
{
    public string TokenHash { get; set; } = string.Empty;
    public string SessionId { get; set; } = Guid.NewGuid().ToString("N")[..12];
    public string Phone { get; set; } = string.Empty;
    public string UserAgent { get; set; } = string.Empty;
    public string IpAddress { get; set; } = string.Empty;
    public DateTimeOffset? RevokedAtUtc { get; set; }
    public DateTimeOffset? LastSeenAtUtc { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset ExpiresAtUtc { get; set; }
}
