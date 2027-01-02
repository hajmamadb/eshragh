using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.Identity.Service.Data;

public sealed class IdentityDbContext(DbContextOptions<IdentityDbContext> options) : DbContext(options)
{
    public DbSet<UserEntity> Users => Set<UserEntity>();
    public DbSet<OtpChallengeEntity> OtpChallenges => Set<OtpChallengeEntity>();
    public DbSet<SmsDeliveryEntity> SmsDeliveries => Set<SmsDeliveryEntity>();
    public DbSet<BaleChatLinkEntity> BaleChatLinks => Set<BaleChatLinkEntity>();
    public DbSet<BalePhoneShareRequestEntity> BalePhoneShareRequests => Set<BalePhoneShareRequestEntity>();
    public DbSet<BaleLoginApprovalEntity> BaleLoginApprovals => Set<BaleLoginApprovalEntity>();
    public DbSet<BaleCallbackIntentEntity> BaleCallbackIntents => Set<BaleCallbackIntentEntity>();
    public DbSet<BaleMagicLinkEntity> BaleMagicLinks => Set<BaleMagicLinkEntity>();
    public DbSet<AuthSessionEntity> AuthSessions => Set<AuthSessionEntity>();
    public DbSet<AuthAuditLogEntity> AuthAuditLogs => Set<AuthAuditLogEntity>();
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
            e.Property(x => x.Nationality).HasColumnName("nationality");
            e.Property(x => x.IsNewUserPendingOnboarding).HasColumnName("is_new_user_pending_onboarding");
            e.Property(x => x.NationalIdHash).HasColumnName("national_id_hash");
            e.Property(x => x.PasskeysJson).HasColumnName("passkeys_json").HasColumnType("jsonb");
            e.Property(x => x.ShahkarVerifiedAtUtc).HasColumnName("shahkar_verified_at_utc");
            e.Property(x => x.ProfileJson).HasColumnName("profile_json").HasColumnType("jsonb");
            e.Property(x => x.LastLoginAtUtc).HasColumnName("last_login_at_utc");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
            e.Property(x => x.UpdatedAtUtc).HasColumnName("updated_at_utc");
        });

        modelBuilder.Entity<OtpChallengeEntity>(e =>
        {
            e.ToTable("otp_challenges");
            e.HasKey(x => x.Phone);
            e.Property(x => x.Phone).HasColumnName("phone");
            e.Property(x => x.CodeHash).HasColumnName("code_hash");
            e.Property(x => x.Channel).HasColumnName("channel");
            e.Property(x => x.AttemptCount).HasColumnName("attempt_count");
            e.Property(x => x.MaxAttempts).HasColumnName("max_attempts");
            e.Property(x => x.ResendCount).HasColumnName("resend_count");
            e.Property(x => x.LockedUntilUtc).HasColumnName("locked_until_utc");
            e.Property(x => x.LastSentAtUtc).HasColumnName("last_sent_at_utc");
            e.Property(x => x.ExpiresAtUtc).HasColumnName("expires_at_utc");
            e.Property(x => x.ConsumedAtUtc).HasColumnName("consumed_at_utc");
            e.Property(x => x.ClientIpHash).HasColumnName("client_ip_hash");
            e.Property(x => x.DeviceHash).HasColumnName("device_hash");
            e.Property(x => x.CorrelationId).HasColumnName("correlation_id");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.Entity<SmsDeliveryEntity>(e =>
        {
            e.ToTable("sms_deliveries");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.Phone).HasColumnName("phone");
            e.Property(x => x.TemplateCode).HasColumnName("template_code");
            e.Property(x => x.Provider).HasColumnName("provider");
            e.Property(x => x.ProviderMessageId).HasColumnName("provider_message_id");
            e.Property(x => x.Status).HasColumnName("status");
            e.Property(x => x.FailureCode).HasColumnName("failure_code");
            e.Property(x => x.FailureMessage).HasColumnName("failure_message");
            e.Property(x => x.AttemptCount).HasColumnName("attempt_count");
            e.Property(x => x.SentAtUtc).HasColumnName("sent_at_utc");
            e.Property(x => x.DeliveredAtUtc).HasColumnName("delivered_at_utc");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.Entity<BalePhoneShareRequestEntity>(e =>
        {
            e.ToTable("bale_phone_share_requests");
            e.HasKey(x => x.ChatId);
            e.Property(x => x.ChatId).HasColumnName("chat_id");
            e.Property(x => x.ExpiresAtUtc).HasColumnName("expires_at_utc");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.Entity<BaleLoginApprovalEntity>(e =>
        {
            e.ToTable("bale_login_approvals");
            e.HasKey(x => x.TokenHash);
            e.Property(x => x.TokenHash).HasColumnName("token_hash");
            e.Property(x => x.Phone).HasColumnName("phone");
            e.Property(x => x.ChatId).HasColumnName("chat_id");
            e.Property(x => x.Status).HasColumnName("status");
            e.Property(x => x.TraceId).HasColumnName("trace_id");
            e.Property(x => x.ExpiresAtUtc).HasColumnName("expires_at_utc");
            e.Property(x => x.ApprovedAtUtc).HasColumnName("approved_at_utc");
            e.Property(x => x.ConsumedAtUtc).HasColumnName("consumed_at_utc");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.Entity<AuthAuditLogEntity>(e =>
        {
            e.ToTable("auth_audit_logs");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.EventType).HasColumnName("event_type");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.Phone).HasColumnName("phone");
            e.Property(x => x.ActorIpHash).HasColumnName("actor_ip_hash");
            e.Property(x => x.CorrelationId).HasColumnName("correlation_id");
            e.Property(x => x.Outcome).HasColumnName("outcome");
            e.Property(x => x.DetailsJson).HasColumnName("details_json").HasColumnType("jsonb");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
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
            e.Property(x => x.RevokedAtUtc).HasColumnName("revoked_at_utc");
            e.Property(x => x.ExpiresAtUtc).HasColumnName("expires_at_utc");
            e.Property(x => x.CreatedAtUtc).HasColumnName("created_at_utc");
        });

        modelBuilder.Entity<BaleMagicLinkEntity>(e =>
        {
            e.ToTable("bale_magic_links");
            e.HasKey(x => x.Code);
            e.Property(x => x.Code).HasColumnName("code");
            e.Property(x => x.CodeHash).HasColumnName("code_hash");
            e.Property(x => x.Phone).HasColumnName("phone");
            e.Property(x => x.ChatId).HasColumnName("chat_id");
            e.Property(x => x.TargetPath).HasColumnName("target_path");
            e.Property(x => x.Purpose).HasColumnName("purpose");
            e.Property(x => x.UsedCount).HasColumnName("used_count");
            e.Property(x => x.MaxUses).HasColumnName("max_uses");
            e.Property(x => x.ConsumedAtUtc).HasColumnName("consumed_at_utc");
            e.Property(x => x.RevokedAtUtc).HasColumnName("revoked_at_utc");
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
    public string Nationality { get; set; } = "iranian";
    public bool IsNewUserPendingOnboarding { get; set; }
    public string? NationalIdHash { get; set; }
    public string PasskeysJson { get; set; } = "[]";
    public DateTimeOffset? ShahkarVerifiedAtUtc { get; set; }
    public string ProfileJson { get; set; } = "{}";
    public DateTimeOffset? LastLoginAtUtc { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class OtpChallengeEntity
{
    public string Phone { get; set; } = string.Empty;
    public string CodeHash { get; set; } = string.Empty;
    public string Channel { get; set; } = "both";
    public int AttemptCount { get; set; }
    public int MaxAttempts { get; set; } = 5;
    public int ResendCount { get; set; }
    public DateTimeOffset? LockedUntilUtc { get; set; }
    public DateTimeOffset LastSentAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset ExpiresAtUtc { get; set; }
    public DateTimeOffset? ConsumedAtUtc { get; set; }
    public string? ClientIpHash { get; set; }
    public string? DeviceHash { get; set; }
    public string? CorrelationId { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class SmsDeliveryEntity
{
    public string Id { get; set; } = string.Empty;
    public string? UserId { get; set; }
    public string Phone { get; set; } = string.Empty;
    public string TemplateCode { get; set; } = "auth.otp.sms.fa";
    public string Provider { get; set; } = "tsms";
    public string? ProviderMessageId { get; set; }
    public string Status { get; set; } = "queued";
    public string? FailureCode { get; set; }
    public string? FailureMessage { get; set; }
    public int AttemptCount { get; set; }
    public DateTimeOffset? SentAtUtc { get; set; }
    public DateTimeOffset? DeliveredAtUtc { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class BalePhoneShareRequestEntity
{
    public string ChatId { get; set; } = string.Empty;
    public DateTimeOffset ExpiresAtUtc { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class BaleLoginApprovalEntity
{
    public string TokenHash { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string ChatId { get; set; } = string.Empty;
    public string Status { get; set; } = "pending";
    public string? TraceId { get; set; }
    public DateTimeOffset ExpiresAtUtc { get; set; }
    public DateTimeOffset? ApprovedAtUtc { get; set; }
    public DateTimeOffset? ConsumedAtUtc { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class AuthAuditLogEntity
{
    public string Id { get; set; } = string.Empty;
    public string EventType { get; set; } = string.Empty;
    public string? UserId { get; set; }
    public string? Phone { get; set; }
    public string? ActorIpHash { get; set; }
    public string? CorrelationId { get; set; }
    public string Outcome { get; set; } = "ok";
    public string DetailsJson { get; set; } = "{}";
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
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
    public DateTimeOffset? RevokedAtUtc { get; set; }
    public DateTimeOffset ExpiresAtUtc { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class BaleMagicLinkEntity
{
    public string Code { get; set; } = string.Empty;
    public string? CodeHash { get; set; }
    public string Phone { get; set; } = string.Empty;
    public string ChatId { get; set; } = string.Empty;
    public string TargetPath { get; set; } = "/notifications";
    public string Purpose { get; set; } = "notification";
    public int UsedCount { get; set; }
    public int MaxUses { get; set; } = 1;
    public DateTimeOffset? ConsumedAtUtc { get; set; }
    public DateTimeOffset? RevokedAtUtc { get; set; }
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
