using System.Net;
using System.Text.Json;
using Eshragh.BuildingBlocks.Contracts.Evaluation;
using Eshragh.BuildingBlocks.Contracts.Events;
using Eshragh.BuildingBlocks.Contracts.SmartDossier;
using Eshragh.BuildingBlocks.Infrastructure.Security;
using Xunit;

namespace Eshragh.Domain.Tests;

public sealed class EnterpriseParityTests
{
    [Fact]
    public void DossierRules_IncludeAllOfficialStatuses_AndBlockExpiredOrConflictingOnFinalApproval()
    {
        Assert.Contains("conflicting", DossierRules.AllowedFieldStatuses);
        Assert.Contains("expired", DossierRules.AllowedFieldStatuses);
        Assert.Contains("closed_by_user", DossierRules.AllowedFieldStatuses);
        Assert.Contains("verified_by_human", DossierRules.AllowedFieldStatuses);
        Assert.Contains("rejected_by_human", DossierRules.AllowedFieldStatuses);
        Assert.Contains("needs_document", DossierRules.AllowedFieldStatuses);
        Assert.Contains("needs_revision", DossierRules.AllowedFieldStatuses);

        var expiredRes = DossierRules.ValidateCaseFinalApproval(
            "human",
            "approved",
            "rev-1",
            [new ReviewedFieldDecision("title", "expired")],
            ["title"],
            "بررسی شد",
            80m,
            requireNoteAndScore: true);
        Assert.False(expiredRes.IsValid);

        var conflictingRes = DossierRules.ValidateCaseFinalApproval(
            "human",
            "approved",
            "rev-1",
            [new ReviewedFieldDecision("title", "conflicting")],
            ["title"],
            "بررسی شد",
            80m,
            requireNoteAndScore: true);
        Assert.False(conflictingRes.IsValid);

        var aiAttempt = DossierRules.ValidateCaseFinalApproval(
            "ai",
            "approved",
            "ai-bot",
            [new ReviewedFieldDecision("title", "verified_by_human")],
            ["title"],
            "auto",
            99m,
            requireNoteAndScore: true);
        Assert.False(aiAttempt.IsValid);
        Assert.Equal("HUMAN_REVIEW_REQUIRED", aiAttempt.ErrorCode);
    }

    [Fact]
    public void DossierRules_All28OfficialFields_CanBeVerifiedAndApprovedByHumanOnly()
    {
        var allVerified = DossierRules.OfficialFieldKeys
            .Select(k => new ReviewedFieldDecision(k, "verified_by_human"))
            .ToList();

        Assert.Equal(28, allVerified.Count);
        var ok = DossierRules.ValidateCaseFinalApproval(
            "human",
            "approved",
            "reviewer-1",
            allVerified,
            DossierRules.OfficialFieldKeys,
            "همه ۲۸ فیلد بررسی و تأیید شدند.",
            86m,
            requireNoteAndScore: true);
        Assert.True(ok.IsValid);
    }

    [Fact]
    public void DomainEvents_ParityContracts_HaveDeterministicIdempotencyKeys()
    {
        var now = DateTimeOffset.UtcNow;
        var profile = new ProfileCompletedEvent("e1", "c1", "usr-1", "کاربر تست", now);
        Assert.Equal("ProfileCompleted::usr-1", profile.IdempotencyKey);

        var dm = new DirectMessageSentEvent("e2", "c2", "dm-1", "thr-1", "u1", "u2", now);
        Assert.Equal("DirectMessageSent::dm-1", dm.IdempotencyKey);

        var renewal = new RenewalReviewedEvent("e3", "c3", "ren-1", "u1", "card-1", "approved", "rev-1", "ok", now);
        Assert.Equal("RenewalReviewed::ren-1::approved", renewal.IdempotencyKey);

        var notif = new NotificationDispatchedEvent("e4", "c4", "n-1", "u1", "0912", "points", "عنوان", "متن", "/points", "s1", now);
        Assert.Equal("NotificationDispatched::n-1", notif.IdempotencyKey);
    }

    [Fact]
    public void AminHistory_StrictlyIgnoresUnverifiedSelfDeclaredMonths()
    {
        var unverified = AminHistoryCalculator.Calculate(
            startDateVerifiedByHuman: false,
            declaredMonths: 36,
            verifiedMonths: 18,
            policyVersion: 1);
        Assert.Equal(0, unverified.VerifiedMonths);
        Assert.True(unverified.CalculatedFromVerifiedOnly);

        var verified = AminHistoryCalculator.Calculate(
            startDateVerifiedByHuman: true,
            declaredMonths: 36,
            verifiedMonths: 18,
            policyVersion: 2);
        Assert.Equal(18, verified.VerifiedMonths);
        Assert.Equal(2, verified.PolicyVersion);
    }

    [Fact]
    public void OfficialCatalogJson_ContainsAtLeast301UniqueRecordsWithValidStructure()
    {
        var root = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", ".."));
        var seedPath = Path.Combine(root, "src", "Services", "Eshragh.SmartDossier.Service", "Seeds", "smart-skill-catalog-301.json");
        Assert.True(File.Exists(seedPath), $"Seed file missing at {seedPath}");

        using var doc = JsonDocument.Parse(File.ReadAllText(seedPath));
        Assert.Equal(JsonValueKind.Array, doc.RootElement.ValueKind);
        var items = doc.RootElement.EnumerateArray().ToList();
        Assert.True(items.Count >= 301, $"Expected >= 301 official skills, found {items.Count}");

        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var item in items)
        {
            var id = item.GetProperty("id").GetString();
            var role = item.GetProperty("role").GetString();
            Assert.False(string.IsNullOrWhiteSpace(id));
            Assert.False(string.IsNullOrWhiteSpace(role));
            Assert.True(seen.Add(id!), $"Duplicate skill ID found: {id}");
        }
    }

    [Fact]
    public void SecurityRoles_EnforceHierarchyAndNormalizeUnknownToUser()
    {
        Assert.Equal(EshraghRoles.User, EshraghRoles.Normalize("superhack"));
        Assert.Equal(EshraghRoles.Admin, EshraghRoles.Normalize("ADMIN"));
        Assert.Equal(EshraghRoles.Developer, EshraghRoles.Normalize("developer"));
        Assert.Equal(EshraghRoles.Reviewer, EshraghRoles.Normalize("reviewer"));
        Assert.Contains(EshraghRoles.Reviewer, EshraghRoles.ReviewerOrAbove);
        Assert.DoesNotContain(EshraghRoles.User, EshraghRoles.ReviewerOrAbove);
        Assert.DoesNotContain(EshraghRoles.Reviewer, EshraghRoles.AdminOrDeveloper);
        Assert.Contains(EshraghRoles.Admin, EshraghRoles.AdminOrDeveloper);
        Assert.Contains(EshraghRoles.Developer, EshraghRoles.AdminOrDeveloper);
    }

    [Fact]
    public void Migrations_CoverAllParityDomainsAnd301CatalogSql()
    {
        var migDir = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "..", "..", "database", "migrations"));
        Assert.True(Directory.Exists(migDir), $"Migrations dir missing: {migDir}");

        var expected = new[]
        {
            "10a_identity_parity.sql",
            "10b_activities_parity.sql",
            "10c_dossiers_parity.sql",
            "10d_evaluations_parity.sql",
            "10e_gamification_parity.sql",
            "10f_communications_parity.sql",
            "10g_admin_ops_parity.sql",
            "11_seed_301_catalog.sql",
        };
        foreach (var file in expected)
        {
            Assert.True(File.Exists(Path.Combine(migDir, file)), $"Missing migration file: {file}");
        }

        var seedSql = File.ReadAllText(Path.Combine(migDir, "11_seed_301_catalog.sql"));
        Assert.Contains("ON CONFLICT (id) DO NOTHING", seedSql);
        Assert.Contains("SK-001", seedSql);
        Assert.Contains("SK-301", seedSql);
    }
}
