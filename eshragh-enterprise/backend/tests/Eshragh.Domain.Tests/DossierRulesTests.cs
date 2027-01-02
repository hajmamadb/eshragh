using Eshragh.BuildingBlocks.Contracts.SmartDossier;
using Xunit;

namespace Eshragh.Domain.Tests;

public sealed class DossierRulesTests
{
    [Theory]
    [InlineData("approved")]
    [InlineData("approved_with_conditions")]
    [InlineData("rejected")]
    [InlineData("referred_for_specialist_review")]
    public void Ai_Actor_Cannot_Issue_Human_Only_Statuses(string status)
    {
        var result = DossierRules.ValidateCaseFinalApproval(
            actorType: "ai",
            requestedStatus: status,
            reviewerId: "ai-engine",
            reviewedFields: [new ReviewedFieldDecision("title", "verified_by_human")],
            mandatoryFieldKeys: ["title"]);

        Assert.False(result.IsValid);
        Assert.Equal("HUMAN_REVIEW_REQUIRED", result.ErrorCode);
    }

    [Fact]
    public void Empty_Reviewed_Fields_Is_Rejected()
    {
        var result = DossierRules.ValidateCaseFinalApproval(
            actorType: "human",
            requestedStatus: "approved",
            reviewerId: "expert-1",
            reviewedFields: [],
            mandatoryFieldKeys: ["title"]);

        Assert.False(result.IsValid);
        Assert.Equal("VALIDATION_ERROR", result.ErrorCode);
    }

    [Fact]
    public void Non_Official_Field_Key_Is_Rejected()
    {
        var result = DossierRules.ValidateCaseFinalApproval(
            actorType: "human",
            requestedStatus: "approved",
            reviewerId: "expert-1",
            reviewedFields: [new ReviewedFieldDecision("fake_field_xyz", "verified_by_human")],
            mandatoryFieldKeys: ["title"]);

        Assert.False(result.IsValid);
        Assert.Equal("VALIDATION_ERROR", result.ErrorCode);
    }

    [Theory]
    [InlineData("ai_inferred")]
    [InlineData("user_declared")]
    [InlineData("needs_document")]
    [InlineData("needs_revision")]
    [InlineData("pending_human_review")]
    public void Unresolved_Mandatory_Field_Blocks_Final_Approval(string fieldStatus)
    {
        var result = DossierRules.ValidateCaseFinalApproval(
            actorType: "human",
            requestedStatus: "approved",
            reviewerId: "expert-1",
            reviewedFields: [new ReviewedFieldDecision("skills", fieldStatus)],
            mandatoryFieldKeys: ["skills"]);

        Assert.False(result.IsValid);
        Assert.Equal("VALIDATION_ERROR", result.ErrorCode);
    }

    [Fact]
    public void Complete_Human_Review_Passes_Validation()
    {
        var result = DossierRules.ValidateCaseFinalApproval(
            actorType: "human",
            requestedStatus: "approved",
            reviewerId: "expert-1",
            reviewedFields:
            [
                new ReviewedFieldDecision("title", "verified_by_human"),
                new ReviewedFieldDecision("skills", "verified_by_human"),
                new ReviewedFieldDecision("environment_ownership", "closed_by_user"),
            ],
            mandatoryFieldKeys: ["title", "skills", "environment_ownership"]);

        Assert.True(result.IsValid);
        Assert.Null(result.ErrorCode);
    }

    [Fact]
    public void Missing_Reviewer_Session_Is_Rejected()
    {
        var result = DossierRules.ValidateCaseFinalApproval(
            actorType: "human",
            requestedStatus: "approved",
            reviewerId: null,
            reviewedFields: [new ReviewedFieldDecision("title", "verified_by_human")],
            mandatoryFieldKeys: ["title"]);

        Assert.False(result.IsValid);
        Assert.Equal("AUTH_REQUIRED", result.ErrorCode);
    }

    [Theory]
    [InlineData(90, 85, 90, 80, 87.0, "A")]
    [InlineData(82, 76, 88, 74, 81.0, "B")]
    [InlineData(60, 55, 65, 50, 58.5, "C")]
    [InlineData(40, 30, 45, 35, 38.5, "D")]
    public void Calculate_Weighted_Score_Matches_Official_Formula_And_Grades(
        decimal content,
        decimal medium,
        decimal quality,
        decimal impact,
        decimal expectedScore,
        string expectedGrade)
    {
        var result = DossierRules.CalculateWeightedScore(
            new WeightedIndicatorScores(content, medium, quality, impact),
            new WeightedIndicatorWeights(30m, 20m, 30m, 20m));

        Assert.Equal(expectedScore, result.FinalScore);
        Assert.Equal(expectedGrade, result.Grade);
    }

    [Fact]
    public void Calculate_Weighted_Score_Rejects_Non_100_Weight_Sum()
    {
        Assert.Throws<ArgumentException>(() =>
            DossierRules.CalculateWeightedScore(
                new WeightedIndicatorScores(80, 80, 80, 80),
                new WeightedIndicatorWeights(40, 20, 30, 20)));
    }
}
