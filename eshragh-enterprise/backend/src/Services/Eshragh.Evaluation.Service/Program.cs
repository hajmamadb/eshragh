using System.Text.Json;
using Eshragh.BuildingBlocks.Contracts.Common;
using Eshragh.BuildingBlocks.Contracts.Evaluation;
using Eshragh.BuildingBlocks.Contracts.Events;
using Eshragh.BuildingBlocks.Contracts.SmartDossier;
using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Eshragh.BuildingBlocks.Infrastructure.Observability;
using Eshragh.BuildingBlocks.Infrastructure.Persistence;
using Eshragh.BuildingBlocks.Infrastructure.Security;
using Eshragh.Evaluation.Service.Data;
using Eshragh.Evaluation.Service.Endpoints;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://localhost:5104");

var storageOptions = builder.Configuration.GetSection(StorageOptions.SectionName).Get<StorageOptions>() ?? new StorageOptions();
var outboxOptions = builder.Services.AddEshraghOutboxRelay<EvaluationDbContext>(builder.Configuration, storageOptions.IsPostgresEnabled);
ProductionStartupGuard.EnforceOrThrow(builder.Environment, storageOptions, outboxOptions, requireDatabase: true);

if (storageOptions.IsPostgresEnabled)
{
    builder.Services.AddDbContext<EvaluationDbContext>(o => o.UseNpgsql(storageOptions.PostgresConnectionString));
}
builder.Services.AddEshraghAuth(builder.Configuration, builder.Environment, useHttpSessionValidator: true);
builder.AddEshraghObservability("Eshragh.Evaluation.Service");

var app = builder.Build();
app.UseEshraghCorrelationId();
app.UseEshraghAuth();
app.MapOutboxDiagnostics<EvaluationDbContext>();

app.MapGet("/health/live", () => Results.Ok(new { status = "healthy", service = "Eshragh.Evaluation.Service" }));
app.MapEshraghReadyHealth<EvaluationDbContext>(storageOptions, outboxOptions);

var api = app.MapGroup("/api/v1/evaluations");

api.MapPost("/score", async (ScoreCalculationRequest req, HttpContext ctx) =>
{
    var totalWeight = req.ContentWeight + req.MediumWeight + req.QualityWeight + req.ImpactWeight;
    if (totalWeight != 100m)
        return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", "مجموع وزن شاخص‌های چهارگانه باید دقیقاً برابر ۱۰۰٪ باشد.", 400, ctx.TraceIdentifier));

    try
    {
        var weights = new WeightedIndicatorWeights(req.ContentWeight, req.MediumWeight, req.QualityWeight, req.ImpactWeight);
        var result = DossierRules.CalculateWeightedScore(new WeightedIndicatorScores(req.ContentScore, req.MediumScore, req.QualityScore, req.ImpactScore), weights);

        var db = ctx.RequestServices.GetService<EvaluationDbContext>();
        if (db is not null && !string.IsNullOrWhiteSpace(req.CaseId))
        {
            var evalId = $"eval-{Guid.NewGuid():N}"[..13];
            var now = DateTimeOffset.UtcNow;
            // Evaluator identity comes STRICTLY from authenticated session (never X-Verified-Reviewer-Id header).
            var evaluatorId = ctx.User.GetUserId();
            db.Evaluations.Add(new SkillEvaluationEntity
            {
                Id = evalId,
                CaseId = req.CaseId,
                ActivityCardId = req.ActivityCardId ?? "",
                UserId = req.UserId ?? "",
                ContentScore = req.ContentScore,
                MediumScore = req.MediumScore,
                QualityScore = req.QualityScore,
                ImpactScore = req.ImpactScore,
                WeightsJson = JsonSerializer.Serialize(weights),
                FinalScore = result.FinalScore,
                Grade = result.Grade,
                EvaluatorId = evaluatorId,
                EvaluatorNote = req.EvaluatorNote ?? "",
                EvaluatedAtUtc = now,
            });
            var evt = new PerformanceEvaluatedEvent($"evt-{Guid.NewGuid():N}"[..16], ctx.TraceIdentifier, req.CaseId, evalId, req.UserId ?? "", result.FinalScore, result.Grade, now);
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
            await db.SaveChangesAsync();
        }

        return Results.Ok(ApiOkResponse<WeightedScoreResult>.Success(result, ctx.TraceIdentifier));
    }
    catch (ArgumentException ex)
    {
        return Results.BadRequest(ApiErrorResponse.Create("VALIDATION_ERROR", ex.Message, 400, ctx.TraceIdentifier));
    }
}).RequireAuthorization(EshraghPolicies.ReviewerOrAbove);

api.MapPost("/amin-history", async (AminHistoryRequest req, HttpContext ctx) =>
{
    var policyVersion = req.PolicyVersion <= 0 ? 1 : req.PolicyVersion;
    var result = AminHistoryCalculator.Calculate(req.StartDateVerifiedByHuman, req.DeclaredMonths, req.VerifiedMonths, policyVersion);

    var db = ctx.RequestServices.GetService<EvaluationDbContext>();
    if (db is not null && !string.IsNullOrWhiteSpace(req.CaseId))
    {
        db.AminHistory.Add(new AminHistoryEntity
        {
            Id = $"amin-{Guid.NewGuid():N}"[..13],
            CaseId = req.CaseId,
            UserId = req.UserId ?? "",
            StartDateVerifiedByHuman = req.StartDateVerifiedByHuman,
            DeclaredMonths = req.DeclaredMonths,
            VerifiedMonths = result.VerifiedMonths,
            PolicyVersion = policyVersion,
            CalculatedAtUtc = DateTimeOffset.UtcNow,
        });
        await db.SaveChangesAsync();
    }

    return Results.Ok(ApiOkResponse<AminHistoryResult>.Success(result, ctx.TraceIdentifier));
}).RequireAuthorization(EshraghPolicies.ReviewerOrAbove);

app.MapEvaluationParityEndpoints();
app.Run();

public partial class Program;

record ScoreCalculationRequest(
    decimal ContentScore,
    decimal MediumScore,
    decimal QualityScore,
    decimal ImpactScore,
    decimal ContentWeight = 30m,
    decimal MediumWeight = 20m,
    decimal QualityWeight = 30m,
    decimal ImpactWeight = 20m,
    string? CaseId = null,
    string? ActivityCardId = null,
    string? UserId = null,
    string? EvaluatorNote = null);

record AminHistoryRequest(
    bool StartDateVerifiedByHuman,
    int DeclaredMonths,
    int VerifiedMonths,
    int PolicyVersion = 1,
    string? CaseId = null,
    string? UserId = null);
