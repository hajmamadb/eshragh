using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Eshragh.BuildingBlocks.Infrastructure.Messaging;

public sealed class OutboxRelayOptions
{
    public const string SectionName = "OutboxRelay";

    public bool Enabled { get; set; } = true;
    public int PollIntervalSeconds { get; set; } = 5;
    public int BatchSize { get; set; } = 20;
    public int MaxAttempts { get; set; } = 5;
    public string InternalEventKey { get; set; } = string.Empty;

    public Dictionary<string, string> ServiceUrls { get; set; } = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Identity"] = "http://127.0.0.1:5101",
        ["ProfileActivity"] = "http://127.0.0.1:5102",
        ["SmartDossier"] = "http://127.0.0.1:5103",
        ["Evaluation"] = "http://127.0.0.1:5104",
        ["Gamification"] = "http://127.0.0.1:5105",
        ["Communications"] = "http://127.0.0.1:5106",
        ["HubServices"] = "http://127.0.0.1:5107",
        ["AdminOps"] = "http://127.0.0.1:5108",
    };
}

public sealed record InternalEventEnvelope(
    string EventId,
    string EventType,
    string CorrelationId,
    string IdempotencyKey,
    string PayloadJson,
    DateTimeOffset OccurredAtUtc);

public static class OutboxStatuses
{
    public const string Pending = "pending";
    public const string Processing = "processing";
    public const string Processed = "processed";
    public const string Failed = "failed";
    public const string DeadLetter = "dead_letter";
}

public static class OutboxRoutingTable
{
    public static IReadOnlyList<string> ResolveTargets(string eventType) => eventType switch
    {
        "UserRegistered" => ["Gamification", "Communications", "AdminOps"],
        "ProfileCompleted" => ["Gamification", "Communications", "AdminOps"],
        "ActivityCardPublished" => ["SmartDossier", "Gamification", "AdminOps"],
        "ActivityCardDeleted" => ["SmartDossier", "Gamification", "AdminOps"],
        "VerificationFieldDecided" => ["Gamification", "Communications", "AdminOps"],
        "PerformanceEvaluated" => ["Communications", "AdminOps", "Gamification"],
        "CaseFinalDecided" => ["Communications", "AdminOps"],
        "AnnouncementPublished" => ["Communications", "AdminOps"],
        "SupportTicketCreated" => ["Communications", "AdminOps"],
        "SupportTicketReplied" => ["Communications", "AdminOps"],
        "DirectMessageSent" => ["Communications", "AdminOps"],
        "PointsAwarded" => ["Communications", "AdminOps"],
        "BadgeAwarded" => ["Communications", "AdminOps"],
        "BaleLoginApproved" => ["Communications", "AdminOps"],
        "BaleMagicLinkConsumed" => ["Communications", "AdminOps"],
        _ => ["AdminOps"],
    };
}

public interface IOutboxEventDispatcher
{
    Task DispatchAsync(OutboxMessageEntity message, CancellationToken ct);
}

public sealed class HttpOutboxEventDispatcher(
    IHttpClientFactory httpClientFactory,
    OutboxRelayOptions options,
    ILogger<HttpOutboxEventDispatcher> logger) : IOutboxEventDispatcher
{
    public async Task DispatchAsync(OutboxMessageEntity message, CancellationToken ct)
    {
        var targets = OutboxRoutingTable.ResolveTargets(message.EventType);
        var envelope = new InternalEventEnvelope(
            message.Id,
            message.EventType,
            message.CorrelationId,
            message.IdempotencyKey,
            message.PayloadJson,
            message.OccurredAtUtc);

        var client = httpClientFactory.CreateClient("EshraghInternalEvents");
        var errors = new List<string>();

        foreach (var target in targets)
        {
            if (!options.ServiceUrls.TryGetValue(target, out var baseUrl) || string.IsNullOrWhiteSpace(baseUrl))
                continue;

            var url = $"{baseUrl.TrimEnd('/')}/internal/events";
            using var req = new HttpRequestMessage(HttpMethod.Post, url)
            {
                Content = JsonContent.Create(envelope),
            };
            req.Headers.TryAddWithoutValidation("X-Correlation-Id", message.CorrelationId);
            req.Headers.TryAddWithoutValidation("X-Idempotency-Key", message.IdempotencyKey);
            if (!string.IsNullOrWhiteSpace(options.InternalEventKey))
                req.Headers.TryAddWithoutValidation("X-Internal-Event-Key", options.InternalEventKey);

            try
            {
                using var resp = await client.SendAsync(req, ct);
                if (!resp.IsSuccessStatusCode)
                {
                    var body = await resp.Content.ReadAsStringAsync(ct);
                    var snippet = body.Length > 120 ? body[..120] : body;
                    errors.Add($"{target}:HTTP_{(int)resp.StatusCode}({snippet})");
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                errors.Add($"{target}:{ex.GetType().Name}({ex.Message})");
                logger.LogWarning(ex, "Failed dispatching outbox event {EventId} ({EventType}) to {Target}", message.Id, message.EventType, target);
            }
        }

        if (errors.Count > 0)
            throw new InvalidOperationException($"Outbox dispatch failed: {string.Join("; ", errors)}");
    }
}

public sealed class OutboxRelayHostedService<TDbContext>(
    IServiceScopeFactory scopeFactory,
    IOutboxEventDispatcher dispatcher,
    OutboxRelayOptions options,
    ILogger<OutboxRelayHostedService<TDbContext>> logger) : BackgroundService
    where TDbContext : DbContext
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var delay = TimeSpan.FromSeconds(Math.Clamp(options.PollIntervalSeconds, 2, 60));
        logger.LogInformation("Outbox relay started for {DbContext} (poll every {Seconds}s)", typeof(TDbContext).Name, delay.TotalSeconds);

        // Allow initial startup before first poll to keep cold start light.
        try { await Task.Delay(TimeSpan.FromSeconds(3), stoppingToken); }
        catch (OperationCanceledException) { return; }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetService<TDbContext>();
                if (db is not null)
                {
                    var batch = await db.Set<OutboxMessageEntity>()
                        .Where(m =>
                            m.ProcessedAtUtc == null &&
                            m.Status != OutboxStatuses.DeadLetter &&
                            m.AttemptCount < options.MaxAttempts)
                        .OrderBy(m => m.OccurredAtUtc)
                        .Take(Math.Clamp(options.BatchSize, 1, 100))
                        .ToListAsync(stoppingToken);

                    if (batch.Count > 0)
                    {
                        foreach (var msg in batch)
                        {
                            msg.Status = OutboxStatuses.Processing;
                        }
                        await db.SaveChangesAsync(stoppingToken);

                        foreach (var msg in batch)
                        {
                            try
                            {
                                await dispatcher.DispatchAsync(msg, stoppingToken);
                                msg.ProcessedAtUtc = DateTimeOffset.UtcNow;
                                msg.Status = OutboxStatuses.Processed;
                                msg.LastError = null;
                            }
                            catch (Exception ex) when (ex is not OperationCanceledException)
                            {
                                msg.AttemptCount += 1;
                                msg.LastError = ex.Message.Length > 500 ? ex.Message[..500] : ex.Message;
                                msg.Status = msg.AttemptCount >= options.MaxAttempts
                                    ? OutboxStatuses.DeadLetter
                                    : OutboxStatuses.Failed;
                                logger.LogWarning(
                                    "Outbox event {EventId} attempt {Attempt}/{Max} -> {Status}: {Error}",
                                    msg.Id, msg.AttemptCount, options.MaxAttempts, msg.Status, msg.LastError);
                            }
                        }
                        await db.SaveChangesAsync(stoppingToken);
                    }
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning(ex, "Outbox relay iteration failed for {DbContext}", typeof(TDbContext).Name);
            }

            try { await Task.Delay(delay, stoppingToken); }
            catch (OperationCanceledException) { break; }
        }
    }
}

public static class OutboxRelayExtensions
{
    public static OutboxRelayOptions AddEshraghOutboxRelay<TDbContext>(
        this IServiceCollection services,
        IConfiguration config,
        bool isPostgresEnabled)
        where TDbContext : DbContext
    {
        var options = config.GetSection(OutboxRelayOptions.SectionName).Get<OutboxRelayOptions>() ?? new OutboxRelayOptions();
        services.AddSingleton(options);
        services.AddHttpClient("EshraghInternalEvents", c =>
        {
            c.Timeout = TimeSpan.FromSeconds(10);
        });
        services.AddSingleton<IOutboxEventDispatcher, HttpOutboxEventDispatcher>();

        if (isPostgresEnabled && options.Enabled)
        {
            services.AddHostedService<OutboxRelayHostedService<TDbContext>>();
        }
        return options;
    }

    public static bool ValidateInternalEventKey(HttpContext ctx, OutboxRelayOptions options)
    {
        // Fail closed: empty InternalEventKey NEVER permits anonymous internal calls.
        if (string.IsNullOrWhiteSpace(options.InternalEventKey))
            return false;

        if (options.InternalEventKey.Contains("CHANGE_ME", StringComparison.OrdinalIgnoreCase))
            return false;

        var provided = ctx.Request.Headers["X-Internal-Event-Key"].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(provided))
            return false;

        var expectedBytes = Encoding.UTF8.GetBytes(options.InternalEventKey);
        var providedBytes = Encoding.UTF8.GetBytes(provided);
        return expectedBytes.Length == providedBytes.Length
               && CryptographicOperations.FixedTimeEquals(expectedBytes, providedBytes);
    }

    public static WebApplication MapOutboxDiagnostics<TDbContext>(this WebApplication app)
        where TDbContext : DbContext
    {
        app.MapGet("/health/outbox", async (HttpContext ctx) =>
        {
            var options = ctx.RequestServices.GetService<OutboxRelayOptions>() ?? new OutboxRelayOptions();
            var db = ctx.RequestServices.GetService<TDbContext>();
            if (db is null)
            {
                return Results.Ok(new
                {
                    relayEnabled = false,
                    storage = "InMemory",
                    pending = 0,
                    processing = 0,
                    processed = 0,
                    failed = 0,
                    deadLetter = 0,
                });
            }

            try
            {
                var set = db.Set<OutboxMessageEntity>().AsNoTracking();
                var pending = await set.CountAsync(m => m.Status == OutboxStatuses.Pending);
                var processing = await set.CountAsync(m => m.Status == OutboxStatuses.Processing);
                var processed = await set.CountAsync(m => m.Status == OutboxStatuses.Processed || m.ProcessedAtUtc != null);
                var failed = await set.CountAsync(m => m.Status == OutboxStatuses.Failed);
                var deadLetter = await set.CountAsync(m => m.Status == OutboxStatuses.DeadLetter || (m.ProcessedAtUtc == null && m.AttemptCount >= options.MaxAttempts));
                return Results.Ok(new
                {
                    relayEnabled = options.Enabled,
                    storage = "Postgres",
                    pending,
                    processing,
                    processed,
                    failed,
                    deadLetter,
                });
            }
            catch
            {
                return Results.Json(new
                {
                    relayEnabled = options.Enabled,
                    storage = "Postgres",
                    error = "outbox_query_failed",
                }, statusCode: 503);
            }
        });

        return app;
    }
}
