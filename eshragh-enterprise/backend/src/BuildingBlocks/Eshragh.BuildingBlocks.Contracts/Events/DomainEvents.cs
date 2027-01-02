namespace Eshragh.BuildingBlocks.Contracts.Events;

public interface IIntegrationEvent
{
    string EventId { get; }
    string EventType { get; }
    int Version { get; }
    DateTimeOffset OccurredAtUtc { get; }
    string CorrelationId { get; }
    string IdempotencyKey { get; }
}

public sealed record UserRegisteredEvent(
    string EventId,
    string CorrelationId,
    string UserId,
    string Phone,
    string Province,
    DateTimeOffset OccurredAtUtc) : IIntegrationEvent
{
    public string EventType => "UserRegistered";
    public int Version => 1;
    public string IdempotencyKey => $"UserRegistered::{UserId}";
}

public sealed record ProfileCompletedEvent(
    string EventId,
    string CorrelationId,
    string UserId,
    string FullName,
    DateTimeOffset OccurredAtUtc) : IIntegrationEvent
{
    public string EventType => "ProfileCompleted";
    public int Version => 1;
    public string IdempotencyKey => $"ProfileCompleted::{UserId}";
}

public sealed record ActivityCardPublishedEvent(
    string EventId,
    string CorrelationId,
    string CardId,
    string UserId,
    string Title,
    string RoleHint,
    IReadOnlyList<string> Skills,
    DateTimeOffset OccurredAtUtc) : IIntegrationEvent
{
    public string EventType => "ActivityCardPublished";
    public int Version => 1;
    public string IdempotencyKey => $"ActivityCardPublished::{CardId}";
}

public sealed record ActivityCardArchivedEvent(
    string EventId,
    string CorrelationId,
    string CardId,
    string UserId,
    bool IsArchived,
    DateTimeOffset OccurredAtUtc) : IIntegrationEvent
{
    public string EventType => "ActivityCardArchived";
    public int Version => 1;
    public string IdempotencyKey => $"ActivityCardArchived::{CardId}::{OccurredAtUtc.ToUnixTimeSeconds()}";
}

public sealed record ActivityCardDeletedEvent(
    string EventId,
    string CorrelationId,
    string CardId,
    string? CaseId,
    string UserId,
    int RemainingActiveCardsCount,
    DateTimeOffset OccurredAtUtc) : IIntegrationEvent
{
    public string EventType => "ActivityCardDeleted";
    public int Version => 1;
    public string IdempotencyKey => $"ActivityCardDeleted::{CardId}";
}

public sealed record VerificationFieldDecidedEvent(
    string EventId,
    string CorrelationId,
    string CaseId,
    string ActivityCardId,
    string UserId,
    string FieldKey,
    string Decision,
    string ReviewerId,
    string ReviewerNote,
    int PolicyVersion,
    DateTimeOffset OccurredAtUtc) : IIntegrationEvent
{
    public string EventType => "VerificationFieldDecided";
    public int Version => 1;
    public string IdempotencyKey => $"VerificationItemApproved::{CaseId}::{FieldKey}";
}

public sealed record PerformanceEvaluatedEvent(
    string EventId,
    string CorrelationId,
    string CaseId,
    string EvaluationId,
    string UserId,
    decimal FinalScore,
    string Grade,
    DateTimeOffset OccurredAtUtc) : IIntegrationEvent
{
    public string EventType => "PerformanceEvaluated";
    public int Version => 1;
    public string IdempotencyKey => $"PerformanceEvaluated::{CaseId}::{EvaluationId}";
}

public sealed record AnnouncementPublishedEvent(
    string EventId,
    string CorrelationId,
    string AnnouncementId,
    string Title,
    bool SendViaBale,
    DateTimeOffset OccurredAtUtc) : IIntegrationEvent
{
    public string EventType => "AnnouncementPublished";
    public int Version => 1;
    public string IdempotencyKey => $"AnnouncementPublished::{AnnouncementId}";
}

public sealed record DirectMessageSentEvent(
    string EventId,
    string CorrelationId,
    string MessageId,
    string ThreadId,
    string SenderUserId,
    string RecipientUserId,
    DateTimeOffset OccurredAtUtc) : IIntegrationEvent
{
    public string EventType => "DirectMessageSent";
    public int Version => 1;
    public string IdempotencyKey => $"DirectMessageSent::{MessageId}";
}

public sealed record SupportTicketCreatedEvent(
    string EventId,
    string CorrelationId,
    string TicketId,
    string TrackingCode,
    string ReporterUserId,
    DateTimeOffset OccurredAtUtc) : IIntegrationEvent
{
    public string EventType => "SupportTicketCreated";
    public int Version => 1;
    public string IdempotencyKey => $"SupportTicketCreated::{TicketId}";
}

public sealed record CaseFinalDecidedEvent(
    string EventId,
    string CorrelationId,
    string CaseId,
    string ActivityCardId,
    string UserId,
    string Decision,
    string ReviewerId,
    string ReviewerNote,
    decimal? EvaluationScore,
    DateTimeOffset OccurredAtUtc) : IIntegrationEvent
{
    public string EventType => "CaseFinalDecided";
    public int Version => 1;
    public string IdempotencyKey => $"CaseFinalDecided::{CaseId}::{Decision}::{OccurredAtUtc.ToUnixTimeSeconds()}";
}

public sealed record RenewalReviewedEvent(
    string EventId,
    string CorrelationId,
    string RenewalId,
    string UserId,
    string ActivityCardId,
    string Decision,
    string ReviewerId,
    string ReviewerNote,
    DateTimeOffset OccurredAtUtc) : IIntegrationEvent
{
    public string EventType => "RenewalReviewed";
    public int Version => 1;
    public string IdempotencyKey => $"RenewalReviewed::{RenewalId}::{Decision}";
}

public sealed record NotificationDispatchedEvent(
    string EventId,
    string CorrelationId,
    string NotificationId,
    string UserId,
    string UserPhone,
    string Category,
    string Title,
    string Body,
    string? ActionUrl,
    string? RelatedEntityId,
    DateTimeOffset OccurredAtUtc) : IIntegrationEvent
{
    public string EventType => "NotificationDispatched";
    public int Version => 1;
    public string IdempotencyKey => $"NotificationDispatched::{NotificationId}";
}

public sealed record BaleLoginApprovedEvent(
    string EventId,
    string CorrelationId,
    string UserId,
    string UserPhone,
    string ApprovalHashPrefix,
    DateTimeOffset OccurredAtUtc) : IIntegrationEvent
{
    public string EventType => "BaleLoginApproved";
    public int Version => 1;
    public string IdempotencyKey => $"BaleLoginApproved::{ApprovalHashPrefix}";
}

public sealed record BaleMagicLinkConsumedEvent(
    string EventId,
    string CorrelationId,
    string UserId,
    string UserPhone,
    string LinkHashPrefix,
    string TargetPath,
    DateTimeOffset OccurredAtUtc) : IIntegrationEvent
{
    public string EventType => "BaleMagicLinkConsumed";
    public int Version => 1;
    public string IdempotencyKey => $"BaleMagicLinkConsumed::{LinkHashPrefix}";
}

public sealed record SupportTicketRepliedEvent(
    string EventId,
    string CorrelationId,
    string TicketId,
    string TrackingCode,
    string ReporterPhone,
    string AdminNote,
    DateTimeOffset OccurredAtUtc) : IIntegrationEvent
{
    public string EventType => "SupportTicketReplied";
    public int Version => 1;
    public string IdempotencyKey => $"SupportTicketReplied::{TicketId}::{OccurredAtUtc.ToUnixTimeSeconds()}";
}

public sealed record PointsAwardedEvent(
    string EventId,
    string CorrelationId,
    string LedgerId,
    string UserId,
    string UserPhone,
    int Amount,
    string Reason,
    DateTimeOffset OccurredAtUtc) : IIntegrationEvent
{
    public string EventType => "PointsAwarded";
    public int Version => 1;
    public string IdempotencyKey => $"PointsAwarded::{LedgerId}";
}

public sealed record BadgeAwardedEvent(
    string EventId,
    string CorrelationId,
    string AwardId,
    string UserId,
    string UserPhone,
    string BadgeTitle,
    DateTimeOffset OccurredAtUtc) : IIntegrationEvent
{
    public string EventType => "BadgeAwarded";
    public int Version => 1;
    public string IdempotencyKey => $"BadgeAwarded::{AwardId}";
}
