namespace WBC.api.Services.Security;

public static class CorsSettings
{
    public const string PolicyName = "WbcCorsPolicy";

    // Reads Cors:AllowedOrigins as an array, or as one comma/semicolon separated string
    // (Cors__AllowedOrigins="https://a.gov;https://b.gov" is easier to type in .env files).
    // Trailing slashes are removed because browsers send the origin without one.
    public static string[] ReadAllowedOrigins(IConfiguration configuration)
    {
        var section = configuration.GetSection("Cors:AllowedOrigins");
        var values = section.GetChildren().Select(c => c.Value).ToList();
        if (!string.IsNullOrWhiteSpace(section.Value))
        {
            values.Add(section.Value);
        }

        return values
            .Where(v => !string.IsNullOrWhiteSpace(v))
            .SelectMany(v => v!.Split(new[] { ',', ';' }, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            .Select(v => v.TrimEnd('/'))
            .Where(v => v != "*")
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();
    }
}
