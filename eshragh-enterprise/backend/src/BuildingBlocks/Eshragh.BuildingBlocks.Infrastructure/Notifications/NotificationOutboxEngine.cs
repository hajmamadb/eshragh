using System.Text.Json;
using Eshragh.BuildingBlocks.Contracts.Notifications;
using Eshragh.BuildingBlocks.Infrastructure.Integrations;

namespace Eshragh.BuildingBlocks.Infrastructure.Notifications;

public sealed record NotificationOutboxRecord
{
    public string Id { get; set; } = string.Empty;
    public string EventType { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string? BaleChatId { get; set; }
    public string Channel { get; set; } = NotificationChannels.InApp;
    public string TemplateCode { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;
    public string Category { get; set; } = "system";
    public string Priority { get; set; } = "normal";
    public string? ActionUrl { get; set; }
    public string PayloadJson { get; set; } = "{}";
    public string DeduplicationKey { get; set; } = string.Empty;
    public string Status { get; set; } = NotificationOutboxStatuses.Queued;
    public int AttemptCount { get; set; }
    public int MaxRetries { get; set; } = 3;
    public DateTimeOffset NextAttemptAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public string? ProviderMessageId { get; set; }
    public string? FailureCode { get; set; }
    public DateTimeOffset? SentAtUtc { get; set; }
    public DateTimeOffset? DeliveredAtUtc { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public interface INotificationOutboxStore
{
    Task<bool> ExistsByDeduplicationKeyAsync(string deduplicationKey, CancellationToken ct = default);
    Task AddAsync(NotificationOutboxRecord record, CancellationToken ct = default);
    Task<IReadOnlyList<NotificationOutboxRecord>> ClaimDueBatchAsync(int batchSize, DateTimeOffset nowUtc, CancellationToken ct = default);
    Task SaveUpdateAsync(NotificationOutboxRecord record, CancellationToken ct = default);
}

public interface IInAppNotificationSink
{
    Task<string> WriteAsync(NotificationOutboxRecord record, CancellationToken ct = default);
}

public sealed record DispatchBatchSummary(int Claimed, int Sent, int Failed, int DeadLettered);

/// <summary>
/// Event-driven notification outbox engine implementing idempotent enqueue, template rendering,
/// multi-channel dispatch (in-app / SMS / Bale), exponential retry backoff, and dead-lettering.
/// </summary>
public static class NotificationOutboxEngine
{
    public static TimeSpan ComputeRetryBackoff(int attemptCount)
    {
        var seconds = Math.Min(3600, (int)Math.Pow(2, Math.Clamp(attemptCount, 1, 10)) * 10);
        return TimeSpan.FromSeconds(seconds);
    }

    public static async Task<IReadOnlyList<NotificationOutboxRecord>> EnqueueForEventAsync(
        INotificationOutboxStore store,
        string eventType,
        string entityOrEventId,
        string userId,
        string phone,
        string? baleChatId,
        IReadOnlyDictionary<string, string> variables,
        Func<string, MessageTemplateDefinition?>? templateLookup = null,
        bool? overrideSendBale = null,
        bool? overrideSendSms = null,
        string? deepLink = null,
        DateTimeOffset? nowUtc = null,
        CancellationToken ct = default)
    {
        var rule = NotificationEventCatalog.Get(eventType);
        if (rule is null)
            return [];

        var now = nowUtc ?? DateTimeOffset.UtcNow;
        var resolver = templateLookup ?? DefaultMessageTemplates.Get;
        var enqueued = new List<NotificationOutboxRecord>();
        var actionUrl = string.IsNullOrWhiteSpace(deepLink) ? rule.DefaultActionUrl : deepLink;

        async Task TryEnqueueChannel(string channel, string? templateCode, bool enabled)
        {
            if (!enabled || string.IsNullOrWhiteSpace(templateCode))
                return;

            if (channel == NotificationChannels.Bale && string.IsNullOrWhiteSpace(baleChatId))
                return;

            if (channel == NotificationChannels.Sms && string.IsNullOrWhiteSpace(phone))
                return;

            var dedupKey = rule.BuildDeduplicationKey(entityOrEventId, channel);
            if (await store.ExistsByDeduplicationKeyAsync(dedupKey, ct))
                return;

            var template = resolver(templateCode);
            if (template is null)
                return;

            var mergedVars = new Dictionary<string, string>(variables, StringComparer.Ordinal);
            if (!mergedVars.ContainsKey("actionUrl"))
                mergedVars["actionUrl"] = actionUrl;

            var rendered = MessageTemplateEngine.Render(template, mergedVars);
            if (!rendered.Ok)
                return;

            var payload = JsonSerializer.Serialize(new
            {
                title = rendered.Title,
                body = rendered.Body,
                category = rule.Category,
                priority = rule.DefaultPriority,
                actionUrl,
                variables = mergedVars,
            });

            var record = new NotificationOutboxRecord
            {
                Id = $"nout-{Guid.NewGuid():N}"[..16],
                EventType = rule.EventType,
                UserId = userId,
                Phone = phone,
                BaleChatId = baleChatId,
                Channel = channel,
                TemplateCode = templateCode,
                Title = rendered.Title,
                Body = rendered.Body,
                Category = rule.Category,
                Priority = rule.DefaultPriority,
                ActionUrl = actionUrl,
                PayloadJson = payload,
                DeduplicationKey = dedupKey,
                Status = NotificationOutboxStatuses.Queued,
                AttemptCount = 0,
                MaxRetries = rule.MaxRetries,
                NextAttemptAtUtc = now.AddSeconds(Math.Max(0, rule.DelaySeconds)),
                CreatedAtUtc = now,
            };

            await store.AddAsync(record, ct);
            enqueued.Add(record);
        }

        await TryEnqueueChannel(NotificationChannels.InApp, rule.InAppTemplateCode, rule.SendInApp);
        await TryEnqueueChannel(NotificationChannels.Sms, rule.SmsTemplateCode, overrideSendSms ?? rule.SendSms);
        await TryEnqueueChannel(NotificationChannels.Bale, rule.BaleTemplateCode, overrideSendBale ?? rule.SendBale);

        return enqueued;
    }

    public static async Task<DispatchBatchSummary> DispatchDueAsync(
        INotificationOutboxStore store,
        ISmsProvider smsProvider,
        IBaleProvider baleProvider,
        IInAppNotificationSink inAppSink,
        int batchSize = 20,
        DateTimeOffset? nowUtc = null,
        CancellationToken ct = default)
    {
        var now = nowUtc ?? DateTimeOffset.UtcNow;
        var batch = await store.ClaimDueBatchAsync(batchSize, now, ct);
        int sent = 0, failed = 0, dead = 0;

        foreach (var item in batch)
        {
            item.Status = NotificationOutboxStatuses.Sending;
            await store.SaveUpdateAsync(item, ct);

            try
            {
                IntegrationSendResult res;
                if (item.Channel == NotificationChannels.InApp)
                {
                    var id = await inAppSink.WriteAsync(item, ct);
                    res = new IntegrationSendResult("sent", "IN_APP_OK", id);
                }
                else if (item.Channel == NotificationChannels.Sms)
                {
                    res = await smsProvider.SendMessageAsync(item.Phone, item.Body, ct);
                }
                else if (item.Channel == NotificationChannels.Bale)
                {
                    res = await baleProvider.SendMessageAsync(item.BaleChatId ?? string.Empty, item.Body, ct: ct);
                }
                else
                {
                    res = new IntegrationSendResult("failed", "UNKNOWN_CHANNEL");
                }

                if (res.Status is "sent" or "delivered")
                {
                    item.Status = NotificationOutboxStatuses.Sent;
                    item.ProviderMessageId = res.ProviderMessageId;
                    item.SentAtUtc = now;
                    item.FailureCode = null;
                    sent++;
                }
                else
                {
                    item.AttemptCount += 1;
                    item.FailureCode = res.DiagnosticCode;
                    if (item.AttemptCount >= item.MaxRetries)
                    {
                        item.Status = NotificationOutboxStatuses.DeadLetter;
                        dead++;
                    }
                    else
                    {
                        item.Status = NotificationOutboxStatuses.Failed;
                        item.NextAttemptAtUtc = now.Add(ComputeRetryBackoff(item.AttemptCount));
                        failed++;
                    }
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                item.AttemptCount += 1;
                item.FailureCode = ex.GetType().Name;
                if (item.AttemptCount >= item.MaxRetries)
                {
                    item.Status = NotificationOutboxStatuses.DeadLetter;
                    dead++;
                }
                else
                {
                    item.Status = NotificationOutboxStatuses.Failed;
                    item.NextAttemptAtUtc = now.Add(ComputeRetryBackoff(item.AttemptCount));
                    failed++;
                }
            }

            await store.SaveUpdateAsync(item, ct);
        }

        return new DispatchBatchSummary(batch.Count, sent, failed, dead);
    }
}
