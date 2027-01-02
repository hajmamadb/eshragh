using System.Text.Json;
using Eshragh.AdminOps.Service.Data;
using Eshragh.BuildingBlocks.Contracts.Common;
using Eshragh.BuildingBlocks.Infrastructure.Security;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.AdminOps.Service.Endpoints;

public static class AdminIntegrationsEndpoints
{
    private static readonly string[] ForbiddenSecretKeys =
        ["apiKey", "api_key", "password", "token", "botToken", "bot_token", "secret", "webhookSecret", "webhook_secret"];

    private static bool EnvVarConfigured(IConfiguration config, string key) =>
        !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable(key)) ||
        !string.IsNullOrWhiteSpace(config[key]);

    private static string StripSecretFields(JsonElement raw)
    {
        if (raw.ValueKind != JsonValueKind.Object) return "{}";
        var dict = new Dictionary<string, object?>(StringComparer.OrdinalIgnoreCase);
        foreach (var prop in raw.EnumerateObject())
        {
            if (ForbiddenSecretKeys.Any(k => string.Equals(k, prop.Name, StringComparison.OrdinalIgnoreCase)))
                continue;
            dict[prop.Name] = JsonSerializer.Deserialize<object>(prop.Value.GetRawText());
        }
        return JsonSerializer.Serialize(dict);
    }

    private static object ToModelDto(AiModelConfigEntity m, IConfiguration config) => new
    {
        id = m.Id,
        provider = m.Provider,
        modelName = m.ModelName,
        displayName = m.DisplayName,
        endpointUrl = m.EndpointUrl,
        enabled = m.Enabled,
        isDefault = m.IsDefault,
        apiKeyEnvName = m.ApiKeyEnvName,
        secretConfigured = EnvVarConfigured(config, m.ApiKeyEnvName),
        maxTokens = m.MaxTokens,
        temperature = m.Temperature,
        updatedAtUtc = m.UpdatedAtUtc,
    };

    private static object ParseJsonOrEmpty(string raw)
    {
        try { return JsonSerializer.Deserialize<JsonElement>(string.IsNullOrWhiteSpace(raw) ? "{}" : raw); }
        catch { return new { }; }
    }

    public static void MapAdminIntegrationsEndpoints(this WebApplication app)
    {
        var config = app.Configuration;
        var ai = app.MapGroup("/api/v1/ai-models").RequireAuthorization(EshraghPolicies.AdminOnly);

        ai.MapGet("/", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<AdminOpsDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>() }, ctx.TraceIdentifier));
            var list = await db.AiModels.AsNoTracking().OrderByDescending(m => m.IsDefault).ThenBy(m => m.DisplayName).ToListAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { items = list.Select(m => ToModelDto(m, config)).ToList() }, ctx.TraceIdentifier));
        });

        ai.MapPost("/", async (UpsertAiModelRequest req, HttpContext ctx) =>
        {
            if (string.IsNullOrWhiteSpace(req.ModelName))
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "نام مدل الزامی است.", 400, ctx.TraceIdentifier));
            var db = ctx.RequestServices.GetService<AdminOpsDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var entity = new AiModelConfigEntity
            {
                Id = string.IsNullOrWhiteSpace(req.Id) ? $"aim-{Guid.NewGuid():N}"[..12] : req.Id.Trim(),
                Provider = string.IsNullOrWhiteSpace(req.Provider) ? "openai" : req.Provider.Trim(),
                ModelName = req.ModelName.Trim(),
                DisplayName = string.IsNullOrWhiteSpace(req.DisplayName) ? req.ModelName.Trim() : req.DisplayName.Trim(),
                EndpointUrl = (req.EndpointUrl ?? string.Empty).Trim(),
                Enabled = req.Enabled ?? false,
                IsDefault = false,
                ApiKeyEnvName = string.IsNullOrWhiteSpace(req.ApiKeyEnvName) ? "AI_API_KEY" : req.ApiKeyEnvName.Trim(),
                MaxTokens = req.MaxTokens ?? 2048,
                Temperature = req.Temperature ?? 0.2m,
                UpdatedAtUtc = DateTimeOffset.UtcNow,
            };
            db.AiModels.Add(entity);
            await db.SaveChangesAsync();
            return Results.Created($"/api/v1/ai-models/{entity.Id}", ApiOkResponse<object>.Success(ToModelDto(entity, config), ctx.TraceIdentifier));
        });

        ai.MapPatch("/{id}", async (string id, UpsertAiModelRequest req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<AdminOpsDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var entity = await db.AiModels.FirstOrDefaultAsync(m => m.Id == id);
            if (entity is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "مدل یافت نشد.", 404, ctx.TraceIdentifier));

            if (!string.IsNullOrWhiteSpace(req.Provider)) entity.Provider = req.Provider.Trim();
            if (!string.IsNullOrWhiteSpace(req.ModelName)) entity.ModelName = req.ModelName.Trim();
            if (!string.IsNullOrWhiteSpace(req.DisplayName)) entity.DisplayName = req.DisplayName.Trim();
            if (req.EndpointUrl is not null) entity.EndpointUrl = req.EndpointUrl.Trim();
            if (!string.IsNullOrWhiteSpace(req.ApiKeyEnvName)) entity.ApiKeyEnvName = req.ApiKeyEnvName.Trim();
            if (req.MaxTokens.HasValue) entity.MaxTokens = req.MaxTokens.Value;
            if (req.Temperature.HasValue) entity.Temperature = req.Temperature.Value;
            if (req.Enabled.HasValue) entity.Enabled = req.Enabled.Value;
            entity.UpdatedAtUtc = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(ToModelDto(entity, config), ctx.TraceIdentifier));
        });

        ai.MapPatch("/{id}/toggle", async (string id, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<AdminOpsDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var entity = await db.AiModels.FirstOrDefaultAsync(m => m.Id == id);
            if (entity is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "مدل یافت نشد.", 404, ctx.TraceIdentifier));
            entity.Enabled = !entity.Enabled;
            entity.UpdatedAtUtc = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(ToModelDto(entity, config), ctx.TraceIdentifier));
        });

        ai.MapPost("/{id}/default", async (string id, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<AdminOpsDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var all = await db.AiModels.ToListAsync();
            var target = all.FirstOrDefault(m => m.Id == id);
            if (target is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "مدل یافت نشد.", 404, ctx.TraceIdentifier));
            foreach (var m in all) m.IsDefault = m.Id == id;
            target.Enabled = true;
            target.UpdatedAtUtc = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(ToModelDto(target, config), ctx.TraceIdentifier));
        });

        ai.MapPost("/{id}/test", async (string id, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<AdminOpsDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var entity = await db.AiModels.AsNoTracking().FirstOrDefaultAsync(m => m.Id == id);
            if (entity is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "مدل یافت نشد.", 404, ctx.TraceIdentifier));

            var configured = EnvVarConfigured(config, entity.ApiKeyEnvName);
            var summary = configured
                ? "پیکربندی کلید محیطی مدل تأیید شد (اتصال بیرونی بدون ارسال داده واقعی)."
                : $"متغیر محیطی {entity.ApiKeyEnvName} تنظیم نشده است.";
            db.DeliveryLogs.Add(new IntegrationDeliveryLogEntity
            {
                Id = $"log-{Guid.NewGuid():N}"[..12],
                Provider = "ai",
                Operation = "model_test",
                TargetMasked = entity.ModelName,
                Success = configured,
                Summary = summary,
                CreatedAtUtc = DateTimeOffset.UtcNow,
            });
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { id = entity.Id, secretConfigured = configured, ok = configured, summary }, ctx.TraceIdentifier));
        });

        ai.MapPost("/discover", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<AdminOpsDbContext>();
            var configured = db is null ? [] : await db.AiModels.AsNoTracking().ToListAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new
            {
                discoveredCount = configured.Count,
                models = configured.Select(m => ToModelDto(m, config)).ToList(),
                externalDiscoveryEnabled = EnvVarConfigured(config, "AI_API_KEY"),
            }, ctx.TraceIdentifier));
        });

        ai.MapDelete("/{id}", async (string id, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<AdminOpsDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var entity = await db.AiModels.FirstOrDefaultAsync(m => m.Id == id);
            if (entity is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "مدل یافت نشد.", 404, ctx.TraceIdentifier));
            db.AiModels.Remove(entity);
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { deleted = true, id }, ctx.TraceIdentifier));
        });

        var integ = app.MapGroup("/api/v1/integrations").RequireAuthorization(EshraghPolicies.AdminOnly);

        async Task<object> GetProviderConfigAsync(AdminOpsDbContext? db, string provider, string[] envKeys)
        {
            var row = db is null ? null : await db.Integrations.AsNoTracking().FirstOrDefaultAsync(i => i.Provider == provider);
            return new
            {
                provider,
                enabled = row?.Enabled ?? false,
                settings = row is null ? new { } : ParseJsonOrEmpty(row.SettingsJson),
                secretConfigured = envKeys.Any(k => EnvVarConfigured(config, k)),
                secretEnvKeys = envKeys,
                updatedBy = row?.UpdatedBy ?? "system",
                updatedAtUtc = row?.UpdatedAtUtc,
            };
        }

        async Task<IResult> PutProviderConfigAsync(string provider, string[] envKeys, JsonElement body, HttpContext ctx)
        {
            var db = ctx.RequestServices.GetService<AdminOpsDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var sanitized = StripSecretFields(body);
            var enabled = body.TryGetProperty("enabled", out var en) && en.ValueKind == JsonValueKind.True;

            var row = await db.Integrations.FirstOrDefaultAsync(i => i.Provider == provider);
            if (row is null)
            {
                row = new IntegrationConfigEntity { Provider = provider, Enabled = enabled, SettingsJson = sanitized, UpdatedBy = ctx.User.GetUserId(), UpdatedAtUtc = DateTimeOffset.UtcNow };
                db.Integrations.Add(row);
            }
            else
            {
                row.Enabled = enabled;
                row.SettingsJson = sanitized;
                row.UpdatedBy = ctx.User.GetUserId();
                row.UpdatedAtUtc = DateTimeOffset.UtcNow;
            }
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(await GetProviderConfigAsync(db, provider, envKeys), ctx.TraceIdentifier));
        }

        var tsmsEnvs = new[] { "TSMS_API_KEY", "TSMS_PASSWORD", "Integrations__TsmsApiKey" };
        var baleEnvs = new[] { "BALE_BOT_TOKEN", "BALE_WEBHOOK_SECRET", "Integrations__BaleBotToken" };

        integ.MapGet("/tsms", async (HttpContext ctx) =>
            Results.Ok(ApiOkResponse<object>.Success(await GetProviderConfigAsync(ctx.RequestServices.GetService<AdminOpsDbContext>(), "tsms", tsmsEnvs), ctx.TraceIdentifier)));
        integ.MapPut("/tsms", (JsonElement body, HttpContext ctx) => PutProviderConfigAsync("tsms", tsmsEnvs, body, ctx));
        integ.MapPost("/tsms/test", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<AdminOpsDbContext>();
            var configured = tsmsEnvs.Any(k => EnvVarConfigured(config, k));
            if (db is not null)
            {
                db.DeliveryLogs.Add(new IntegrationDeliveryLogEntity { Id = $"log-{Guid.NewGuid():N}"[..12], Provider = "tsms", Operation = "test", TargetMasked = "env-check", Success = configured, Summary = configured ? "کلید TSMS در محیط سرور موجود است." : "کلید TSMS تنظیم نشده است.", CreatedAtUtc = DateTimeOffset.UtcNow });
                await db.SaveChangesAsync();
            }
            return Results.Ok(ApiOkResponse<object>.Success(new { provider = "tsms", secretConfigured = configured, ok = configured }, ctx.TraceIdentifier));
        });

        integ.MapGet("/bale", async (HttpContext ctx) =>
            Results.Ok(ApiOkResponse<object>.Success(await GetProviderConfigAsync(ctx.RequestServices.GetService<AdminOpsDbContext>(), "bale", baleEnvs), ctx.TraceIdentifier)));
        integ.MapPut("/bale", (JsonElement body, HttpContext ctx) => PutProviderConfigAsync("bale", baleEnvs, body, ctx));
        integ.MapPost("/bale/test", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<AdminOpsDbContext>();
            var configured = baleEnvs.Any(k => EnvVarConfigured(config, k));
            if (db is not null)
            {
                db.DeliveryLogs.Add(new IntegrationDeliveryLogEntity { Id = $"log-{Guid.NewGuid():N}"[..12], Provider = "bale", Operation = "test", TargetMasked = "env-check", Success = configured, Summary = configured ? "توکن ربات بله در محیط سرور موجود است." : "توکن ربات بله تنظیم نشده است.", CreatedAtUtc = DateTimeOffset.UtcNow });
                await db.SaveChangesAsync();
            }
            return Results.Ok(ApiOkResponse<object>.Success(new { provider = "bale", secretConfigured = configured, ok = configured }, ctx.TraceIdentifier));
        });

        integ.MapGet("/status", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<AdminOpsDbContext>();
            return Results.Ok(ApiOkResponse<object>.Success(new
            {
                tsms = await GetProviderConfigAsync(db, "tsms", tsmsEnvs),
                bale = await GetProviderConfigAsync(db, "bale", baleEnvs),
                ai = new { secretConfigured = EnvVarConfigured(config, "AI_API_KEY") || EnvVarConfigured(config, "Integrations__AiApiKey") },
                shahkar = new { secretConfigured = EnvVarConfigured(config, "Integrations__ShahkarApiKey") },
            }, ctx.TraceIdentifier));
        });

        integ.MapGet("/delivery-logs", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<AdminOpsDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>() }, ctx.TraceIdentifier));
            var items = await db.DeliveryLogs.AsNoTracking().OrderByDescending(l => l.CreatedAtUtc).Take(100).ToListAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { items }, ctx.TraceIdentifier));
        });
    }
}

public sealed record UpsertAiModelRequest(string? Id, string? Provider, string? ModelName, string? DisplayName, string? EndpointUrl, bool? Enabled, string? ApiKeyEnvName, int? MaxTokens, decimal? Temperature);
