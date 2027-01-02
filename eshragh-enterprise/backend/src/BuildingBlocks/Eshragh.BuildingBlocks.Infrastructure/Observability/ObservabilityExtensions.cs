using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;

namespace Eshragh.BuildingBlocks.Infrastructure.Observability;

public static class ObservabilityExtensions
{
    public const string CorrelationHeader = "X-Correlation-Id";

    /// <summary>
    /// Wires OpenTelemetry tracing & metrics. OTLP exporter activates automatically when Otel:Endpoint is configured.
    /// </summary>
    public static WebApplicationBuilder AddEshraghObservability(
        this WebApplicationBuilder builder,
        string serviceName)
    {
        var otlpEndpoint = builder.Configuration["Otel:Endpoint"];
        Uri? exporterUri = null;
        var hasEndpoint = !string.IsNullOrWhiteSpace(otlpEndpoint) && Uri.TryCreate(otlpEndpoint, UriKind.Absolute, out exporterUri);

        builder.Services
            .AddOpenTelemetry()
            .ConfigureResource(r => r.AddService(serviceName))
            .WithTracing(tracing =>
            {
                tracing
                    .AddAspNetCoreInstrumentation()
                    .AddHttpClientInstrumentation();
                if (hasEndpoint && exporterUri is not null)
                {
                    tracing.AddOtlpExporter(o => o.Endpoint = exporterUri);
                }
            })
            .WithMetrics(metrics =>
            {
                metrics
                    .AddAspNetCoreInstrumentation()
                    .AddHttpClientInstrumentation();
                if (hasEndpoint && exporterUri is not null)
                {
                    metrics.AddOtlpExporter(o => o.Endpoint = exporterUri);
                }
            });

        return builder;
    }

    public static WebApplication UseEshraghCorrelationId(this WebApplication app)
    {
        app.Use(async (context, next) =>
        {
            if (!context.Request.Headers.TryGetValue(CorrelationHeader, out var correlationId) ||
                string.IsNullOrWhiteSpace(correlationId))
            {
                correlationId = context.TraceIdentifier;
                context.Request.Headers[CorrelationHeader] = correlationId;
            }

            context.Response.Headers[CorrelationHeader] = correlationId.ToString();
            await next();
        });

        return app;
    }
}
