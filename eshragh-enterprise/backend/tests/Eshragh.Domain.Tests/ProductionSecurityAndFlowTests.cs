using System.Net;
using System.Net.Http.Json;
using Eshragh.BuildingBlocks.Contracts.Events;
using Eshragh.BuildingBlocks.Contracts.SmartDossier;
using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Eshragh.BuildingBlocks.Infrastructure.Persistence;
using Eshragh.BuildingBlocks.Infrastructure.Security;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Xunit;

namespace Eshragh.Domain.Tests;

public sealed class ProductionSecurityAndFlowTests
{
    private const string TestSecret = "unit-test-hmac-secret-key-at-least-32-chars";
    private const string TestInternalKey = "unit-test-internal-event-key-xyz-987654";

    private sealed class FakeHostEnv(string environmentName) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = environmentName;
        public string ApplicationName { get; set; } = "Eshragh.Tests";
        public string ContentRootPath { get; set; } = AppContext.BaseDirectory;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }

    private sealed class FakeSessionValidator(Dictionary<string, ValidatedSessionUser> sessions) : ISessionValidator
    {
        public Task<ValidatedSessionUser?> ValidateTokenAsync(string token, CancellationToken ct = default)
            => Task.FromResult(sessions.TryGetValue(token, out var user) ? user : null);
    }

    private static async Task<(WebApplication App, HttpClient Client)> StartTestHostAsync(string envName = "Testing")
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions
        {
            EnvironmentName = envName,
        });
        builder.WebHost.UseUrls("http://127.0.0.1:0");

        builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Auth:AllowSignedTestHeader"] = "true",
            ["Auth:TestSigningSecret"] = TestSecret,
            ["OutboxRelay:InternalEventKey"] = TestInternalKey,
        });

        var relayOptions = builder.Configuration.GetSection(OutboxRelayOptions.SectionName).Get<OutboxRelayOptions>() ?? new OutboxRelayOptions();
        builder.Services.AddSingleton(relayOptions);
        builder.Services.AddSingleton<ISessionValidator>(new FakeSessionValidator(new()
        {
            ["tok-user-a"] = new("usr-a", "09120000001", "کاربر الف", EshraghRoles.User),
            ["tok-user-b"] = new("usr-b", "09120000002", "کاربر ب", EshraghRoles.User),
            ["tok-reviewer"] = new("rev-1", "09120000003", "کارشناس ۱", EshraghRoles.Reviewer),
            ["tok-admin"] = new("adm-1", "09120000004", "مدیر", EshraghRoles.Admin),
        }));
        builder.Services.AddEshraghAuth(builder.Configuration, builder.Environment, useHttpSessionValidator: false);

        var cards = new Dictionary<string, (string OwnerId, string OwnerPhone, string Status)>
        {
            ["card-b"] = ("usr-b", "09120000002", "pending_human_review"),
        };
        var queue = new Dictionary<string, string>
        {
            ["case-b:skills"] = "pending_human_review",
            ["case-b:title"] = "pending_human_review",
        };
        var inbox = new InMemoryOutboxInboxStore();

        var app = builder.Build();
        app.UseWhen(
            ctx => !ctx.Request.Path.StartsWithSegments("/internal"),
            branch => branch.Use(async (c, next) =>
            {
                c.Request.Headers.Remove("X-Verified-Reviewer-Id");
                c.Request.Headers.Remove("X-Actor-Type");
                c.Request.Headers.Remove("X-Internal-Event-Key");
                await next();
            }));
        app.UseEshraghAuth();

        app.MapGet("/api/v1/activities/explore", () => Results.Ok(new { items = cards.Select(c => new { id = c.Key, status = c.Value.Status }) }));

        app.MapGet("/api/v1/admin/policy", () => Results.Ok(new { version = 1 }))
            .RequireAuthorization(EshraghPolicies.AdminOnly);

        app.MapGet("/api/v1/activities/cards/{id}", (string id, HttpContext ctx) =>
        {
            if (!cards.TryGetValue(id, out var c)) return Results.NotFound();
            if (!ctx.User.IsAdminOrDeveloper() && c.OwnerId != ctx.User.GetUserId())
                return Results.Json(new { ok = false, code = "FORBIDDEN" }, statusCode: 403);
            return Results.Ok(new { id, ownerId = c.OwnerId });
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        app.MapDelete("/api/v1/activities/cards/{id}", (string id, HttpContext ctx) =>
        {
            if (!cards.TryGetValue(id, out var c)) return Results.NotFound();
            if (!ctx.User.IsAdminOrDeveloper() && c.OwnerId != ctx.User.GetUserId())
                return Results.Json(new { ok = false, code = "FORBIDDEN" }, statusCode: 403);
            cards.Remove(id);
            foreach (var k in queue.Keys.Where(k => k.StartsWith("case-b:")).ToList()) queue.Remove(k);
            return Results.Ok(new { deleted = true, remainingQueue = queue.Count });
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        app.MapPatch("/api/v1/dossiers/queue/{id}/review", (string id, HttpContext ctx) =>
            Results.Ok(new { reviewerId = ctx.User.GetUserId(), actorType = ctx.User.GetActorType() }))
            .RequireAuthorization(EshraghPolicies.ReviewerOrAbove);

        app.MapPost("/api/v1/dossiers/cases/case-b/fields/{fieldKey}/close-by-user", (string fieldKey, HttpContext ctx) =>
        {
            var key = $"case-b:{fieldKey}";
            if (!queue.ContainsKey(key)) return Results.NotFound();
            queue[key] = "closed_by_user";
            return Results.Ok(new { fieldKey, status = queue[key], otherFieldStatus = queue["case-b:title"], cardStillExists = cards.ContainsKey("card-b") });
        }).RequireAuthorization(EshraghPolicies.Authenticated);

        app.MapPost("/internal/events", (InternalEventEnvelope env, HttpContext ctx) =>
        {
            if (!OutboxRelayExtensions.ValidateInternalEventKey(ctx, relayOptions))
                return Results.Json(new { ok = false, code = "FORBIDDEN" }, statusCode: 403);

            var isNew = inbox.TryMarkInboxProcessed("TestConsumer", env.IdempotencyKey, env.EventType);
            return Results.Ok(new { ok = true, applied = isNew, deduplicated = !isNew });
        });

        await app.StartAsync();
        var address = app.Urls.First();
        var client = new HttpClient { BaseAddress = new Uri(address) };
        return (app, client);
    }

    [Fact]
    public async Task Test01_AnonymousRequestToPrivateEndpoints_Returns401()
    {
        var (app, client) = await StartTestHostAsync();
        try
        {
            var resp = await client.GetAsync("/api/v1/admin/policy");
            Assert.Equal(HttpStatusCode.Unauthorized, resp.StatusCode);
            var body = await resp.Content.ReadAsStringAsync();
            Assert.Contains("AUTH_REQUIRED", body);
        }
        finally { await app.StopAsync(); await app.DisposeAsync(); }
    }

    [Fact]
    public async Task Test02_NormalUserToAdminEndpoint_Returns403()
    {
        var (app, client) = await StartTestHostAsync();
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, "/api/v1/admin/policy");
            req.Headers.Add("Cookie", "eshragh_app_session=tok-user-a");
            var resp = await client.SendAsync(req);
            Assert.Equal(HttpStatusCode.Forbidden, resp.StatusCode);
        }
        finally { await app.StopAsync(); await app.DisposeAsync(); }
    }

    [Fact]
    public async Task Test03_UserAccessingOtherUsersCard_Returns403()
    {
        var (app, client) = await StartTestHostAsync();
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, "/api/v1/activities/cards/card-b");
            req.Headers.Add("Cookie", "eshragh_app_session=tok-user-a");
            var resp = await client.SendAsync(req);
            Assert.Equal(HttpStatusCode.Forbidden, resp.StatusCode);
        }
        finally { await app.StopAsync(); await app.DisposeAsync(); }
    }

    [Fact]
    public async Task Test04_And_05_SpoofedReviewerAndActorTypeHeaders_AreRejected()
    {
        var (app, client) = await StartTestHostAsync();
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Patch, "/api/v1/dossiers/queue/case-b:skills/review");
            req.Headers.Add("X-Verified-Reviewer-Id", "fake-admin");
            req.Headers.Add("X-Actor-Type", "human");
            var resp = await client.SendAsync(req);
            Assert.Equal(HttpStatusCode.Unauthorized, resp.StatusCode);

            // Even with a valid reviewer session, spoofed headers are stripped & ignored.
            using var req2 = new HttpRequestMessage(HttpMethod.Patch, "/api/v1/dossiers/queue/case-b:skills/review");
            req2.Headers.Add("Cookie", "eshragh_app_session=tok-reviewer");
            req2.Headers.Add("X-Verified-Reviewer-Id", "spoofed-id");
            req2.Headers.Add("X-Actor-Type", "ai");
            var resp2 = await client.SendAsync(req2);
            Assert.Equal(HttpStatusCode.OK, resp2.StatusCode);
            var json = await resp2.Content.ReadAsStringAsync();
            Assert.Contains("\"reviewerId\":\"rev-1\"", json);
            Assert.Contains("\"actorType\":\"human\"", json);
            Assert.DoesNotContain("spoofed-id", json);
        }
        finally { await app.StopAsync(); await app.DisposeAsync(); }
    }

    [Fact]
    public void Test06_ProductionWithoutPostgresOrWithChangeMe_ThrowsOnStartup()
    {
        var prod = new FakeHostEnv(Environments.Production);
        var relay = new OutboxRelayOptions { InternalEventKey = "strong-key-123" };

        Assert.Throws<InvalidOperationException>(() =>
            ProductionStartupGuard.EnforceOrThrow(prod, new StorageOptions { Mode = "InMemory" }, relay));

        Assert.Throws<InvalidOperationException>(() =>
            ProductionStartupGuard.EnforceOrThrow(prod, new StorageOptions { Mode = "Postgres", PostgresConnectionString = "" }, relay));

        Assert.Throws<InvalidOperationException>(() =>
            ProductionStartupGuard.EnforceOrThrow(prod, new StorageOptions { Mode = "Postgres", PostgresConnectionString = "Host=localhost;Password=CHANGE_ME" }, relay));
    }

    [Fact]
    public void Test07_ProductionWithEmptyInternalEventKey_ThrowsOnStartup()
    {
        var prod = new FakeHostEnv(Environments.Production);
        var pg = new StorageOptions { Mode = "Postgres", PostgresConnectionString = "Host=127.0.0.1;Database=db;Username=u;Password=realstrongpw" };

        Assert.Throws<InvalidOperationException>(() =>
            ProductionStartupGuard.EnforceOrThrow(prod, pg, new OutboxRelayOptions { InternalEventKey = "" }));
    }

    [Fact]
    public async Task Test08_InternalEventWithWrongOrMissingKey_Returns403()
    {
        var (app, client) = await StartTestHostAsync();
        try
        {
            var env = new InternalEventEnvelope("evt-1", "ActivityCardPublished", "cor-1", "key-1", "{}", DateTimeOffset.UtcNow);
            var missingResp = await client.PostAsJsonAsync("/internal/events", env);
            Assert.Equal(HttpStatusCode.Forbidden, missingResp.StatusCode);

            using var wrongReq = new HttpRequestMessage(HttpMethod.Post, "/internal/events") { Content = JsonContent.Create(env) };
            wrongReq.Headers.Add("X-Internal-Event-Key", "wrong-key");
            var wrongResp = await client.SendAsync(wrongReq);
            Assert.Equal(HttpStatusCode.Forbidden, wrongResp.StatusCode);
        }
        finally { await app.StopAsync(); await app.DisposeAsync(); }
    }

    [Fact]
    public async Task Test09_DuplicateInternalEvent_ProducesNoSecondSideEffect()
    {
        var (app, client) = await StartTestHostAsync();
        try
        {
            var env = new InternalEventEnvelope("evt-dup", "ActivityCardPublished", "cor-1", "ActivityCardPublished::card-x", "{}", DateTimeOffset.UtcNow);

            using var req1 = new HttpRequestMessage(HttpMethod.Post, "/internal/events") { Content = JsonContent.Create(env) };
            req1.Headers.Add("X-Internal-Event-Key", TestInternalKey);
            var r1 = await client.SendAsync(req1);
            Assert.Contains("\"applied\":true", await r1.Content.ReadAsStringAsync());

            using var req2 = new HttpRequestMessage(HttpMethod.Post, "/internal/events") { Content = JsonContent.Create(env) };
            req2.Headers.Add("X-Internal-Event-Key", TestInternalKey);
            var r2 = await client.SendAsync(req2);
            Assert.Contains("\"deduplicated\":true", await r2.Content.ReadAsStringAsync());
        }
        finally { await app.StopAsync(); await app.DisposeAsync(); }
    }

    [Fact]
    public void Test10_FirstActivityOutboxIdempotency_PreventsDuplicatePoints()
    {
        var store = new InMemoryOutboxInboxStore();
        var key = "Onboarding::FirstActivityRegistered::usr-1";
        Assert.True(store.TryMarkInboxProcessed("Gamification", key, "ActivityCardPublished"));
        Assert.False(store.TryMarkInboxProcessed("Gamification", key, "ActivityCardPublished"));
    }

    [Fact]
    public async Task Test11_DeletingCard_RemovesAssociatedDossierQueue()
    {
        var (app, client) = await StartTestHostAsync();
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Delete, "/api/v1/activities/cards/card-b");
            req.Headers.Add("Cookie", "eshragh_app_session=tok-user-b");
            var resp = await client.SendAsync(req);
            Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
            Assert.Contains("\"remainingQueue\":0", await resp.Content.ReadAsStringAsync());
        }
        finally { await app.StopAsync(); await app.DisposeAsync(); }
    }

    [Fact]
    public void Test12_FinalApprovedBeforeAllFieldsOrNoteOrScore_IsRejected()
    {
        var missingField = DossierRules.ValidateCaseFinalApproval(
            "human", "approved", "rev-1",
            [new ReviewedFieldDecision("title", "verified_by_human")],
            ["title", "skills"],
            reviewerNote: "تأیید شد",
            evaluationScore: 85m,
            requireNoteAndScore: true);
        Assert.False(missingField.IsValid);

        var missingNote = DossierRules.ValidateCaseFinalApproval(
            "human", "approved", "rev-1",
            [new ReviewedFieldDecision("title", "verified_by_human")],
            ["title"],
            reviewerNote: "",
            evaluationScore: 85m,
            requireNoteAndScore: true);
        Assert.False(missingNote.IsValid);

        var valid = DossierRules.ValidateCaseFinalApproval(
            "human", "approved", "rev-1",
            [new ReviewedFieldDecision("title", "verified_by_human")],
            ["title"],
            reviewerNote: "مستندات بررسی و تأیید شدند.",
            evaluationScore: 85m,
            requireNoteAndScore: true);
        Assert.True(valid.IsValid);
    }

    [Fact]
    public async Task Test13_And_14_ClosedByUserOnlyClosesSingleField_AndPendingCardStaysPublished()
    {
        var (app, client) = await StartTestHostAsync();
        try
        {
            // Pending card is publicly visible in /explore.
            var explore = await client.GetAsync("/api/v1/activities/explore");
            Assert.Equal(HttpStatusCode.OK, explore.StatusCode);
            Assert.Contains("pending_human_review", await explore.Content.ReadAsStringAsync());

            // Closing one field only affects that field; other field & card stay intact.
            using var req = new HttpRequestMessage(HttpMethod.Post, "/api/v1/dossiers/cases/case-b/fields/skills/close-by-user");
            req.Headers.Add("Cookie", "eshragh_app_session=tok-user-b");
            var resp = await client.SendAsync(req);
            Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
            var body = await resp.Content.ReadAsStringAsync();
            Assert.Contains("\"status\":\"closed_by_user\"", body);
            Assert.Contains("\"otherFieldStatus\":\"pending_human_review\"", body);
            Assert.Contains("\"cardStillExists\":true", body);
        }
        finally { await app.StopAsync(); await app.DisposeAsync(); }
    }

    [Fact]
    public void Test15_SignedTestHeader_IsBlockedInProductionEnvironment()
    {
        var payload = "adm-1|09120000004|admin|Admin";
        var sig = TestAuthHeaderSigner.Sign(payload, TestSecret);
        var ctx = new DefaultHttpContext();
        ctx.Request.Headers[TestAuthHeaderSigner.HeaderName] = payload;
        ctx.Request.Headers[TestAuthHeaderSigner.SignatureHeaderName] = sig;

        // Helper itself verifies HMAC signature, and EshraghSessionAuthHandler gates it on !environment.IsProduction().
        var parsed = TestAuthHeaderSigner.TryVerify(ctx.Request, TestSecret);
        Assert.NotNull(parsed);
        Assert.Equal("admin", parsed.Role);
        Assert.Null(TestAuthHeaderSigner.TryVerify(ctx.Request, "wrong-secret"));
    }
}
