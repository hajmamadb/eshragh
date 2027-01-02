namespace Eshragh.BuildingBlocks.Contracts.Common;

/// <summary>
/// RFC 7807-compatible unified error envelope across all Eshragh microservices.
/// </summary>
public sealed record ApiErrorResponse(
    bool Ok,
    string Code,
    string MessageFa,
    int Status,
    string? TraceId = null,
    IReadOnlyDictionary<string, object?>? Details = null)
{
    public static ApiErrorResponse Create(
        string code,
        string messageFa,
        int status,
        string? traceId = null,
        IReadOnlyDictionary<string, object?>? details = null)
        => new(false, code, messageFa, status, traceId, details);
}

public sealed record ApiOkResponse<T>(
    bool Ok,
    T Data,
    string? TraceId = null)
{
    public static ApiOkResponse<T> Success(T data, string? traceId = null)
        => new(true, data, traceId);
}
