using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace Eshragh.BuildingBlocks.Infrastructure.Persistence;

/// <summary>
/// Per-microservice storage & messaging configuration (Zero-DB InMemory for Dev/Test or native PostgreSQL for Production).
/// </summary>
public sealed class StorageOptions
{
    public const string SectionName = "Storage";

    public string Mode { get; set; } = "InMemory";
    public string PostgresConnectionString { get; set; } = string.Empty;
    public string RedisConnectionString { get; set; } = string.Empty;
    public string RabbitMqHost { get; set; } = string.Empty;
    public string RabbitMqVirtualHost { get; set; } = "/";
    public string RabbitMqUser { get; set; } = string.Empty;
    public string RabbitMqPassword { get; set; } = string.Empty;

    public bool IsPostgresEnabled =>
        string.Equals(Mode, "Postgres", StringComparison.OrdinalIgnoreCase) &&
        !string.IsNullOrWhiteSpace(PostgresConnectionString);
}

public static class ProductionStartupGuard
{
    public static void EnforceOrThrow(
        IHostEnvironment environment,
        StorageOptions storage,
        OutboxRelayOptions relay,
        bool requireDatabase = true)
    {
        if (!environment.IsProduction())
            return;

        if (requireDatabase)
        {
            if (!string.Equals(storage.Mode, "Postgres", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException(
                    "Production startup blocked: Storage:Mode must be 'Postgres' in Production environment (InMemory is allowed only in Development/Testing).");
            }

            if (string.IsNullOrWhiteSpace(storage.PostgresConnectionString))
            {
                throw new InvalidOperationException(
                    "Production startup blocked: Storage:PostgresConnectionString is missing.");
            }

            if (storage.PostgresConnectionString.Contains("CHANGE_ME", StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException(
                    "Production startup blocked: Storage:PostgresConnectionString contains placeholder 'CHANGE_ME'.");
            }
        }

        if (string.IsNullOrWhiteSpace(relay.InternalEventKey))
        {
            throw new InvalidOperationException(
                "Production startup blocked: OutboxRelay:InternalEventKey must be configured in Production.");
        }

        if (relay.InternalEventKey.Contains("CHANGE_ME", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException(
                "Production startup blocked: OutboxRelay:InternalEventKey contains placeholder 'CHANGE_ME'.");
        }
    }

    public static WebApplication MapEshraghReadyHealth<TDbContext>(
        this WebApplication app,
        StorageOptions storageOptions,
        OutboxRelayOptions relayOptions)
        where TDbContext : DbContext
    {
        app.MapGet("/health/ready", async (HttpContext ctx) =>
        {
            var envName = app.Environment.EnvironmentName;
            var internalConfigured = !string.IsNullOrWhiteSpace(relayOptions.InternalEventKey) &&
                                     !relayOptions.InternalEventKey.Contains("CHANGE_ME", StringComparison.OrdinalIgnoreCase);

            var db = ctx.RequestServices.GetService<TDbContext>();
            if (db is not null)
            {
                bool canConnect;
                try { canConnect = await db.Database.CanConnectAsync(); }
                catch { canConnect = false; }

                var ok = canConnect && (!app.Environment.IsProduction() || internalConfigured);
                return ok
                    ? Results.Ok(new
                    {
                        status = "ready",
                        storage = "Postgres",
                        postgresConnected = true,
                        outboxRelay = relayOptions.Enabled,
                        internalEvents = internalConfigured,
                        environment = envName,
                    })
                    : Results.Json(new
                    {
                        status = "degraded",
                        storage = "Postgres",
                        postgresConnected = canConnect,
                        outboxRelay = relayOptions.Enabled,
                        internalEvents = internalConfigured,
                        environment = envName,
                    }, statusCode: StatusCodes.Status503ServiceUnavailable);
            }

            if (app.Environment.IsProduction())
            {
                return Results.Json(new
                {
                    status = "degraded",
                    storage = storageOptions.Mode,
                    postgresConnected = false,
                    outboxRelay = relayOptions.Enabled,
                    internalEvents = internalConfigured,
                    environment = envName,
                }, statusCode: StatusCodes.Status503ServiceUnavailable);
            }

            return Results.Ok(new
            {
                status = "ready",
                storage = storageOptions.Mode,
                postgresConnected = false,
                outboxRelay = false,
                internalEvents = internalConfigured,
                environment = envName,
            });
        });

        return app;
    }
}
