using System.Collections.Concurrent;
using System.Text.Json;
using Eshragh.BuildingBlocks.Contracts.Events;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.BuildingBlocks.Infrastructure.Messaging;

/// <summary>
/// Transactional Outbox entity stored atomically with domain writes in each service's PostgreSQL DB.
/// </summary>
public sealed class OutboxMessageEntity
{
    public string Id { get; set; } = string.Empty;
    public string EventType { get; set; } = string.Empty;
    public string CorrelationId { get; set; } = string.Empty;
    public string IdempotencyKey { get; set; } = string.Empty;
    public string PayloadJson { get; set; } = "{}";
    public string Status { get; set; } = "pending";
    public DateTimeOffset OccurredAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? ProcessedAtUtc { get; set; }
    public int AttemptCount { get; set; }
    public string? LastError { get; set; }
}

/// <summary>
/// Idempotent Inbox entity preventing duplicate side-effects across RabbitMQ / MassTransit redeliveries.
/// </summary>
public sealed class InboxMessageEntity
{
    public string IdempotencyKey { get; set; } = string.Empty;
    public string ConsumerName { get; set; } = string.Empty;
    public string EventType { get; set; } = string.Empty;
    public DateTimeOffset ReceivedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? ProcessedAtUtc { get; set; }
}

public static class EshraghOutboxInboxModelBuilderExtensions
{
    public static ModelBuilder ConfigureOutboxInbox(this ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<OutboxMessageEntity>(entity =>
        {
            entity.ToTable("outbox_messages");
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).HasColumnName("id").HasMaxLength(64);
            entity.Property(e => e.EventType).HasColumnName("event_type").HasMaxLength(120).IsRequired();
            entity.Property(e => e.CorrelationId).HasColumnName("correlation_id").HasMaxLength(120).IsRequired();
            entity.Property(e => e.IdempotencyKey).HasColumnName("idempotency_key").HasMaxLength(240).IsRequired();
            entity.Property(e => e.PayloadJson).HasColumnName("payload_json").HasColumnType("jsonb").IsRequired();
            entity.Property(e => e.Status).HasColumnName("status").HasMaxLength(32).HasDefaultValue("pending").IsRequired();
            entity.Property(e => e.OccurredAtUtc).HasColumnName("occurred_at_utc").IsRequired();
            entity.Property(e => e.ProcessedAtUtc).HasColumnName("processed_at_utc");
            entity.Property(e => e.AttemptCount).HasColumnName("attempt_count").HasDefaultValue(0);
            entity.Property(e => e.LastError).HasColumnName("last_error");
            entity.HasIndex(e => e.IdempotencyKey).IsUnique().HasDatabaseName("ux_outbox_idempotency_key");
            entity.HasIndex(e => new { e.ProcessedAtUtc, e.OccurredAtUtc }).HasDatabaseName("ix_outbox_pending");
        });

        modelBuilder.Entity<InboxMessageEntity>(entity =>
        {
            entity.ToTable("inbox_messages");
            entity.HasKey(e => new { e.ConsumerName, e.IdempotencyKey });
            entity.Property(e => e.IdempotencyKey).HasColumnName("idempotency_key").HasMaxLength(240).IsRequired();
            entity.Property(e => e.ConsumerName).HasColumnName("consumer_name").HasMaxLength(120).IsRequired();
            entity.Property(e => e.EventType).HasColumnName("event_type").HasMaxLength(120).IsRequired();
            entity.Property(e => e.ReceivedAtUtc).HasColumnName("received_at_utc").IsRequired();
            entity.Property(e => e.ProcessedAtUtc).HasColumnName("processed_at_utc");
        });

        return modelBuilder;
    }
}

/// <summary>
/// Thread-safe in-memory Outbox/Inbox store mirroring exact PostgreSQL deduplication semantics for tests and zero-DB mode.
/// </summary>
public sealed class InMemoryOutboxInboxStore
{
    private readonly ConcurrentDictionary<string, OutboxMessageEntity> _outboxByKey = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, InboxMessageEntity> _inboxByConsumerAndKey = new(StringComparer.Ordinal);

    public bool EnqueueOutbox(IIntegrationEvent @event, out OutboxMessageEntity message)
    {
        ArgumentNullException.ThrowIfNull(@event);

        var candidate = new OutboxMessageEntity
        {
            Id = string.IsNullOrWhiteSpace(@event.EventId) ? $"evt-{Guid.NewGuid():N}" : @event.EventId,
            EventType = @event.EventType,
            CorrelationId = @event.CorrelationId,
            IdempotencyKey = @event.IdempotencyKey,
            PayloadJson = JsonSerializer.Serialize(@event, @event.GetType()),
            OccurredAtUtc = @event.OccurredAtUtc,
        };

        if (_outboxByKey.TryAdd(@event.IdempotencyKey, candidate))
        {
            message = candidate;
            return true;
        }

        message = _outboxByKey[@event.IdempotencyKey];
        return false;
    }

    public bool TryMarkInboxProcessed(string consumerName, string idempotencyKey, string eventType = "")
    {
        if (string.IsNullOrWhiteSpace(consumerName) || string.IsNullOrWhiteSpace(idempotencyKey))
            return false;

        var compositeKey = $"{consumerName}::{idempotencyKey}";
        var now = DateTimeOffset.UtcNow;
        var entity = new InboxMessageEntity
        {
            ConsumerName = consumerName,
            IdempotencyKey = idempotencyKey,
            EventType = eventType,
            ReceivedAtUtc = now,
            ProcessedAtUtc = now,
        };

        return _inboxByConsumerAndKey.TryAdd(compositeKey, entity);
    }

    public IReadOnlyList<OutboxMessageEntity> GetPendingOutbox() =>
        _outboxByKey.Values.Where(m => m.ProcessedAtUtc is null).OrderBy(m => m.OccurredAtUtc).ToList();

    public int OutboxCount => _outboxByKey.Count;
    public int InboxCount => _inboxByConsumerAndKey.Count;
}
