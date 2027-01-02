using Eshragh.BuildingBlocks.Contracts.Common;
using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Eshragh.BuildingBlocks.Infrastructure.Persistence;
using Eshragh.BuildingBlocks.Infrastructure.Security;

var builder = WebApplication.CreateBuilder(args);

var outboxOptions = builder.Configuration.GetSection(OutboxRelayOptions.SectionName).Get<OutboxRelayOptions>() ?? new OutboxRelayOptions();
ProductionStartupGuard.EnforceOrThrow(builder.Environment, new StorageOptions(), outboxOptions, requireDatabase: false);

builder.Services.AddSingleton(outboxOptions);
builder.Services.AddEshraghAuth(builder.Configuration, builder.Environment, useHttpSessionValidator: true);

builder.Services.AddCors(options =>
{
    options.AddPolicy("EshraghWeb", policy =>
    {
        var origins = builder.Configuration.GetSection("AllowedOrigins").Get<string[]>()
                      ?? ["http://localhost:3000"];
        policy.WithOrigins(origins)
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials();
    });
});

builder.Services
    .AddReverseProxy()
    .LoadFromConfig(builder.Configuration.GetSection("ReverseProxy"));

var app = builder.Build();

app.UseCors("EshraghWeb");

// Strip spoofable internal/identity headers from every external request BEFORE routing/proxying.
app.UseStripUntrustedHeaders();

// Inject or propagate Correlation ID for end-to-end tracing across all 8 microservices.
app.Use(async (context, next) =>
{
    const string headerName = "X-Correlation-Id";
    if (!context.Request.Headers.TryGetValue(headerName, out var correlationId) ||
        string.IsNullOrWhiteSpace(correlationId))
    {
        correlationId = context.TraceIdentifier;
        context.Request.Headers[headerName] = correlationId;
    }

    context.Response.Headers[headerName] = correlationId.ToString();
    await next();
});

app.UseEshraghAuth();

// Edge RBAC enforcement for admin routes (in addition to downstream AdminOps checks).
app.Use(async (context, next) =>
{
    var path = context.Request.Path.Value ?? string.Empty;
    if (path.StartsWith("/api/v1/admin", StringComparison.OrdinalIgnoreCase))
    {
        if (context.User.Identity?.IsAuthenticated != true)
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            await context.Response.WriteAsJsonAsync(ApiErrorResponse.Create(
                "AUTH_REQUIRED",
                "برای دسترسی به بخش مدیریت ابتدا وارد سامانه شوید.",
                StatusCodes.Status401Unauthorized,
                context.TraceIdentifier));
            return;
        }

        if (!context.User.IsAdminOrDeveloper())
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            await context.Response.WriteAsJsonAsync(ApiErrorResponse.Create(
                "FORBIDDEN",
                "دسترسی به بخش مدیریت فقط برای نقش‌های admin و developer مجاز است.",
                StatusCodes.Status403Forbidden,
                context.TraceIdentifier));
            return;
        }
    }

    await next();
});

app.MapGet("/health/live", () => Results.Ok(new
{
    status = "healthy",
    service = "Eshragh.ApiGateway",
    mode = "production-postgres-yarp",
    environment = app.Environment.EnvironmentName,
    timestampUtc = DateTimeOffset.UtcNow,
}));

app.MapGet("/health/ready", () =>
{
    var internalOk = !string.IsNullOrWhiteSpace(outboxOptions.InternalEventKey) &&
                     !outboxOptions.InternalEventKey.Contains("CHANGE_ME", StringComparison.OrdinalIgnoreCase);
    if (app.Environment.IsProduction() && !internalOk)
    {
        return Results.Json(new
        {
            status = "degraded",
            service = "Eshragh.ApiGateway",
            internalEvents = false,
            environment = app.Environment.EnvironmentName,
        }, statusCode: StatusCodes.Status503ServiceUnavailable);
    }

    return Results.Ok(new
    {
        status = "ready",
        service = "Eshragh.ApiGateway",
        mode = "production-postgres-yarp",
        storage = "gateway-stateless",
        postgresConnected = false,
        outboxRelay = outboxOptions.Enabled,
        internalEvents = internalOk,
        environment = app.Environment.EnvironmentName,
        clusters = new[]
        {
            "identity-cluster",
            "activities-cluster",
            "dossiers-cluster",
            "evaluations-cluster",
            "gamification-cluster",
            "communications-cluster",
            "hub-services-cluster",
            "admin-cluster",
        },
        timestampUtc = DateTimeOffset.UtcNow,
    });
});

app.MapReverseProxy();

app.Run();
