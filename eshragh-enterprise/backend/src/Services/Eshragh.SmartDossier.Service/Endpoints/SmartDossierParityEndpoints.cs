using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Eshragh.BuildingBlocks.Contracts.Common;
using Eshragh.BuildingBlocks.Contracts.Events;
using Eshragh.BuildingBlocks.Contracts.SmartDossier;
using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Eshragh.BuildingBlocks.Infrastructure.Security;
using Eshragh.SmartDossier.Service.Data;
using Eshragh.SmartDossier.Service.Seeds;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.SmartDossier.Service.Endpoints;

public static class SmartDossierParityEndpoints
{
    private const long MaxDocumentBytes = 10 * 1024 * 1024;
    private static readonly Regex SkillCodeRegex = new(@"^SK-\d{3,}$", RegexOptions.Compiled | RegexOptions.IgnoreCase);
    private static readonly HashSet<string> AllowedMimeTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "application/pdf",
        "image/jpeg",
        "image/png",
        "image/webp",
    };

    private static readonly string EphemeralSigningKey = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));

    private static string GetSigningKey(IConfiguration config)
    {
        var configured = config["Auth:InternalEventKey"] ?? config["OutboxRelay:InternalEventKey"];
        return !string.IsNullOrWhiteSpace(configured) ? configured : EphemeralSigningKey;
    }

    private static string ComputeSignature(string data, string secret)
    {
        var sig = HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(data));
        return Convert.ToHexString(sig).ToLowerInvariant();
    }

    public static string SanitizeFileName(string? raw)
    {
        var leaf = (raw ?? string.Empty).Replace('\\', '/').Split('/').LastOrDefault() ?? string.Empty;
        var safe = Regex.Replace(leaf, @"[\u0000-\u001f\u007f<>:""|?*]", string.Empty).Trim();
        if (safe.Length > 120) safe = safe[..120];
        return string.IsNullOrWhiteSpace(safe) ? "document" : safe;
    }

    public static bool HasValidMagicBytes(string mimeType, byte[] data)
    {
        if (data.Length == 0) return false;
        return mimeType.ToLowerInvariant() switch
        {
            "application/pdf" => data.Length >= 5 && data[0] == '%' && data[1] == 'P' && data[2] == 'D' && data[3] == 'F' && data[4] == '-',
            "image/png" => data.Length >= 8 && data[0] == 0x89 && data[1] == 0x50 && data[2] == 0x4E && data[3] == 0x47,
            "image/jpeg" => data.Length >= 3 && data[0] == 0xFF && data[1] == 0xD8 && data[2] == 0xFF,
            "image/webp" => data.Length >= 12 && data[0] == 'R' && data[1] == 'I' && data[2] == 'F' && data[3] == 'F' &&
                            data[8] == 'W' && data[9] == 'E' && data[10] == 'B' && data[11] == 'P',
            _ => false,
        };
    }

    private static string GetStorageRoot(WebApplication app, IConfiguration config)
    {
        var configured = config["Storage:RoleDocumentsRoot"];
        var root = !string.IsNullOrWhiteSpace(configured)
            ? Path.GetFullPath(configured)
            : Path.Combine(app.Environment.ContentRootPath, "App_Data", "role-documents");
        Directory.CreateDirectory(root);
        return root;
    }

    private static string BuildSignedDownloadUrl(string docId, string ownerPhone, string secret, int ttlSeconds = 300)
    {
        var exp = DateTimeOffset.UtcNow.AddSeconds(ttlSeconds).ToUnixTimeSeconds();
        var sig = ComputeSignature($"{docId}|{exp}|{ownerPhone}", secret);
        return $"/api/v1/role-documents/{Uri.EscapeDataString(docId)}/download?exp={exp}&sig={sig}";
    }

    private static object BuildDefaultPolicyObject() => new
    {
        requireHumanFinalApproval = true,
        officialCatalogTarget = 301,
        maxUnverifiedConfidence = 88,
        weights = new { content = 30, medium = 20, quality = 30, impact = 20 },
        otpLength = 4,
        baleTwoStepEnabled = true,
        baleMagicLinkTtlSeconds = 60,
        baleMagicLinkSingleUse = true,
        onboardingPoints = new { registrationPoints = 5, profileCompletedPoints = 10, firstActivityPoints = 20 },
        mandatoryFieldKeys = DossierRules.OfficialFieldKeys,
        internalPrompts = new
        {
            preReviewPrompt = "INTERNAL_DO_NOT_EXPOSE",
            documentPrompt = "INTERNAL_DO_NOT_EXPOSE",
            qaPrompt = "INTERNAL_DO_NOT_EXPOSE",
            reviewerSummaryPrompt = "INTERNAL_DO_NOT_EXPOSE",
        },
    };

    private static object RedactPolicyForPublic(string policyJson, int version)
    {
        try
        {
            using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(policyJson) ? "{}" : policyJson);
            var root = doc.RootElement;
            return new
            {
                version,
                requireHumanFinalApproval = true,
                officialCatalogTarget = root.TryGetProperty("officialCatalogTarget", out var t) ? t.GetInt32() : 301,
                maxUnverifiedConfidence = root.TryGetProperty("maxUnverifiedConfidence", out var m) ? m.GetInt32() : 88,
                weights = root.TryGetProperty("weights", out var w) ? JsonSerializer.Deserialize<object>(w.GetRawText()) : new { content = 30, medium = 20, quality = 30, impact = 20 },
                otpLength = root.TryGetProperty("otpLength", out var o) ? o.GetInt32() : 4,
                baleTwoStepEnabled = !root.TryGetProperty("baleTwoStepEnabled", out var b) || b.GetBoolean(),
                baleMagicLinkTtlSeconds = root.TryGetProperty("baleMagicLinkTtlSeconds", out var ttl) ? ttl.GetInt32() : 60,
                baleMagicLinkSingleUse = !root.TryGetProperty("baleMagicLinkSingleUse", out var su) || su.GetBoolean(),
                onboardingPoints = root.TryGetProperty("onboardingPoints", out var op) ? JsonSerializer.Deserialize<object>(op.GetRawText()) : new { registrationPoints = 5, profileCompletedPoints = 10, firstActivityPoints = 20 },
                // Internal prompt templates are intentionally NEVER returned on public GET /policy.
            };
        }
        catch
        {
            return new
            {
                version,
                requireHumanFinalApproval = true,
                officialCatalogTarget = 301,
                maxUnverifiedConfidence = 88,
                weights = new { content = 30, medium = 20, quality = 30, impact = 20 },
            };
        }
    }

    private static object ToCatalogDto(SkillCatalogEntity e) => new
    {
        id = e.Id,
        role = e.Role,
        domain = e.Domain,
        specialty = e.Specialty,
        tendency = e.Tendency,
        skill = e.SkillTitle,
        description = e.Description,
        requiredDocs = e.RequiredDocs,
        verificationRules = ParseJsonOrEmpty(e.VerificationRulesJson),
        active = e.Active,
        sortOrder = e.SortOrder,
        version = e.Version,
        legacyId = e.LegacyId ?? e.Id,
        updatedAtUtc = e.UpdatedAtUtc,
    };

    private static object ParseJsonOrEmpty(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return new { };
        try { return JsonSerializer.Deserialize<JsonElement>(raw); }
        catch { return new { }; }
    }

    private static void AddAudit(SmartDossierDbContext db, string caseId, string fieldKey, string action, HttpContext ctx, string reason, object? details = null)
    {
        db.AuditLogs.Add(new DossierAuditLogEntity
        {
            Id = $"aud-{Guid.NewGuid():N}"[..16],
            CaseId = caseId,
            FieldKey = fieldKey,
            Action = action,
            ActorId = ctx.User.GetUserId(),
            ActorType = string.IsNullOrWhiteSpace(ctx.User.GetActorType()) ? "human" : ctx.User.GetActorType(),
            CorrelationId = ctx.TraceIdentifier,
            Reason = reason,
            DetailsJson = details is null ? "{}" : JsonSerializer.Serialize(details),
            CreatedAtUtc = DateTimeOffset.UtcNow,
        });
    }

    public static void MapSmartDossierParityEndpoints(this WebApplication app)
    {
        var config = app.Configuration;
        MapCatalogEndpoints(app);
        MapDossierExtendedEndpoints(app);
        MapRoleQaEndpoints(app);
        MapRoleDocumentEndpoints(app, config);
    }

    private static void MapCatalogEndpoints(WebApplication app)
    {
        var cat = app.MapGroup("/api/v1/catalog");

        cat.MapGet("/", async (string? q, string? role, string? domain, bool? activeOnly, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            IEnumerable<SkillCatalogEntity> items = db is not null
                ? await db.Catalog.AsNoTracking().OrderBy(c => c.SortOrder).ThenBy(c => c.Id).ToListAsync()
                : OfficialCatalogLoader.GetOfficialEntries();

            if (activeOnly == true) items = items.Where(c => c.Active);
            if (!string.IsNullOrWhiteSpace(role) && role != "همه")
                items = items.Where(c => string.Equals(c.Role, role.Trim(), StringComparison.OrdinalIgnoreCase));
            if (!string.IsNullOrWhiteSpace(domain))
                items = items.Where(c => string.Equals(c.Domain, domain.Trim(), StringComparison.OrdinalIgnoreCase));
            if (!string.IsNullOrWhiteSpace(q))
                items = items.Where(c => $"{c.Id} {c.Role} {c.Domain} {c.Specialty} {c.Tendency} {c.SkillTitle} {c.Description}".Contains(q.Trim(), StringComparison.OrdinalIgnoreCase));

            var list = items.Select(ToCatalogDto).ToList();
            return Results.Ok(ApiOkResponse<object>.Success(new
            {
                items = list,
                totalCount = list.Count,
                officialCatalogTarget = 301,
            }, ctx.TraceIdentifier));
        });

        cat.MapGet("/tree", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            var all = db is not null
                ? await db.Catalog.AsNoTracking().Where(c => c.Active).OrderBy(c => c.SortOrder).ToListAsync()
                : OfficialCatalogLoader.GetOfficialEntries().Where(c => c.Active).ToList();

            var tree = all.GroupBy(c => c.Role)
                .Select(rg => new
                {
                    role = rg.Key,
                    count = rg.Count(),
                    domains = rg.GroupBy(c => c.Domain)
                        .Select(dg => new
                        {
                            domain = dg.Key,
                            count = dg.Count(),
                            specialties = dg.GroupBy(c => c.Specialty)
                                .Select(sg => new
                                {
                                    specialty = sg.Key,
                                    count = sg.Count(),
                                    skills = sg.Select(ToCatalogDto).ToList(),
                                }).ToList(),
                        }).ToList(),
                }).ToList();

            return Results.Ok(ApiOkResponse<object>.Success(new { roles = tree, totalCount = all.Count }, ctx.TraceIdentifier));
        });

        cat.MapGet("/roles", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            var all = db is not null
                ? await db.Catalog.AsNoTracking().ToListAsync()
                : OfficialCatalogLoader.GetOfficialEntries().ToList();

            var roles = all.GroupBy(c => c.Role)
                .Select((g, i) => new
                {
                    id = g.Key,
                    code = $"ROLE-{i + 1:00}",
                    title = g.Key,
                    skillCount = g.Count(),
                    domains = g.Select(x => x.Domain).Where(x => !string.IsNullOrWhiteSpace(x)).Distinct().ToList(),
                }).ToList();

            return Results.Ok(ApiOkResponse<object>.Success(new { items = roles, totalRoles = roles.Count }, ctx.TraceIdentifier));
        });

        cat.MapGet("/roles/{id}", async (string id, HttpContext ctx) =>
        {
            var roleName = Uri.UnescapeDataString(id).Trim();
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            var all = db is not null
                ? await db.Catalog.AsNoTracking().ToListAsync()
                : OfficialCatalogLoader.GetOfficialEntries().ToList();

            var matched = all.Where(c => string.Equals(c.Role, roleName, StringComparison.OrdinalIgnoreCase)).ToList();
            if (matched.Count == 0)
                return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "نقش مورد نظر یافت نشد.", 404, ctx.TraceIdentifier));

            return Results.Ok(ApiOkResponse<object>.Success(new
            {
                id = matched[0].Role,
                title = matched[0].Role,
                skillCount = matched.Count,
                skills = matched.Select(ToCatalogDto).ToList(),
            }, ctx.TraceIdentifier));
        });

        cat.MapGet("/skills/{id}", async (string id, HttpContext ctx) =>
        {
            var code = id.Trim().ToUpperInvariant();
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            var entry = db is not null
                ? await db.Catalog.AsNoTracking().FirstOrDefaultAsync(c => c.Id == code)
                : OfficialCatalogLoader.GetOfficialEntries().FirstOrDefault(c => string.Equals(c.Id, code, StringComparison.OrdinalIgnoreCase));

            return entry is null
                ? Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "مهارت مورد نظر یافت نشد.", 404, ctx.TraceIdentifier))
                : Results.Ok(ApiOkResponse<object>.Success(ToCatalogDto(entry), ctx.TraceIdentifier));
        });

        cat.MapPost("/", async (CatalogUpsertRequest req, HttpContext ctx) =>
        {
            var code = (req.Id ?? string.Empty).Trim().ToUpperInvariant();
            if (!SkillCodeRegex.IsMatch(code))
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "کد مهارت باید با الگوی SK-xxx باشد.", 400, ctx.TraceIdentifier));

            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            if (await db.Catalog.AnyAsync(c => c.Id == code))
                return Results.Conflict(ApiErrorResponse.Create("CONFLICT", $"کد مهارت {code} تکراری است.", 409, ctx.TraceIdentifier));

            var entity = new SkillCatalogEntity
            {
                Id = code,
                Role = (req.Role ?? string.Empty).Trim(),
                Domain = (req.Domain ?? string.Empty).Trim(),
                Specialty = (req.Specialty ?? string.Empty).Trim(),
                Tendency = (req.Tendency ?? string.Empty).Trim(),
                SkillTitle = (req.Skill ?? req.Tendency ?? code).Trim(),
                Description = (req.Description ?? string.Empty).Trim(),
                RequiredDocs = (req.RequiredDocs ?? string.Empty).Trim(),
                VerificationRulesJson = req.VerificationRules.HasValue ? req.VerificationRules.Value.GetRawText() : "{}",
                Active = req.Active ?? true,
                SortOrder = req.SortOrder ?? (await db.Catalog.CountAsync() + 1),
                Version = 1,
                LegacyId = code,
                UpdatedAtUtc = DateTimeOffset.UtcNow,
            };
            db.Catalog.Add(entity);
            AddAudit(db, "", "skills", "catalog_created", ctx, $"افزودن مهارت {code}", new { code });
            await db.SaveChangesAsync();
            return Results.Created($"/api/v1/catalog/skills/{code}", ApiOkResponse<object>.Success(ToCatalogDto(entity), ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.AdminOnly);

        cat.MapPut("/{id}", async (string id, CatalogUpsertRequest req, HttpContext ctx) =>
        {
            var code = id.Trim().ToUpperInvariant();
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var entity = await db.Catalog.FirstOrDefaultAsync(c => c.Id == code);
            if (entity is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "مهارت مورد نظر یافت نشد.", 404, ctx.TraceIdentifier));

            if (req.Role is not null) entity.Role = req.Role.Trim();
            if (req.Domain is not null) entity.Domain = req.Domain.Trim();
            if (req.Specialty is not null) entity.Specialty = req.Specialty.Trim();
            if (req.Tendency is not null) entity.Tendency = req.Tendency.Trim();
            if (req.Skill is not null) entity.SkillTitle = req.Skill.Trim();
            if (req.Description is not null) entity.Description = req.Description.Trim();
            if (req.RequiredDocs is not null) entity.RequiredDocs = req.RequiredDocs.Trim();
            if (req.VerificationRules.HasValue) entity.VerificationRulesJson = req.VerificationRules.Value.GetRawText();
            if (req.Active.HasValue) entity.Active = req.Active.Value;
            if (req.SortOrder.HasValue) entity.SortOrder = req.SortOrder.Value;
            entity.Version += 1;
            entity.UpdatedAtUtc = DateTimeOffset.UtcNow;
            AddAudit(db, "", "skills", "catalog_updated", ctx, $"ویرایش مهارت {code}", new { code, version = entity.Version });
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(ToCatalogDto(entity), ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.AdminOnly);

        cat.MapDelete("/{id}", async (string id, HttpContext ctx) =>
        {
            var code = id.Trim().ToUpperInvariant();
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var entity = await db.Catalog.FirstOrDefaultAsync(c => c.Id == code);
            if (entity is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "مهارت یافت نشد.", 404, ctx.TraceIdentifier));
            db.Catalog.Remove(entity);
            AddAudit(db, "", "skills", "catalog_deleted", ctx, $"حذف مهارت {code}", new { code });
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { deleted = true, id = code }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.AdminOnly);

        cat.MapPost("/import", async (CatalogBulkRequest req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var items = req.Items ?? [];
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var it in items)
            {
                var c = (it.Id ?? string.Empty).Trim().ToUpperInvariant();
                if (!SkillCodeRegex.IsMatch(c))
                    return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", $"کد مهارت «{c}» نامعتبر است.", 400, ctx.TraceIdentifier));
                if (!seen.Add(c))
                    return Results.Conflict(ApiErrorResponse.Create("DUPLICATE_ID", $"کد مهارت تکراری در فایل ورودی: {c}", 409, ctx.TraceIdentifier));
            }

            var existing = await db.Catalog.ToDictionaryAsync(c => c.Id, StringComparer.OrdinalIgnoreCase);
            var inserted = 0;
            var updated = 0;
            var now = DateTimeOffset.UtcNow;

            foreach (var it in items)
            {
                var code = it.Id!.Trim().ToUpperInvariant();
                if (existing.TryGetValue(code, out var row))
                {
                    if (it.Role is not null) row.Role = it.Role.Trim();
                    if (it.Domain is not null) row.Domain = it.Domain.Trim();
                    if (it.Specialty is not null) row.Specialty = it.Specialty.Trim();
                    if (it.Tendency is not null) row.Tendency = it.Tendency.Trim();
                    if (it.Skill is not null) row.SkillTitle = it.Skill.Trim();
                    if (it.Description is not null) row.Description = it.Description.Trim();
                    if (it.RequiredDocs is not null) row.RequiredDocs = it.RequiredDocs.Trim();
                    if (it.Active.HasValue) row.Active = it.Active.Value;
                    row.UpdatedAtUtc = now;
                    updated++;
                }
                else
                {
                    db.Catalog.Add(new SkillCatalogEntity
                    {
                        Id = code,
                        Role = (it.Role ?? string.Empty).Trim(),
                        Domain = (it.Domain ?? string.Empty).Trim(),
                        Specialty = (it.Specialty ?? string.Empty).Trim(),
                        Tendency = (it.Tendency ?? string.Empty).Trim(),
                        SkillTitle = (it.Skill ?? it.Tendency ?? code).Trim(),
                        Description = (it.Description ?? string.Empty).Trim(),
                        RequiredDocs = (it.RequiredDocs ?? string.Empty).Trim(),
                        Active = it.Active ?? true,
                        SortOrder = it.SortOrder ?? 999,
                        Version = 1,
                        LegacyId = code,
                        UpdatedAtUtc = now,
                    });
                    inserted++;
                }
            }

            AddAudit(db, "", "skills", "catalog_import", ctx, "ورود گروهی کاتالوگ", new { inserted, updated });
            await db.SaveChangesAsync();
            var total = await db.Catalog.CountAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { inserted, updated, total }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.AdminOnly);

        cat.MapPost("/bulk-update", async (CatalogBulkRequest req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var existing = await db.Catalog.ToDictionaryAsync(c => c.Id, StringComparer.OrdinalIgnoreCase);
            var updated = 0;
            foreach (var it in req.Items ?? [])
            {
                var code = (it.Id ?? string.Empty).Trim().ToUpperInvariant();
                if (!existing.TryGetValue(code, out var row)) continue;
                if (it.Active.HasValue) row.Active = it.Active.Value;
                if (it.RequiredDocs is not null) row.RequiredDocs = it.RequiredDocs.Trim();
                if (it.SortOrder.HasValue) row.SortOrder = it.SortOrder.Value;
                row.Version += 1;
                row.UpdatedAtUtc = DateTimeOffset.UtcNow;
                updated++;
            }
            AddAudit(db, "", "skills", "catalog_bulk_update", ctx, "ویرایش دسته‌ای کاتالوگ", new { updated });
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { updated }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.AdminOnly);

        cat.MapPost("/reset", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var restored = await OfficialCatalogLoader.ResetToOfficialAsync(db, ctx.RequestAborted);
            AddAudit(db, "", "skills", "catalog_reset", ctx, "بازنشانی کاتالوگ به نسخه رسمی ۳۰۱", new { restored });
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { restored, totalCount = await db.Catalog.CountAsync() }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.AdminOnly);

        cat.MapGet("/export", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            var list = db is not null
                ? await db.Catalog.AsNoTracking().OrderBy(c => c.SortOrder).ThenBy(c => c.Id).ToListAsync()
                : OfficialCatalogLoader.GetOfficialEntries().ToList();

            return Results.Ok(ApiOkResponse<object>.Success(new
            {
                exportedAtUtc = DateTimeOffset.UtcNow,
                totalCount = list.Count,
                items = list.Select(ToCatalogDto).ToList(),
            }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.AdminOnly);
    }

    private static void MapDossierExtendedEndpoints(WebApplication app)
    {
        var api = app.MapGroup("/api/v1/dossiers");

        api.MapGet("/policy", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is not null)
            {
                var active = await db.PolicyVersions.AsNoTracking()
                    .Where(p => p.IsActive)
                    .OrderByDescending(p => p.Version)
                    .FirstOrDefaultAsync();
                if (active is not null)
                    return Results.Ok(ApiOkResponse<object>.Success(RedactPolicyForPublic(active.PolicyJson, active.Version), ctx.TraceIdentifier));
            }
            return Results.Ok(ApiOkResponse<object>.Success(RedactPolicyForPublic(JsonSerializer.Serialize(BuildDefaultPolicyObject()), 1), ctx.TraceIdentifier));
        });

        api.MapPut("/policy", async (UpdateDossierPolicyRequest req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var currentMax = await db.PolicyVersions.Select(p => (int?)p.Version).MaxAsync() ?? 0;
            var nextVersion = currentMax + 1;
            var actives = await db.PolicyVersions.Where(p => p.IsActive).ToListAsync();
            foreach (var a in actives) a.IsActive = false;

            var json = req.Policy.HasValue ? req.Policy.Value.GetRawText() : JsonSerializer.Serialize(BuildDefaultPolicyObject());
            var entity = new DossierPolicyVersionEntity
            {
                Version = nextVersion,
                PolicyJson = json,
                ChangedBy = ctx.User.GetUserId(),
                Reason = string.IsNullOrWhiteSpace(req.Reason) ? "به‌روزرسانی سیاست پرونده هوشمند" : req.Reason.Trim(),
                IsActive = true,
                CreatedAtUtc = DateTimeOffset.UtcNow,
            };
            db.PolicyVersions.Add(entity);
            AddAudit(db, "", "policy", "policy_updated", ctx, entity.Reason, new { version = nextVersion });
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(RedactPolicyForPublic(entity.PolicyJson, entity.Version), ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.AdminOnly);

        api.MapGet("/policy/versions", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>() }, ctx.TraceIdentifier));
            var items = await db.PolicyVersions.AsNoTracking().OrderByDescending(p => p.Version)
                .Select(p => new { version = p.Version, changedBy = p.ChangedBy, reason = p.Reason, isActive = p.IsActive, createdAtUtc = p.CreatedAtUtc })
                .ToListAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { items }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.AdminOnly);

        api.MapPost("/policy/rollback", async (RollbackPolicyRequest req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var target = await db.PolicyVersions.AsNoTracking().FirstOrDefaultAsync(p => p.Version == req.Version);
            if (target is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "نسخه مورد نظر یافت نشد.", 404, ctx.TraceIdentifier));

            var actives = await db.PolicyVersions.Where(p => p.IsActive).ToListAsync();
            foreach (var a in actives) a.IsActive = false;

            var nextVersion = (await db.PolicyVersions.Select(p => (int?)p.Version).MaxAsync() ?? 0) + 1;
            db.PolicyVersions.Add(new DossierPolicyVersionEntity
            {
                Version = nextVersion,
                PolicyJson = target.PolicyJson,
                ChangedBy = ctx.User.GetUserId(),
                Reason = $"بازگردانی از نسخه {target.Version}",
                IsActive = true,
                CreatedAtUtc = DateTimeOffset.UtcNow,
            });
            AddAudit(db, "", "policy", "policy_rollback", ctx, $"بازگردانی به نسخه {target.Version}", new { targetVersion = target.Version, newVersion = nextVersion });
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(RedactPolicyForPublic(target.PolicyJson, nextVersion), ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.AdminOnly);

        api.MapGet("/cases/{id}", async (string id, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "پرونده یافت نشد.", 404, ctx.TraceIdentifier));
            var dossier = await db.Cases.AsNoTracking().FirstOrDefaultAsync(c => c.Id == id);
            if (dossier is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "پرونده یافت نشد.", 404, ctx.TraceIdentifier));
            if (!ctx.User.IsReviewerOrAbove() && dossier.UserId != ctx.User.GetUserId() && dossier.UserPhone != ctx.User.GetPhone())
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه مشاهده این پرونده را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);

            var fields = await db.QueueItems.AsNoTracking().Where(q => q.CaseId == id).ToListAsync();
            var evidence = await db.EvidenceRecords.AsNoTracking().Where(e => e.CaseId == id).ToListAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new
            {
                dossier = new { dossier.Id, dossier.ActivityCardId, dossier.UserId, dossier.UserPhone, dossier.ActivityTitle, dossier.CaseStatus, dossier.PolicyVersion, dossier.CreatedAtUtc, dossier.UpdatedAtUtc },
                fields,
                evidence,
            }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapGet("/cases/{id}/fields", async (string id, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "پرونده یافت نشد.", 404, ctx.TraceIdentifier));
            var dossier = await db.Cases.AsNoTracking().FirstOrDefaultAsync(c => c.Id == id);
            if (dossier is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "پرونده یافت نشد.", 404, ctx.TraceIdentifier));
            if (!ctx.User.IsReviewerOrAbove() && dossier.UserId != ctx.User.GetUserId() && dossier.UserPhone != ctx.User.GetPhone())
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه مشاهده فیلدهای این پرونده را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);

            var fields = await db.QueueItems.AsNoTracking().Where(q => q.CaseId == id).ToListAsync();
            var evidence = await db.EvidenceRecords.AsNoTracking().Where(e => e.CaseId == id).ToListAsync();
            var items = fields.Select(f => new
            {
                f.FieldItemId,
                f.CaseId,
                f.ActivityCardId,
                f.FieldKey,
                f.Status,
                f.ConfidencePct,
                f.ReviewerId,
                f.ReviewerNote,
                f.ReviewedAtUtc,
                f.UpdatedAtUtc,
                evidence = evidence.Where(e => string.Equals(e.FieldKey, f.FieldKey, StringComparison.OrdinalIgnoreCase)).ToList(),
            }).ToList();

            return Results.Ok(ApiOkResponse<object>.Success(new { items }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        async Task<IResult> AttachDocumentHandler(string caseId, string fieldKey, AttachFieldEvidenceRequest req, HttpContext ctx)
        {
            if (!DossierRules.IsOfficialFieldKey(fieldKey))
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", $"کلید فیلد «{fieldKey}» معتبر نیست.", 400, ctx.TraceIdentifier));
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var dossier = await db.Cases.AsNoTracking().FirstOrDefaultAsync(c => c.Id == caseId);
            if (dossier is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "پرونده یافت نشد.", 404, ctx.TraceIdentifier));
            if (!ctx.User.IsAdminOrDeveloper() && dossier.UserId != ctx.User.GetUserId() && dossier.UserPhone != ctx.User.GetPhone())
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه ثبت مدرک برای این پرونده را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);

            var item = await db.QueueItems.FirstOrDefaultAsync(q => q.CaseId == caseId && q.FieldKey == fieldKey);
            if (item is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "فیلد یافت نشد.", 404, ctx.TraceIdentifier));

            var ev = new EvidenceRecordEntity
            {
                EvidenceId = $"ev-{Guid.NewGuid():N}"[..15],
                CaseId = caseId,
                FieldKey = fieldKey,
                SourceType = string.IsNullOrWhiteSpace(req.SourceType) ? "document" : req.SourceType.Trim(),
                SourceReference = (req.DocumentId ?? req.SourceReference ?? string.Empty).Trim(),
                Claim = (req.Note ?? "بارگذاری مدرک جدید توسط کاربر").Trim(),
                ReliabilityScore = 60,
                DirectnessScore = 70,
                FreshnessScore = 100,
                CreatedAtUtc = DateTimeOffset.UtcNow,
            };
            db.EvidenceRecords.Add(ev);
            item.Status = "pending_human_review";
            item.ReviewerNote = ev.Claim;
            item.UpdatedAtUtc = DateTimeOffset.UtcNow;
            AddAudit(db, caseId, fieldKey, "field_document_submitted", ctx, ev.Claim, new { ev.EvidenceId, ev.SourceReference });
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { field = item, evidence = ev }, ctx.TraceIdentifier));
        }

        api.MapPost("/cases/{id}/fields/{fieldKey}/document", AttachDocumentHandler).RequireAuthorization(EshraghPolicies.Authenticated);
        api.MapPost("/cases/{caseId}/fields/{fieldKey}/documents", AttachDocumentHandler).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapPost("/cases/{id}/fields/{fieldKey}/revision", async (string id, string fieldKey, AttachFieldEvidenceRequest req, HttpContext ctx) =>
        {
            if (!DossierRules.IsOfficialFieldKey(fieldKey))
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", $"کلید فیلد «{fieldKey}» معتبر نیست.", 400, ctx.TraceIdentifier));
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var dossier = await db.Cases.AsNoTracking().FirstOrDefaultAsync(c => c.Id == id);
            if (dossier is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "پرونده یافت نشد.", 404, ctx.TraceIdentifier));
            if (!ctx.User.IsAdminOrDeveloper() && dossier.UserId != ctx.User.GetUserId() && dossier.UserPhone != ctx.User.GetPhone())
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه اصلاح این پرونده را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);

            var item = await db.QueueItems.FirstOrDefaultAsync(q => q.CaseId == id && q.FieldKey == fieldKey);
            if (item is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "فیلد یافت نشد.", 404, ctx.TraceIdentifier));

            var note = string.IsNullOrWhiteSpace(req.Note) ? "ارسال اصلاحیه توسط کاربر" : req.Note.Trim();
            db.EvidenceRecords.Add(new EvidenceRecordEntity
            {
                EvidenceId = $"ev-{Guid.NewGuid():N}"[..15],
                CaseId = id,
                FieldKey = fieldKey,
                SourceType = "user_text",
                SourceReference = req.SourceReference ?? "revision",
                Claim = note,
                CreatedAtUtc = DateTimeOffset.UtcNow,
            });
            item.Status = "pending_human_review";
            item.ReviewerNote = note;
            item.UpdatedAtUtc = DateTimeOffset.UtcNow;
            AddAudit(db, id, fieldKey, "field_revision_submitted", ctx, note);
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(item, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapPost("/cases/{id}/fields/{fieldKey}/reopen", async (string id, string fieldKey, HttpContext ctx) =>
        {
            if (!DossierRules.IsOfficialFieldKey(fieldKey))
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", $"کلید فیلد «{fieldKey}» معتبر نیست.", 400, ctx.TraceIdentifier));
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var dossier = await db.Cases.AsNoTracking().FirstOrDefaultAsync(c => c.Id == id);
            if (dossier is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "پرونده یافت نشد.", 404, ctx.TraceIdentifier));
            if (!ctx.User.IsReviewerOrAbove() && dossier.UserId != ctx.User.GetUserId() && dossier.UserPhone != ctx.User.GetPhone())
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه بازگشایی این فیلد را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);

            var item = await db.QueueItems.FirstOrDefaultAsync(q => q.CaseId == id && q.FieldKey == fieldKey);
            if (item is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "فیلد یافت نشد.", 404, ctx.TraceIdentifier));

            item.Status = "pending_human_review";
            item.ReviewerNote = "بازگشایی مجدد برای بررسی کارشناس";
            item.UpdatedAtUtc = DateTimeOffset.UtcNow;
            AddAudit(db, id, fieldKey, "field_reopened", ctx, item.ReviewerNote);
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(item, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapPost("/cases/{id}/initial-verify", async (string id, InitialVerifyRequest req, HttpContext ctx) =>
        {
            var status = (req.Status ?? "in_human_review").Trim();
            if (DossierRules.IsHumanOnlyStatus(status) && status.Equals("approved", StringComparison.OrdinalIgnoreCase))
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "برای تأیید نهایی از مسیر final-decision پس از بررسی تمام فیلدهای اجباری استفاده کنید.", 400, ctx.TraceIdentifier));

            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var dossier = await db.Cases.FirstOrDefaultAsync(c => c.Id == id);
            if (dossier is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "پرونده یافت نشد.", 404, ctx.TraceIdentifier));

            dossier.CaseStatus = status;
            dossier.UpdatedAtUtc = DateTimeOffset.UtcNow;
            AddAudit(db, id, "", "initial_verify", ctx, req.Note ?? "بررسی اولیه کارشناس", new { status });
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(dossier, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.ReviewerOrAbove);

        api.MapPost("/cases/{id}/evaluate", async (string id, CaseEvaluateRequest req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);
            var dossier = await db.Cases.FirstOrDefaultAsync(c => c.Id == id);
            if (dossier is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "پرونده یافت نشد.", 404, ctx.TraceIdentifier));

            var weights = new WeightedIndicatorWeights(req.ContentWeight ?? 30m, req.MediumWeight ?? 20m, req.QualityWeight ?? 30m, req.ImpactWeight ?? 20m);
            var scores = new WeightedIndicatorScores(req.ContentScore, req.MediumScore, req.QualityScore, req.ImpactScore);
            WeightedScoreResult computed;
            try { computed = DossierRules.CalculateWeightedScore(scores, weights); }
            catch (ArgumentException ex) { return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", ex.Message, 400, ctx.TraceIdentifier)); }

            var now = DateTimeOffset.UtcNow;
            var evalId = $"eval-{Guid.NewGuid():N}"[..14];
            var evt = new PerformanceEvaluatedEvent($"evt-{Guid.NewGuid():N}"[..16], ctx.TraceIdentifier, id, evalId, dossier.UserId, computed.FinalScore, computed.Grade, now);
            db.OutboxMessages.Add(new OutboxMessageEntity
            {
                Id = evt.EventId,
                EventType = evt.EventType,
                CorrelationId = evt.CorrelationId,
                IdempotencyKey = evt.IdempotencyKey,
                PayloadJson = JsonSerializer.Serialize(evt),
                Status = OutboxStatuses.Pending,
                OccurredAtUtc = now,
            });
            db.Notifications.Add(new DossierNotificationEntity
            {
                Id = $"dn-{Guid.NewGuid():N}"[..14],
                UserId = dossier.UserId,
                UserPhone = dossier.UserPhone,
                CardId = dossier.ActivityCardId,
                CaseId = id,
                Title = "ثبت ارزیابی عملکرد",
                Message = $"امتیاز ارزیابی عملکرد فعالیت «{dossier.ActivityTitle}» ثبت شد: {computed.FinalScore} (سطح {computed.Grade}).",
                Status = "info",
                ActionUrl = "/my-page",
                CreatedAtUtc = now,
            });
            AddAudit(db, id, "", "case_evaluated", ctx, req.Note ?? "ارزیابی چهارشاخصه", new { computed.FinalScore, computed.Grade });
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { evaluationId = evalId, caseId = id, finalScore = computed.FinalScore, grade = computed.Grade }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.ReviewerOrAbove);

        api.MapGet("/notifications", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>() }, ctx.TraceIdentifier));
            var phone = ctx.User.GetPhone();
            var userId = ctx.User.GetUserId();
            var items = await db.Notifications.AsNoTracking()
                .Where(n => n.DismissedAtUtc == null && (n.UserPhone == phone || n.UserId == userId))
                .OrderByDescending(n => n.CreatedAtUtc)
                .ToListAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { items }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapPost("/notifications/{id}/read", async (string id, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.NotFound();
            var item = await db.Notifications.FirstOrDefaultAsync(n => n.Id == id);
            if (item is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "اعلان یافت نشد.", 404, ctx.TraceIdentifier));
            if (!ctx.User.IsAdminOrDeveloper() && item.UserPhone != ctx.User.GetPhone() && item.UserId != ctx.User.GetUserId())
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "دسترسی مجاز نیست.", 403, ctx.TraceIdentifier), statusCode: 403);
            item.ReadAtUtc = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(item, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        api.MapGet("/audit-log", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>() }, ctx.TraceIdentifier));
            var items = await db.AuditLogs.AsNoTracking().OrderByDescending(a => a.CreatedAtUtc).Take(200).ToListAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { items }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.AdminOnly);

        api.MapGet("/feedback", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>() }, ctx.TraceIdentifier));
            var items = await db.Feedback.AsNoTracking().OrderByDescending(f => f.CreatedAtUtc).ToListAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { items }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.AdminOnly);
    }

    private static void MapRoleQaEndpoints(WebApplication app)
    {
        var qa = app.MapGroup("/api/v1/role-qa").RequireAuthorization(EshraghPolicies.Authenticated);

        static List<QaRecommendationDto> MatchCatalog(IEnumerable<SkillCatalogEntity> catalog, string description, IReadOnlyList<string> answers)
        {
            var text = $"{description} {string.Join(' ', answers)}".ToLowerInvariant();
            var tokens = Regex.Split(text, @"[\s،,.;:!?()\[\]/\\]+")
                .Where(t => t.Length >= 2)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .ToList();

            return catalog.Where(c => c.Active)
                .Select(c =>
                {
                    var haystack = $"{c.Role} {c.Domain} {c.Specialty} {c.Tendency} {c.SkillTitle} {c.Description} {c.MetadataJson}".ToLowerInvariant();
                    var hits = tokens.Count(t => haystack.Contains(t, StringComparison.OrdinalIgnoreCase));
                    var score = Math.Min(85, 25 + hits * 12);
                    return (Entry: c, Hits: hits, Score: score);
                })
                .OrderByDescending(x => x.Hits)
                .ThenBy(x => x.Entry.SortOrder)
                .Take(5)
                .Select(x => new QaRecommendationDto(
                    x.Entry.Id,
                    x.Entry.Role,
                    x.Entry.Domain,
                    x.Entry.Specialty,
                    x.Entry.Tendency,
                    x.Entry.SkillTitle,
                    x.Entry.RequiredDocs,
                    x.Score))
                .ToList();
        }

        static List<QaQuestionDto> BuildQuestions(IReadOnlyList<QaRecommendationDto> candidates)
        {
            var roles = candidates.Select(c => c.Role).Distinct().Take(3).ToList();
            if (roles.Count == 0) roles = ["آفرینشگر", "توزیعگر", "مرجع پاسخ"];

            return
            [
                new QaQuestionDto(
                    "q-output",
                    "output_type",
                    "خروجی واقعی فعالیت شما بیشتر کدام است؟",
                    "activity_outputs",
                    [
                        new QaOptionDto("opt-produce", "تولید محتوای اصیل (متن، صوت، تصویر یا اجرا)", "آفرینشگر"),
                        new QaOptionDto("opt-publish", "انتشار، مدیریت کانال یا پویش رسانه‌ای", "توزیعگر"),
                        new QaOptionDto("opt-teach", "آموزش، کارگاه یا پاسخگویی تخصصی", "آموزشگر"),
                        new QaOptionDto("opt-tech", "طراحی ابزار، سامانه یا زیرساخت فنی", "فناور"),
                    ]),
                new QaQuestionDto(
                    "q-ownership",
                    "environment_ownership",
                    "نسبت شما با محیط انتشار اصلی فعالیت چیست؟",
                    "environment_ownership",
                    [
                        new QaOptionDto("opt-owner", "مالک یا بنیان‌گذار کانال/رسانه هستم", "مالکیت نیازمند احراز"),
                        new QaOptionDto("opt-admin", "ادمین یا مدیر انتشار در مجموعه دیگر هستم", "معرفی‌نامه یا اسکرین‌شات ادمینی"),
                        new QaOptionDto("opt-contrib", "به‌عنوان تولیدکننده یا همکار اثر ارسال می‌کنم", "نمونه اثر با ذکر نام"),
                    ]),
            ];
        }

        qa.MapGet("/sessions", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>() }, ctx.TraceIdentifier));
            var userId = ctx.User.GetUserId();
            var phone = ctx.User.GetPhone();
            var items = await db.RoleQaSessions.AsNoTracking()
                .Where(s => s.UserId == userId || s.UserPhone == phone)
                .OrderByDescending(s => s.UpdatedAtUtc)
                .ToListAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { items = items.Select(ToQaSessionDto).ToList() }, ctx.TraceIdentifier));
        });

        qa.MapPost("/sessions", async (StartRoleQaRequest req, HttpContext ctx) =>
        {
            var desc = (req.Description ?? string.Empty).Trim();
            if (desc.Length < 10)
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "لطفاً شرح کوتاه فعالیت خود را (حداقل ۱۰ کاراکتر) وارد کنید.", 400, ctx.TraceIdentifier));

            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var allSkills = await db.Catalog.AsNoTracking().ToListAsync();
            var candidates = MatchCatalog(allSkills, desc, []);
            var questions = BuildQuestions(candidates);
            var now = DateTimeOffset.UtcNow;

            var entity = new RoleQaSessionEntity
            {
                Id = $"qa-{Guid.NewGuid():N}"[..13],
                UserId = ctx.User.GetUserId(),
                UserPhone = ctx.User.GetPhone(),
                InitialDescription = desc[..Math.Min(1500, desc.Length)],
                Status = "in_progress",
                ActivityCardId = req.ActivityCardId,
                QuestionsJson = JsonSerializer.Serialize(questions),
                AnswersJson = "[]",
                RecommendationsJson = JsonSerializer.Serialize(candidates),
                CreatedAtUtc = now,
                UpdatedAtUtc = now,
            };
            db.RoleQaSessions.Add(entity);
            await db.SaveChangesAsync();
            return Results.Created($"/api/v1/role-qa/sessions/{entity.Id}", ApiOkResponse<object>.Success(ToQaSessionDto(entity), ctx.TraceIdentifier));
        });

        qa.MapGet("/sessions/{id}", async (string id, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.NotFound();
            var session = await db.RoleQaSessions.AsNoTracking().FirstOrDefaultAsync(s => s.Id == id);
            if (session is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "جلسه پرسش و پاسخ یافت نشد.", 404, ctx.TraceIdentifier));
            if (!ctx.User.IsAdminOrDeveloper() && session.UserId != ctx.User.GetUserId() && session.UserPhone != ctx.User.GetPhone())
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه دسترسی به این جلسه را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);
            return Results.Ok(ApiOkResponse<object>.Success(ToQaSessionDto(session), ctx.TraceIdentifier));
        });

        qa.MapPost("/sessions/{id}/answer", async (string id, AnswerRoleQaRequest req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var session = await db.RoleQaSessions.FirstOrDefaultAsync(s => s.Id == id);
            if (session is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "جلسه یافت نشد.", 404, ctx.TraceIdentifier));
            if (!ctx.User.IsAdminOrDeveloper() && session.UserId != ctx.User.GetUserId() && session.UserPhone != ctx.User.GetPhone())
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه پاسخ به این جلسه را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);

            var questions = JsonSerializer.Deserialize<List<QaQuestionDto>>(session.QuestionsJson) ?? [];
            var question = questions.FirstOrDefault(q => q.QuestionId == req.QuestionId);
            if (question is null)
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "شناسه سؤال متعلق به این جلسه نیست.", 400, ctx.TraceIdentifier));

            var option = question.Options.FirstOrDefault(o => o.OptionId == req.OptionId);
            if (option is null)
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "گزینه انتخاب‌شده متعلق به این سؤال نیست.", 400, ctx.TraceIdentifier));

            var answers = JsonSerializer.Deserialize<List<QaAnswerDto>>(session.AnswersJson) ?? [];
            answers.RemoveAll(a => a.QuestionId == req.QuestionId);
            answers.Add(new QaAnswerDto(question.QuestionId, option.OptionId, option.Label, option.Hint, DateTimeOffset.UtcNow));

            var allSkills = await db.Catalog.AsNoTracking().ToListAsync();
            var refined = MatchCatalog(allSkills, session.InitialDescription, answers.Select(a => $"{a.Label} {a.Hint}").ToList());

            session.AnswersJson = JsonSerializer.Serialize(answers);
            session.RecommendationsJson = JsonSerializer.Serialize(refined);
            session.Status = answers.Count >= questions.Count ? "completed" : "in_progress";
            session.UpdatedAtUtc = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();

            return Results.Ok(ApiOkResponse<object>.Success(ToQaSessionDto(session), ctx.TraceIdentifier));
        });

        qa.MapPost("/sessions/{id}/save", async (string id, SaveRoleQaRequest req, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var session = await db.RoleQaSessions.FirstOrDefaultAsync(s => s.Id == id);
            if (session is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "جلسه یافت نشد.", 404, ctx.TraceIdentifier));
            if (!ctx.User.IsAdminOrDeveloper() && session.UserId != ctx.User.GetUserId() && session.UserPhone != ctx.User.GetPhone())
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه ذخیره این جلسه را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);

            var skillId = (req.SkillId ?? string.Empty).Trim().ToUpperInvariant();
            var skill = await db.Catalog.AsNoTracking().FirstOrDefaultAsync(c => c.Id == skillId);
            if (skill is null)
                return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "مهارت انتخابی در کاتالوگ رسمی ۳۰۱ یافت نشد.", 400, ctx.TraceIdentifier));

            session.SavedSelectionJson = JsonSerializer.Serialize(new
            {
                skillId = skill.Id,
                role = skill.Role,
                domain = skill.Domain,
                specialty = skill.Specialty,
                tendency = skill.Tendency,
                skill = skill.SkillTitle,
                requiredDocs = skill.RequiredDocs,
                savedAtUtc = DateTimeOffset.UtcNow,
            });
            if (!string.IsNullOrWhiteSpace(req.ActivityCardId)) session.ActivityCardId = req.ActivityCardId.Trim();
            session.Status = "saved";
            session.UpdatedAtUtc = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(ToQaSessionDto(session), ctx.TraceIdentifier));
        });

        qa.MapPost("/sessions/{id}/restart", async (string id, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            var session = await db.RoleQaSessions.FirstOrDefaultAsync(s => s.Id == id);
            if (session is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "جلسه یافت نشد.", 404, ctx.TraceIdentifier));
            if (!ctx.User.IsAdminOrDeveloper() && session.UserId != ctx.User.GetUserId() && session.UserPhone != ctx.User.GetPhone())
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه بازنشانی این جلسه را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);

            session.AnswersJson = "[]";
            session.SavedSelectionJson = null;
            session.Status = "in_progress";
            session.UpdatedAtUtc = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(ToQaSessionDto(session), ctx.TraceIdentifier));
        });
    }

    private static object ToQaSessionDto(RoleQaSessionEntity s) => new
    {
        id = s.Id,
        userId = s.UserId,
        initialDescription = s.InitialDescription,
        status = s.Status,
        activityCardId = s.ActivityCardId,
        questions = ParseJsonOrEmpty(s.QuestionsJson),
        answers = ParseJsonOrEmpty(s.AnswersJson),
        recommendations = ParseJsonOrEmpty(s.RecommendationsJson),
        savedSelection = string.IsNullOrWhiteSpace(s.SavedSelectionJson) ? null : ParseJsonOrEmpty(s.SavedSelectionJson),
        createdAtUtc = s.CreatedAtUtc,
        updatedAtUtc = s.UpdatedAtUtc,
    };

    private static void MapRoleDocumentEndpoints(WebApplication app, IConfiguration config)
    {
        var docs = app.MapGroup("/api/v1/role-documents");
        var storageRoot = GetStorageRoot(app, config);

        docs.MapPost("/", async (HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Json(ApiErrorResponse.Create("DB_REQUIRED", "نیازمند پایگاه داده فعال است.", 503, ctx.TraceIdentifier), statusCode: 503);

            string fileName;
            string mimeType;
            string cardId = string.Empty;
            string caseId = string.Empty;
            string fieldKey = string.Empty;
            byte[] bytes;

            if (ctx.Request.HasFormContentType)
            {
                var form = await ctx.Request.ReadFormAsync(ctx.RequestAborted);
                var file = form.Files.GetFile("file");
                if (file is null || file.Length == 0)
                    return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "فایل ارسالی خالی است.", 400, ctx.TraceIdentifier));
                if (file.Length > MaxDocumentBytes)
                    return Results.Json(ApiErrorResponse.Create("VALIDATION_ERROR", "حجم فایل نباید بیش از ۱۰ مگابایت باشد.", 413, ctx.TraceIdentifier), statusCode: 413);

                fileName = SanitizeFileName(file.FileName);
                mimeType = (file.ContentType ?? string.Empty).Split(';', 2)[0].Trim().ToLowerInvariant();
                cardId = form["cardId"].ToString().Trim();
                caseId = form["caseId"].ToString().Trim();
                fieldKey = form["fieldKey"].ToString().Trim();
                using var ms = new MemoryStream();
                await file.CopyToAsync(ms, ctx.RequestAborted);
                bytes = ms.ToArray();
            }
            else
            {
                var req = await ctx.Request.ReadFromJsonAsync<UploadRoleDocumentJsonRequest>(cancellationToken: ctx.RequestAborted);
                if (req is null || string.IsNullOrWhiteSpace(req.ContentBase64))
                    return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "محتوای فایل الزامی است.", 400, ctx.TraceIdentifier));
                try { bytes = Convert.FromBase64String(req.ContentBase64); }
                catch { return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "فرمت base64 نامعتبر است.", 400, ctx.TraceIdentifier)); }
                if (bytes.Length == 0 || bytes.Length > MaxDocumentBytes)
                    return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "اندازه فایل نامعتبر است (حداکثر ۱۰ مگابایت).", 400, ctx.TraceIdentifier));

                fileName = SanitizeFileName(req.FileName);
                mimeType = (req.MimeType ?? string.Empty).Trim().ToLowerInvariant();
                cardId = (req.CardId ?? string.Empty).Trim();
                caseId = (req.CaseId ?? string.Empty).Trim();
                fieldKey = (req.FieldKey ?? string.Empty).Trim();
            }

            if (!AllowedMimeTypes.Contains(mimeType))
                return Results.Json(ApiErrorResponse.Create("UNSUPPORTED_MEDIA_TYPE", "فقط PDF، PNG، JPEG یا WebP مجاز است.", 415, ctx.TraceIdentifier), statusCode: 415);

            if (!HasValidMagicBytes(mimeType, bytes))
                return Results.Json(ApiErrorResponse.Create("INVALID_SIGNATURE", "امضای محتوای فایل با نوع اعلام‌شده مطابقت ندارد.", 415, ctx.TraceIdentifier), statusCode: 415);

            var docId = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
            var storageKey = $"{docId}.bin";
            var fullPath = Path.Combine(storageRoot, storageKey);
            await File.WriteAllBytesAsync(fullPath, bytes, ctx.RequestAborted);

            var hash = Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();
            var entity = new RoleDocumentEntity
            {
                Id = docId,
                OwnerUserId = ctx.User.GetUserId(),
                OwnerPhone = ctx.User.GetPhone(),
                CardId = cardId,
                CaseId = caseId,
                FieldKey = fieldKey,
                FileName = fileName,
                StorageKey = storageKey,
                MimeType = mimeType,
                ByteSize = bytes.Length,
                Sha256Hash = hash,
                CreatedAtUtc = DateTimeOffset.UtcNow,
            };
            db.RoleDocuments.Add(entity);
            AddAudit(db, caseId, fieldKey, "role_document_uploaded", ctx, fileName, new { docId, mimeType, byteSize = bytes.Length });
            await db.SaveChangesAsync();

            var secret = GetSigningKey(config);
            return Results.Created($"/api/v1/role-documents/{docId}", ApiOkResponse<object>.Success(new
            {
                id = docId,
                fileName,
                mimeType,
                byteSize = bytes.Length,
                sha256Hash = hash,
                downloadUrl = BuildSignedDownloadUrl(docId, entity.OwnerPhone, secret),
            }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        docs.MapGet("/", async (string? cardId, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.Ok(ApiOkResponse<object>.Success(new { items = Array.Empty<object>() }, ctx.TraceIdentifier));
            var query = db.RoleDocuments.AsNoTracking();
            if (!ctx.User.IsReviewerOrAbove())
                query = query.Where(d => d.OwnerPhone == ctx.User.GetPhone() || d.OwnerUserId == ctx.User.GetUserId());
            if (!string.IsNullOrWhiteSpace(cardId))
                query = query.Where(d => d.CardId == cardId.Trim());

            var secret = GetSigningKey(config);
            var list = (await query.OrderByDescending(d => d.CreatedAtUtc).ToListAsync())
                .Select(d => new
                {
                    d.Id,
                    d.CardId,
                    d.CaseId,
                    d.FieldKey,
                    d.FileName,
                    d.MimeType,
                    d.ByteSize,
                    d.CreatedAtUtc,
                    downloadUrl = BuildSignedDownloadUrl(d.Id, d.OwnerPhone, secret),
                }).ToList();
            return Results.Ok(ApiOkResponse<object>.Success(new { items = list }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        docs.MapGet("/{id}", async (string id, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.NotFound();
            var doc = await db.RoleDocuments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == id);
            if (doc is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "سند یافت نشد.", 404, ctx.TraceIdentifier));
            if (!ctx.User.IsReviewerOrAbove() && doc.OwnerPhone != ctx.User.GetPhone() && doc.OwnerUserId != ctx.User.GetUserId())
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه دسترسی به این سند را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);

            var secret = GetSigningKey(config);
            return Results.Ok(ApiOkResponse<object>.Success(new
            {
                doc.Id,
                doc.CardId,
                doc.CaseId,
                doc.FieldKey,
                doc.FileName,
                doc.MimeType,
                doc.ByteSize,
                doc.Sha256Hash,
                doc.CreatedAtUtc,
                downloadUrl = BuildSignedDownloadUrl(doc.Id, doc.OwnerPhone, secret),
            }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        docs.MapGet("/{id}/download", async (string id, long? exp, string? sig, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.NotFound();
            var doc = await db.RoleDocuments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == id);
            if (doc is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "سند یافت نشد.", 404, ctx.TraceIdentifier));

            var authorizedBySession = ctx.User.Identity?.IsAuthenticated == true &&
                                      (ctx.User.IsReviewerOrAbove() || doc.OwnerPhone == ctx.User.GetPhone() || doc.OwnerUserId == ctx.User.GetUserId());
            var authorizedBySignature = false;
            if (exp.HasValue && !string.IsNullOrWhiteSpace(sig) && exp.Value >= DateTimeOffset.UtcNow.ToUnixTimeSeconds())
            {
                var expected = ComputeSignature($"{doc.Id}|{exp.Value}|{doc.OwnerPhone}", GetSigningKey(config));
                authorizedBySignature = CryptographicOperations.FixedTimeEquals(
                    Encoding.UTF8.GetBytes(expected),
                    Encoding.UTF8.GetBytes(sig.Trim().ToLowerInvariant()));
            }

            if (!authorizedBySession && !authorizedBySignature)
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "لینک دانلود نامعتبر یا منقضی است.", 403, ctx.TraceIdentifier), statusCode: 403);

            var fullPath = Path.Combine(storageRoot, Path.GetFileName(doc.StorageKey));
            if (!File.Exists(fullPath))
                return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "فایل فیزیکی سند یافت نشد.", 404, ctx.TraceIdentifier));

            ctx.Response.Headers.CacheControl = "private, no-store";
            ctx.Response.Headers["X-Content-Type-Options"] = "nosniff";
            ctx.Response.Headers["Content-Security-Policy"] = "default-src 'none'; sandbox";
            var bytes = await File.ReadAllBytesAsync(fullPath, ctx.RequestAborted);
            return Results.File(bytes, doc.MimeType, doc.FileName);
        });

        docs.MapDelete("/{id}", async (string id, HttpContext ctx) =>
        {
            var db = ctx.RequestServices.GetService<SmartDossierDbContext>();
            if (db is null) return Results.NotFound();
            var doc = await db.RoleDocuments.FirstOrDefaultAsync(d => d.Id == id);
            if (doc is null) return Results.NotFound(ApiErrorResponse.Create("NOT_FOUND", "سند یافت نشد.", 404, ctx.TraceIdentifier));
            if (!ctx.User.IsAdminOrDeveloper() && doc.OwnerPhone != ctx.User.GetPhone() && doc.OwnerUserId != ctx.User.GetUserId())
                return Results.Json(ApiErrorResponse.Create("FORBIDDEN", "اجازه حذف این سند را ندارید.", 403, ctx.TraceIdentifier), statusCode: 403);

            var fullPath = Path.Combine(storageRoot, Path.GetFileName(doc.StorageKey));
            if (File.Exists(fullPath)) File.Delete(fullPath);

            db.RoleDocuments.Remove(doc);
            AddAudit(db, doc.CaseId, doc.FieldKey, "role_document_deleted", ctx, doc.FileName, new { docId = id });
            await db.SaveChangesAsync();
            return Results.Ok(ApiOkResponse<object>.Success(new { deleted = true, id }, ctx.TraceIdentifier));
        }).RequireAuthorization(EshraghPolicies.Authenticated);
    }
}

public sealed record CatalogUpsertRequest(string? Id, string? Role, string? Domain, string? Specialty, string? Tendency, string? Skill, string? Description, string? RequiredDocs, JsonElement? VerificationRules, bool? Active, int? SortOrder);
public sealed record CatalogBulkRequest(IReadOnlyList<CatalogUpsertRequest>? Items);
public sealed record UpdateDossierPolicyRequest(JsonElement? Policy, string? Reason);
public sealed record RollbackPolicyRequest(int Version);
public sealed record AttachFieldEvidenceRequest(string? Note, string? SourceType = null, string? SourceReference = null, string? DocumentId = null);
public sealed record InitialVerifyRequest(string? Status, string? Note);
public sealed record CaseEvaluateRequest(decimal ContentScore, decimal MediumScore, decimal QualityScore, decimal ImpactScore, decimal? ContentWeight = 30m, decimal? MediumWeight = 20m, decimal? QualityWeight = 30m, decimal? ImpactWeight = 20m, string? Note = null);
public sealed record StartRoleQaRequest(string Description, string? ActivityCardId = null);
public sealed record AnswerRoleQaRequest(string QuestionId, string OptionId);
public sealed record SaveRoleQaRequest(string SkillId, string? ActivityCardId = null);
public sealed record QaOptionDto(string OptionId, string Label, string Hint);
public sealed record QaQuestionDto(string QuestionId, string Topic, string Prompt, string EvidenceGap, IReadOnlyList<QaOptionDto> Options);
public sealed record QaAnswerDto(string QuestionId, string OptionId, string Label, string Hint, DateTimeOffset AnsweredAtUtc);
public sealed record QaRecommendationDto(string SkillId, string Role, string Domain, string Specialty, string Tendency, string Skill, string RequiredDocs, int MatchScore);
public sealed record UploadRoleDocumentJsonRequest(string? FileName, string? MimeType, string? ContentBase64, string? CardId = null, string? CaseId = null, string? FieldKey = null);
