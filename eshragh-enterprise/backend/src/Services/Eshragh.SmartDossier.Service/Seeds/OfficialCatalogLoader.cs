using System.Reflection;
using System.Text.Json;
using Eshragh.SmartDossier.Service.Data;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.SmartDossier.Service.Seeds;

public static class OfficialCatalogLoader
{
    private static readonly Lazy<IReadOnlyList<SkillCatalogEntity>> CachedSeed = new(LoadFromEmbeddedResource);

    public static IReadOnlyList<SkillCatalogEntity> GetOfficialEntries() => CachedSeed.Value;

    private static IReadOnlyList<SkillCatalogEntity> LoadFromEmbeddedResource()
    {
        var assembly = Assembly.GetExecutingAssembly();
        var resourceName = assembly.GetManifestResourceNames()
            .FirstOrDefault(n => n.EndsWith("smart-skill-catalog-301.json", StringComparison.OrdinalIgnoreCase));
        if (resourceName is null) return [];

        using var stream = assembly.GetManifestResourceStream(resourceName);
        if (stream is null) return [];

        using var doc = JsonDocument.Parse(stream);
        if (doc.RootElement.ValueKind != JsonValueKind.Array) return [];

        var list = new List<SkillCatalogEntity>(320);
        var idx = 0;
        foreach (var el in doc.RootElement.EnumerateArray())
        {
            idx++;
            var id = GetStr(el, "id").Trim().ToUpperInvariant();
            if (string.IsNullOrWhiteSpace(id)) continue;

            var rules = JsonSerializer.Serialize(new
            {
                followUpQuestion = GetStr(el, "followUpQuestion"),
                detectionScenario = GetStr(el, "detectionScenario"),
                sampleOutput = GetStr(el, "sampleOutput"),
                revisionTier = el.TryGetProperty("revisionTier", out var rt) && rt.ValueKind == JsonValueKind.Number ? rt.GetInt32() : (int?)null,
                gradeAValue = el.TryGetProperty("gradeAValue", out var ga) && ga.ValueKind == JsonValueKind.Number ? ga.GetInt32() : (int?)null,
                gradeBValue = el.TryGetProperty("gradeBValue", out var gb) && gb.ValueKind == JsonValueKind.Number ? gb.GetInt32() : (int?)null,
                gradeCValue = el.TryGetProperty("gradeCValue", out var gc) && gc.ValueKind == JsonValueKind.Number ? gc.GetInt32() : (int?)null,
            });
            var meta = JsonSerializer.Serialize(new
            {
                userLabel = GetStr(el, "userLabel"),
                searchKeywords = GetStr(el, "searchKeywords"),
                synonyms = GetStr(el, "synonyms"),
                colloquialNames = GetStr(el, "colloquialNames"),
                userPhrases = GetStr(el, "userPhrases"),
                descriptivePhrases = GetStr(el, "descriptivePhrases"),
                searchPriority = el.TryGetProperty("searchPriority", out var sp) && sp.ValueKind == JsonValueKind.Number ? sp.GetInt32() : 100,
            });

            var title = GetStr(el, "officialTitle");
            if (string.IsNullOrWhiteSpace(title)) title = GetStr(el, "tendency");
            if (string.IsNullOrWhiteSpace(title)) title = GetStr(el, "userLabel");

            list.Add(new SkillCatalogEntity
            {
                Id = id,
                Role = GetStr(el, "role"),
                Domain = GetStr(el, "domain"),
                Specialty = GetStr(el, "specialty"),
                Tendency = GetStr(el, "tendency"),
                SkillTitle = title,
                RequiredDocs = GetStr(el, "requiredPortfolio"),
                Description = GetStr(el, "simpleDefinition"),
                VerificationRulesJson = rules,
                Active = true,
                SortOrder = el.TryGetProperty("rowIndex", out var ri) && ri.ValueKind == JsonValueKind.Number ? ri.GetInt32() : idx,
                Version = 1,
                LegacyId = id,
                MetadataJson = meta,
                UpdatedAtUtc = DateTimeOffset.UtcNow,
            });
        }
        return list;
    }

    public static async Task EnsureSeededAsync(SmartDossierDbContext db, CancellationToken ct = default)
    {
        var count = await db.Catalog.CountAsync(ct);
        if (count >= 301) return;

        var existingIds = (await db.Catalog.AsNoTracking().Select(c => c.Id).ToListAsync(ct))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var added = 0;
        foreach (var entry in GetOfficialEntries())
        {
            if (existingIds.Contains(entry.Id)) continue;
            db.Catalog.Add(new SkillCatalogEntity
            {
                Id = entry.Id,
                Role = entry.Role,
                Domain = entry.Domain,
                Specialty = entry.Specialty,
                Tendency = entry.Tendency,
                SkillTitle = entry.SkillTitle,
                RequiredDocs = entry.RequiredDocs,
                Description = entry.Description,
                VerificationRulesJson = entry.VerificationRulesJson,
                Active = true,
                SortOrder = entry.SortOrder,
                Version = 1,
                LegacyId = entry.LegacyId,
                MetadataJson = entry.MetadataJson,
                UpdatedAtUtc = DateTimeOffset.UtcNow,
            });
            added++;
        }

        if (added > 0)
            await db.SaveChangesAsync(ct);
    }

    public static async Task<int> ResetToOfficialAsync(SmartDossierDbContext db, CancellationToken ct = default)
    {
        var existing = await db.Catalog.ToDictionaryAsync(c => c.Id, StringComparer.OrdinalIgnoreCase, ct);
        var official = GetOfficialEntries();
        var now = DateTimeOffset.UtcNow;

        foreach (var entry in official)
        {
            if (existing.TryGetValue(entry.Id, out var row))
            {
                row.Role = entry.Role;
                row.Domain = entry.Domain;
                row.Specialty = entry.Specialty;
                row.Tendency = entry.Tendency;
                row.SkillTitle = entry.SkillTitle;
                row.RequiredDocs = entry.RequiredDocs;
                row.Description = entry.Description;
                row.VerificationRulesJson = entry.VerificationRulesJson;
                row.Active = true;
                row.SortOrder = entry.SortOrder;
                row.Version += 1;
                row.LegacyId = entry.LegacyId;
                row.MetadataJson = entry.MetadataJson;
                row.UpdatedAtUtc = now;
            }
            else
            {
                db.Catalog.Add(new SkillCatalogEntity
                {
                    Id = entry.Id,
                    Role = entry.Role,
                    Domain = entry.Domain,
                    Specialty = entry.Specialty,
                    Tendency = entry.Tendency,
                    SkillTitle = entry.SkillTitle,
                    RequiredDocs = entry.RequiredDocs,
                    Description = entry.Description,
                    VerificationRulesJson = entry.VerificationRulesJson,
                    Active = true,
                    SortOrder = entry.SortOrder,
                    Version = 1,
                    LegacyId = entry.LegacyId,
                    MetadataJson = entry.MetadataJson,
                    UpdatedAtUtc = now,
                });
            }
        }

        await db.SaveChangesAsync(ct);
        return official.Count;
    }

    private static string GetStr(JsonElement el, string prop) =>
        el.TryGetProperty(prop, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() ?? string.Empty : string.Empty;
}
