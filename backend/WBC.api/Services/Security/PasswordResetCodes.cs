using System.Security.Cryptography;
using System.Text;

namespace WBC.api.Services.Security;

// Creates and checks password reset codes. Only the SHA-256 hash is ever stored.
public static class PasswordResetCodes
{
    // 10 characters from a 32-letter alphabet (no 0/O/1/I) = 50 bits; short enough to type
    // from an email, and the per-code attempt limit makes guessing impractical.
    private const string Alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    public const int CodeLength = 10;

    public static string NewCode()
    {
        var chars = new char[CodeLength];
        for (var i = 0; i < CodeLength; i++)
        {
            chars[i] = Alphabet[RandomNumberGenerator.GetInt32(Alphabet.Length)];
        }
        return new string(chars);
    }

    // Users may type the code with spaces, dashes or lower case.
    public static string Normalize(string? code) =>
        new string((code ?? string.Empty)
            .Where(char.IsLetterOrDigit)
            .Select(char.ToUpperInvariant)
            .ToArray());

    public static string Hash(string code) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(Normalize(code))));

    public static bool Matches(string code, string storedHash)
    {
        var a = Encoding.ASCII.GetBytes(Hash(code));
        var b = Encoding.ASCII.GetBytes(storedHash ?? string.Empty);
        return a.Length == b.Length && CryptographicOperations.FixedTimeEquals(a, b);
    }
}
