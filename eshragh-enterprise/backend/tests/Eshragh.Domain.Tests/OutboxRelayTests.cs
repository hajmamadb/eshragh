using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Microsoft.AspNetCore.Http;
using Xunit;

namespace Eshragh.Domain.Tests;

public sealed class OutboxRelayTests
{
    [Theory]
    [InlineData("UserRegistered", new[] { "Gamification", "Communications", "AdminOps" })]
    [InlineData("ProfileCompleted", new[] { "Gamification", "Communications", "AdminOps" })]
    [InlineData("ActivityCardPublished", new[] { "SmartDossier", "Gamification", "AdminOps" })]
    [InlineData("ActivityCardDeleted", new[] { "SmartDossier", "Gamification", "AdminOps" })]
    [InlineData("VerificationFieldDecided", new[] { "Gamification", "Communications", "AdminOps" })]
    [InlineData("PerformanceEvaluated", new[] { "Communications", "AdminOps", "Gamification" })]
    [InlineData("CaseFinalDecided", new[] { "Communications", "AdminOps" })]
    [InlineData("AnnouncementPublished", new[] { "Communications", "AdminOps" })]
    [InlineData("SupportTicketCreated", new[] { "Communications", "AdminOps" })]
    [InlineData("SupportTicketReplied", new[] { "Communications", "AdminOps" })]
    [InlineData("DirectMessageSent", new[] { "Communications", "AdminOps" })]
    [InlineData("PointsAwarded", new[] { "Communications", "AdminOps" })]
    [InlineData("BadgeAwarded", new[] { "Communications", "AdminOps" })]
    [InlineData("BaleLoginApproved", new[] { "Communications", "AdminOps" })]
    [InlineData("BaleMagicLinkConsumed", new[] { "Communications", "AdminOps" })]
    [InlineData("UnknownFutureEvent", new[] { "AdminOps" })]
    public void ResolveTargets_ReturnsExpectedServices(string eventType, string[] expected)
    {
        var actual = OutboxRoutingTable.ResolveTargets(eventType);
        Assert.Equal(expected, actual);
    }

    [Fact]
    public void ValidateInternalEventKey_FailsClosedWhenEmptyOrPlaceholder()
    {
        var emptyOptions = new OutboxRelayOptions { InternalEventKey = "" };
        Assert.False(OutboxRelayExtensions.ValidateInternalEventKey(new DefaultHttpContext(), emptyOptions));

        var placeholderOptions = new OutboxRelayOptions { InternalEventKey = "CHANGE_ME_SECRET" };
        var ctx = new DefaultHttpContext();
        ctx.Request.Headers["X-Internal-Event-Key"] = "CHANGE_ME_SECRET";
        Assert.False(OutboxRelayExtensions.ValidateInternalEventKey(ctx, placeholderOptions));
    }

    [Fact]
    public void ValidateInternalEventKey_EnforcesExactMatchWhenConfigured()
    {
        var options = new OutboxRelayOptions { InternalEventKey = "super-secret-relay-key-123" };

        var missingCtx = new DefaultHttpContext();
        Assert.False(OutboxRelayExtensions.ValidateInternalEventKey(missingCtx, options));

        var wrongCtx = new DefaultHttpContext();
        wrongCtx.Request.Headers["X-Internal-Event-Key"] = "wrong-key";
        Assert.False(OutboxRelayExtensions.ValidateInternalEventKey(wrongCtx, options));

        var validCtx = new DefaultHttpContext();
        validCtx.Request.Headers["X-Internal-Event-Key"] = "super-secret-relay-key-123";
        Assert.True(OutboxRelayExtensions.ValidateInternalEventKey(validCtx, options));
    }
}
