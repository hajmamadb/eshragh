using Eshragh.BuildingBlocks.Infrastructure.Messaging;
using Microsoft.EntityFrameworkCore;

namespace Eshragh.Evaluation.Service.Data;

public sealed class EvaluationDbContext(DbContextOptions<EvaluationDbContext> options) : DbContext(options)
{
    public DbSet<SkillEvaluationEntity> Evaluations => Set<SkillEvaluationEntity>();
    public DbSet<AminHistoryEntity> AminHistory => Set<AminHistoryEntity>();
    public DbSet<OutboxMessageEntity> OutboxMessages => Set<OutboxMessageEntity>();
    public DbSet<InboxMessageEntity> InboxMessages => Set<InboxMessageEntity>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<SkillEvaluationEntity>(e =>
        {
            e.ToTable("skill_evaluations");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.CaseId).HasColumnName("case_id");
            e.Property(x => x.ActivityCardId).HasColumnName("activity_card_id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.ContentScore).HasColumnName("content_score");
            e.Property(x => x.MediumScore).HasColumnName("medium_score");
            e.Property(x => x.QualityScore).HasColumnName("quality_score");
            e.Property(x => x.ImpactScore).HasColumnName("impact_score");
            e.Property(x => x.WeightsJson).HasColumnName("weights_json").HasColumnType("jsonb");
            e.Property(x => x.FinalScore).HasColumnName("final_score");
            e.Property(x => x.Grade).HasColumnName("grade");
            e.Property(x => x.EvaluatorId).HasColumnName("evaluator_id");
            e.Property(x => x.EvaluatorNote).HasColumnName("evaluator_note");
            e.Property(x => x.EvaluatedAtUtc).HasColumnName("evaluated_at_utc");
        });

        modelBuilder.Entity<AminHistoryEntity>(e =>
        {
            e.ToTable("amin_verified_history");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasColumnName("id");
            e.Property(x => x.CaseId).HasColumnName("case_id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.StartDateVerifiedByHuman).HasColumnName("start_date_verified_by_human");
            e.Property(x => x.DeclaredMonths).HasColumnName("declared_months");
            e.Property(x => x.VerifiedMonths).HasColumnName("verified_months");
            e.Property(x => x.PolicyVersion).HasColumnName("policy_version");
            e.Property(x => x.CalculatedAtUtc).HasColumnName("calculated_at_utc");
        });

        modelBuilder.ConfigureOutboxInbox();
    }
}

public sealed class SkillEvaluationEntity
{
    public string Id { get; set; } = string.Empty;
    public string CaseId { get; set; } = string.Empty;
    public string ActivityCardId { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public decimal ContentScore { get; set; }
    public decimal MediumScore { get; set; }
    public decimal QualityScore { get; set; }
    public decimal ImpactScore { get; set; }
    public string WeightsJson { get; set; } = "{}";
    public decimal FinalScore { get; set; }
    public string Grade { get; set; } = "D";
    public string EvaluatorId { get; set; } = "specialist-session";
    public string EvaluatorNote { get; set; } = string.Empty;
    public DateTimeOffset EvaluatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class AminHistoryEntity
{
    public string Id { get; set; } = string.Empty;
    public string CaseId { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public bool StartDateVerifiedByHuman { get; set; }
    public int DeclaredMonths { get; set; }
    public int VerifiedMonths { get; set; }
    public int PolicyVersion { get; set; } = 1;
    public DateTimeOffset CalculatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
}
