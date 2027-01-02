using System.Text.Json;
using Eshragh.BuildingBlocks.Contracts.Notifications;
using Eshragh.BuildingBlocks.Infrastructure.Integrations;
using Eshragh.BuildingBlocks.Infrastructure.Notifications;
using Eshragh.Communications.Service.Data;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.Communications.Service.BackgroundServices;

public sealed class EfNotificationOutboxStore(CommunicationsDbContext db) : INotificationOutboxStore
{
    public Task<bool> ExistsByDeduplicationKeyAsync(string deduplicationKey, CancellationToken ct = default)
        => db.NotificationOutbox.AsNoTracking().AnyAsync(x => x.DeduplicationKey == deduplicationKey, ct);

    public async Task AddAsync(NotificationOutboxRecord record, CancellationToken ct = default)
    {
        db.NotificationOutbox.Add(new NotificationOutboxEntity
        {
            Id = record.Id,
            EventType = record.EventType,
            UserId = record.UserId,
            Phone = record.Phone,
            BaleChatId = record.BaleChatId,
            Channel = record.Channel,
            TemplateCode = record.TemplateCode,
            PayloadJson = record.PayloadJson,
            DeduplicationKey = record.DeduplicationKey,
            Status = record.Status,
            AttemptCount = record.AttemptCount,
            MaxRetries = record.MaxRetries,
            NextAttemptAtUtc = record.NextAttemptAtUtc,
            ProviderMessageId = record.ProviderMessageId,
            FailureCode = record.FailureCode,
            SentAtUtc = record.SentAtUtc,
            DeliveredAtUtc = record.DeliveredAtUtc,
            CreatedAtUtc = record.CreatedAtUtc,
        });
        await db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<NotificationOutboxRecord>> ClaimDueBatchAsync(int batchSize, DateTimeOffset nowUtc, CancellationToken ct = default)
    {
        var entities = await db.NotificationOutbox
            .Where(x =>
                (x.Status == NotificationOutboxStatuses.Queued || x.Status == NotificationOutboxStatuses.Failed) &&
                x.NextAttemptAtUtc <= nowUtc &&
                x.AttemptCount < x.MaxRetries)
            .OrderBy(x => x.NextAttemptAtUtc)
            .Take(Math.Clamp(batchSize, 1, 50))
            .ToListAsync(ct);

        var list = new List<NotificationOutboxRecord>(entities.Count);
        foreach (var e in entities)
        {
            string title = "", body = "", category = "system", priority = "normal";
            string? actionUrl = null;
            try
            {
                using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(e.PayloadJson) ? "{}" : e.PayloadJson);
                var root = doc.RootElement;
                title = root.TryGetProperty("title", out var t) ? t.GetString() ?? "" : "";
                body = root.TryGetProperty("body", out var b) ? b.GetString() ?? "" : "";
                category = root.TryGetProperty("category", out var c) ? c.GetString() ?? "system" : "system";
                priority = root.TryGetProperty("priority", out var p) ? p.GetString() ?? "normal" : "normal";
                actionUrl = root.TryGetProperty("actionUrl", out var a) ? a.GetString() : null;
            }
            catch
            {
                // Keep defaults if payload JSON was manually edited.
            }

            list.Add(new NotificationOutboxRecord
            {
                Id = e.Id,
                EventType = e.EventType,
                UserId = e.UserId,
                Phone = e.Phone,
                BaleChatId = e.BaleChatId,
                Channel = e.Channel,
                TemplateCode = e.TemplateCode,
                Title = title,
                Body = body,
                Category = category,
                Priority = priority,
                ActionUrl = actionUrl,
                PayloadJson = e.PayloadJson,
                DeduplicationKey = e.DeduplicationKey,
                Status = e.Status,
                AttemptCount = e.AttemptCount,
                MaxRetries = e.MaxRetries,
                NextAttemptAtUtc = e.NextAttemptAtUtc,
                ProviderMessageId = e.ProviderMessageId,
                FailureCode = e.FailureCode,
                SentAtUtc = e.SentAtUtc,
                DeliveredAtUtc = e.DeliveredAtUtc,
                CreatedAtUtc = e.CreatedAtUtc,
            });
        }
        return list;
    }

    public async Task SaveUpdateAsync(NotificationOutboxRecord record, CancellationToken ct = default)
    {
        var entity = await db.NotificationOutbox.FirstOrDefaultAsync(x => x.Id == record.Id, ct);
        if (entity is null) return;
        entity.Status = record.Status;
        entity.AttemptCount = record.AttemptCount;
        entity.NextAttemptAtUtc = record.NextAttemptAtUtc;
        entity.ProviderMessageId = record.ProviderMessageId;
        entity.FailureCode = record.FailureCode;
        entity.SentAtUtc = record.SentAtUtc;
        entity.DeliveredAtUtc = record.DeliveredAtUtc;
        await db.SaveChangesAsync(ct);
    }
}

public sealed class EfInAppNotificationSink(CommunicationsDbContext db) : IInAppNotificationSink
{
    public async Task<string> WriteAsync(NotificationOutboxRecord record, CancellationToken ct = default)
    {
        var id = $"ntf-{Guid.NewGuid():N}"[..14];
        db.UserNotifications.Add(new UserNotificationEntity
        {
            Id = id,
            UserId = record.UserId,
            UserPhone = record.Phone,
            Category = record.Category,
            Priority = record.Priority,
            Source = record.EventType,
            Title = record.Title,
            Body = record.Body,
            Severity = record.Priority == "high" ? "warning" : "info",
            ActionUrl = record.ActionUrl,
            RelatedEntityId = record.Id,
            CreatedAtUtc = DateTimeOffset.UtcNow,
        });
        await db.SaveChangesAsync(ct);
        return id;
    }
}

public sealed class NotificationOutboxHostedService(
    IServiceScopeFactory scopeFactory,
    ISmsProvider smsProvider,
    IBaleProvider baleProvider,
    ILogger<NotificationOutboxHostedService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try { await Task.Delay(TimeSpan.FromSeconds(4), stoppingToken); }
        catch (OperationCanceledException) { return; }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetService<CommunicationsDbContext>();
                if (db is not null)
                {
                    var store = new EfNotificationOutboxStore(db);
                    var sink = new EfInAppNotificationSink(db);
                    var summary = await NotificationOutboxEngine.DispatchDueAsync(store, smsProvider, baleProvider, sink, 20, DateTimeOffset.UtcNow, stoppingToken);
                    if (summary.Claimed > 0)
                    {
                        logger.LogInformation(
                            "NotificationOutbox processed {Claimed} items (sent={Sent}, failed={Failed}, dead_letter={Dead})",
                            summary.Claimed, summary.Sent, summary.Failed, summary.DeadLettered);
                    }
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning(ex, "NotificationOutboxHostedService iteration failed");
            }

            try { await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken); }
            catch (OperationCanceledException) { break; }
        }
    }
}
