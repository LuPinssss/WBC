using WBC.api.Services.AI;
using Xunit;

namespace WBC.api.Tests;

// The hard housing rules that both the assignment endpoints and the AI recommendations rely on.
public class CellRuleTests
{
    [Theory]
    [InlineData("M", "male")]
    [InlineData(" Male ", "male")]
    [InlineData("f", "female")]
    [InlineData("FEMALE", "female")]
    public void NormalizeGender_treats_common_spellings_alike(string input, string expected)
    {
        Assert.Equal(expected, CellEligibilityAndFallbackService.NormalizeGender(input));
    }

    [Fact]
    public void HasGenderConflict_detects_mixed_cells()
    {
        Assert.True(CellEligibilityAndFallbackService.HasGenderConflict("Male", new[] { "M", "Female" }));
        Assert.False(CellEligibilityAndFallbackService.HasGenderConflict("Male", new[] { "M", "male " }));
        Assert.False(CellEligibilityAndFallbackService.HasGenderConflict("Female", Array.Empty<string>()));
    }

    [Theory]
    [InlineData("Standard (Female)", "Female")]
    [InlineData("Standard (Male)", "Male")]
    [InlineData("F", "Female")]
    [InlineData("Standard", null)]
    [InlineData(null, null)]
    public void ParseCellGender_reads_the_cell_type(string? cellType, string? expected)
    {
        Assert.Equal(expected, CellEligibilityAndFallbackService.ParseCellGender(cellType));
    }

    [Theory]
    [InlineData("Maximum", "High")]
    [InlineData("high", "High")]
    [InlineData("Minimum", "Minimum")]
    [InlineData("Medium", "Medium")]
    [InlineData("", "Medium")]
    public void NormalizeSecurity_maps_levels(string input, string expected)
    {
        Assert.Equal(expected, CellEligibilityAndFallbackService.NormalizeSecurity(input));
    }
}
