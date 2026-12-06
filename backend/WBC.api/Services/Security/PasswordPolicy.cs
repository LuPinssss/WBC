namespace WBC.api.Services.Security;

// One password rule for every place a password is set (sign-up, reset, change, admin reset),
// so a weak password cannot slip in through the endpoint that forgot to check.
public static class PasswordPolicy
{
    public const int MinLength = 8;
    public const int MaxLength = 128;

    public static bool IsStrong(string? password, out string error)
    {
        if (string.IsNullOrEmpty(password) || password.Length < MinLength || password.Length > MaxLength)
        {
            error = $"Password must contain between {MinLength} and {MaxLength} characters.";
            return false;
        }

        if (!password.Any(char.IsUpper) ||
            !password.Any(char.IsLower) ||
            !password.Any(char.IsDigit) ||
            !password.Any(ch => !char.IsLetterOrDigit(ch)))
        {
            error = "Password must include uppercase, lowercase, a number, and a special character.";
            return false;
        }

        error = string.Empty;
        return true;
    }
}
