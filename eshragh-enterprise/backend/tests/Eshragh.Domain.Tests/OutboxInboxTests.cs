using Eshragh.BuildingBlocks.Contracts.Events;
using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Xunit;

namespace Eshragh.Domain.Tests;

public sealed class OutboxInboxTests
{
    [Fact]
    public void Enqueue_Outbox_Deduplicates_By_Idempotency_Key_And_Serializes_Events()
    {
        var store = new InMemoryOutboxInboxStore();
        var now = DateTimeOffset.UtcNow;

        var published = new ActivityCardPublishedEvent(
            EventId: "evt-1",
            CorrelationId: "corr-1",
            CardId: "card-101",
            UserId: "usr-1",
            Title: "کانال مداحی آنلاین ایتا",
            RoleHint: "آفرینشگر",
            Skills: ["مداحی و اجرای مناسبتی"],
            OccurredAtUtc: now);

        Assert.True(store.EnqueueOutbox(published, out var first));
        Assert.Equal("ActivityCardPublished", first.EventType);
        Assert.Contains("card-101", first.PayloadJson);

        // Duplicate delivery with same IdempotencyKey must be ignored
        Assert.False(store.EnqueueOutbox(published with { EventId = "evt-2" }, out var duplicate));
        Assert.Equal("evt-1", duplicate.Id);
        Assert.Equal(1, store.OutboxCount);

        var decided = new VerificationFieldDecidedEvent(
            EventId: "evt-3",
            CorrelationId: "corr-2",
            CaseId: "case-101",
            ActivityCardId: "card-101",
            UserId: "usr-1",
            FieldKey: "skills",
            Decision: "verified_by_human",
            ReviewerId: "expert-1",
            ReviewerNote: "تأیید نهایی انسانی",
            PolicyVersion: 1,
            OccurredAtUtc: now);

        Assert.True(store.EnqueueOutbox(decided, out var decidedMsg));
        Assert.Equal("VerificationItemApproved::case-101::skills", decidedMsg.IdempotencyKey);
        Assert.Equal(2, store.OutboxCount);
        Assert.Equal(2, store.GetPendingOutbox().Count);
    }

    [Fact]
    public void Try_Mark_Inbox_Processed_Enforces_Effectively_Once_Per_Consumer()
    {
        var store = new InMemoryOutboxInboxStore();
        const string key = "VerificationItemApproved::case-101::skills";

        Assert.True(store.TryMarkInboxProcessed("Gamification.Service", key, "VerificationFieldDecided"));
        Assert.False(store.TryMarkInboxProcessed("Gamification.Service", key, "VerificationFieldDecided"));

        // Different consumer may independently process the same event once
        Assert.True(store.TryMarkInboxProcessed("Communications.Service", key, "VerificationFieldDecided"));
        Assert.False(store.TryMarkInboxProcessed("Communications.Service", key, "VerificationFieldDecided"));
        Assert.Equal(2, store.InboxCount);
    }
}
