using Eshragh.BuildingBlocks.Contracts.Evaluation;
using Xunit;

namespace Eshragh.Domain.Tests;

public sealed class AminHistoryTests
{
    [Fact]
    public void Self_Declared_Months_Without_Human_Verification_Return_Zero()
    {
        var result = AminHistoryCalculator.Calculate(
            startDateVerifiedByHuman: false,
            declaredMonths: 36,
            verifiedMonths: 36,
            policyVersion: 2);

        Assert.Equal(0, result.VerifiedMonths);
        Assert.True(result.CalculatedFromVerifiedOnly);
        Assert.Equal(2, result.PolicyVersion);
    }

    [Fact]
    public void Verified_History_Returns_Exact_Human_Verified_Months()
    {
        var result = AminHistoryCalculator.Calculate(
            startDateVerifiedByHuman: true,
            declaredMonths: 48,
            verifiedMonths: 24,
            policyVersion: 1);

        Assert.Equal(24, result.VerifiedMonths);
        Assert.True(result.CalculatedFromVerifiedOnly);
    }
}
