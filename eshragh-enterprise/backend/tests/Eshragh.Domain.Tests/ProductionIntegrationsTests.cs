using Eshragh.BuildingBlocks.Infrastructure.Integrations;
using Xunit;

namespace Eshragh.Domain.Tests;

public sealed class ProductionIntegrationsTests
{
    [Fact]
    public void PiiMasker_RedactsMobileNationalIdAndEmail()
    {
        var raw = "تماس با 09112713098، کد ملی 0012345678 و ایمیل user@example.com برای هماهنگی.";
        var masked = PiiMasker.MaskSensitiveData(raw, out var redacted);

        Assert.True(redacted);
        Assert.DoesNotContain("09112713098", masked);
        Assert.DoesNotContain("0012345678", masked);
        Assert.DoesNotContain("user@example.com", masked);
        Assert.Contains("[شماره-تماس-پوشانده-شد]", masked);
        Assert.Contains("[کد-ملی-پوشانده-شد]", masked);
        Assert.Contains("[ایمیل-پوشانده-شد]", masked);
    }

    [Fact]
    public void PiiMasker_DoesNotFlagCleanText()
    {
        var clean = "تولید و انتشار محتوای مداحی و شعر آیینی در کانال رسمی.";
        var masked = PiiMasker.MaskSensitiveData(clean, out var redacted);
        Assert.False(redacted);
        Assert.Equal(clean, masked);
    }

    [Fact]
    public void TsmsFormatWebOtpSms_AppendsDomainBindingLine()
    {
        var msg = TsmsSmsClient.FormatWebOtpSms("کد ورود شما:{otp}", "4821", "masalname.ir");
        Assert.Equal("کد ورود شما:4821\n\n@masalname.ir #4821", msg);
    }

    [Theory]
    [InlineData("123456789", true, "TSMS_OK")]
    [InlineData("15 99999", true, "TSMS_OK")]
    [InlineData("14", false, "TSMS_CODE_14")]
    [InlineData("-1", false, "TSMS_CODE_-1")]
    [InlineData("invalid", false, "TSMS_NON_NUMERIC_RESPONSE")]
    [InlineData("", false, "TSMS_NON_NUMERIC_RESPONSE")]
    public void TsmsParseResponse_HandlesAcceptedAndRejectedCodes(string raw, bool expectedOk, string expectedDiag)
    {
        var (ok, diag) = TsmsSmsClient.ParseTsmsResponse(raw);
        Assert.Equal(expectedOk, ok);
        Assert.Equal(expectedDiag, diag);
    }

    [Fact]
    public async Task AiPreReviewFallback_NeverAutoApprovesAndMasksPiiAndStaysInCatalog()
    {
        var client = new AiPreReviewClient(new StubHttpClientFactory(), new IntegrationOptions { EnableAi = false });
        var catalog = new[]
        {
            new CatalogCandidate("SK-001", "آفرینشگر", "متون ادبی", "شعر", "شعر کلاسیک", "۳ اثر متنی"),
            new CatalogCandidate("SK-096", "آفرینشگر", "هنر و اجرا", "مداح", "مداحی و اجرای مناسبتی", "نمونه صوتی"),
        };

        var result = await client.PreReviewAsync(
            "مداحی و شعر کلاسیک",
            "اجرای مداحی در هیئت؛ شماره تماس هماهنگی 09112713098",
            ["https://eitaa.com/example"],
            catalog);

        Assert.Equal("pending_human_review", result.ProposedStatus);
        Assert.False(result.CanAutoApprove);
        Assert.True(result.AiConfidence <= AiPreReviewClient.MaxUnverifiedConfidence);
        Assert.True(result.PiiMasked);
        Assert.DoesNotContain("09112713098", result.MaskedSummary);
        Assert.NotEmpty(result.MatchedSkills);
        Assert.All(result.MatchedSkills, s => Assert.Contains(catalog, c => c.Id == s.SkillId));
        Assert.Equal("fallback-catalog", result.Provider);
    }

    private sealed class StubHttpClientFactory : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new();
    }
}
