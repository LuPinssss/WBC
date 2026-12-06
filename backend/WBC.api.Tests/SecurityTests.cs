using Microsoft.Extensions.Configuration;
using WBC.api.Services.Security;
using Xunit;

namespace WBC.api.Tests;

public class PasswordPolicyTests
{
    [Theory]
    [InlineData("Strong@2026", true)]
    [InlineData("Aa1!aaaa", true)]
    [InlineData("short1!A", true)]
    [InlineData("Ab1!", false)]               // too short
    [InlineData("alllowercase1!", false)]     // no uppercase
    [InlineData("ALLUPPERCASE1!", false)]     // no lowercase
    [InlineData("NoDigits!!", false)]
    [InlineData("NoSpecial123", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void IsStrong_matches_the_rule(string? password, bool expected)
    {
        Assert.Equal(expected, PasswordPolicy.IsStrong(password, out var error));
        Assert.Equal(expected, error.Length == 0);
    }

    [Fact]
    public void IsStrong_rejects_more_than_128_characters()
    {
        var tooLong = "Aa1!" + new string('x', 125);
        Assert.False(PasswordPolicy.IsStrong(tooLong, out _));
    }
}

public class PasswordResetCodeTests
{
    [Fact]
    public void NewCode_has_expected_length_and_alphabet()
    {
        for (var i = 0; i < 200; i++)
        {
            var code = PasswordResetCodes.NewCode();
            Assert.Equal(PasswordResetCodes.CodeLength, code.Length);
            Assert.DoesNotContain(code, c => c is '0' or 'O' or '1' or 'I');
        }
    }

    [Fact]
    public void Codes_are_not_repeated()
    {
        var codes = Enumerable.Range(0, 1000).Select(_ => PasswordResetCodes.NewCode()).ToHashSet();
        Assert.Equal(1000, codes.Count);
    }

    [Fact]
    public void Hash_is_sha256_hex_and_not_the_code()
    {
        var code = PasswordResetCodes.NewCode();
        var hash = PasswordResetCodes.Hash(code);
        Assert.Equal(64, hash.Length);
        Assert.DoesNotContain(code, hash);
    }

    [Fact]
    public void Matches_accepts_lower_case_spaces_and_dashes()
    {
        var hash = PasswordResetCodes.Hash("ABCDE23456");
        Assert.True(PasswordResetCodes.Matches("abcde-23456", hash));
        Assert.True(PasswordResetCodes.Matches(" ABCDE 23456 ", hash));
        Assert.False(PasswordResetCodes.Matches("ABCDE23457", hash));
        Assert.False(PasswordResetCodes.Matches("", hash));
    }
}

public class CorsSettingsTests
{
    private static IConfiguration Config(params (string Key, string Value)[] values) =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(values.Select(v => new KeyValuePair<string, string?>(v.Key, v.Value)))
            .Build();

    [Fact]
    public void Reads_array_entries_and_trims_trailing_slash()
    {
        var origins = CorsSettings.ReadAllowedOrigins(Config(
            ("Cors:AllowedOrigins:0", "https://wbc.example.gov/"),
            ("Cors:AllowedOrigins:1", "http://localhost:5173")));
        Assert.Equal(new[] { "https://wbc.example.gov", "http://localhost:5173" }, origins);
    }

    [Fact]
    public void Reads_a_single_separated_string()
    {
        var origins = CorsSettings.ReadAllowedOrigins(Config(
            ("Cors:AllowedOrigins", "https://a.gov; https://b.gov,https://a.gov")));
        Assert.Equal(new[] { "https://a.gov", "https://b.gov" }, origins);
    }

    [Fact]
    public void Ignores_wildcard_and_empty_values()
    {
        var origins = CorsSettings.ReadAllowedOrigins(Config(
            ("Cors:AllowedOrigins:0", "*"),
            ("Cors:AllowedOrigins:1", "")));
        Assert.Empty(origins);
    }

    [Fact]
    public void Missing_section_means_no_origins()
    {
        Assert.Empty(CorsSettings.ReadAllowedOrigins(Config()));
    }
}
