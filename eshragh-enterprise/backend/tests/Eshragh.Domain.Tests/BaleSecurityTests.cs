using Eshragh.BuildingBlocks.Contracts.Identity;
using Xunit;

namespace Eshragh.Domain.Tests;

public sealed class BaleSecurityTests
{
    [Theory]
    [InlineData("1234", true)]
    [InlineData("0099", true)]
    [InlineData("123", false)]
    [InlineData("12345", false)]
    [InlineData("12a4", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void Four_Digit_Otp_Validation_Works(string? code, bool expected)
    {
        Assert.Equal(expected, BaleSecurityRules.IsValidOtp(code, expectedDigits: 4));
    }

    [Fact]
    public void Callback_Data_Roundtrips_Intent_Id()
    {
        var callback = BaleSecurityRules.BuildCallbackData("intent_abc123");
        Assert.Equal("open_esh_intent_abc123", callback);

        var ok = BaleSecurityRules.TryExtractIntentId(callback, out var extracted);
        Assert.True(ok);
        Assert.Equal("intent_abc123", extracted);

        Assert.False(BaleSecurityRules.TryExtractIntentId("other_prefix_123", out _));
    }

    [Fact]
    public void Can_Mint_Rejects_Mismatched_Sender_Chat_Id_And_Expired_Intent()
    {
        var now = DateTimeOffset.UtcNow;

        Assert.True(BaleSecurityRules.CanMintForSender("1001", "1001", "1001", now.AddMinutes(5), now));
        Assert.False(BaleSecurityRules.CanMintForSender("1001", "1001", "9999", now.AddMinutes(5), now));
        Assert.False(BaleSecurityRules.CanMintForSender("1001", "1002", "1001", now.AddMinutes(5), now));
        Assert.False(BaleSecurityRules.CanMintForSender("1001", "1001", "1001", now.AddSeconds(-1), now));
    }

    [Fact]
    public void Magic_Link_Enforces_Single_Use_And_Ttl()
    {
        var now = DateTimeOffset.UtcNow;

        Assert.True(BaleSecurityRules.IsMagicLinkValid(now.AddSeconds(60), alreadyConsumed: false, now));
        Assert.False(BaleSecurityRules.IsMagicLinkValid(now.AddSeconds(60), alreadyConsumed: true, now));
        Assert.False(BaleSecurityRules.IsMagicLinkValid(now.AddSeconds(-1), alreadyConsumed: false, now));
    }
}
