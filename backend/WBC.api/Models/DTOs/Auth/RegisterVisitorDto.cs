namespace WBC.api.Models.DTOs.Auth;

public class RegisterVisitorDto
{
    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;

    public string ContactNumber { get; set; } = string.Empty;
    public string? RelationshipToPrisoner { get; set; }
    public string? ValidIDType { get; set; }
    public string? ValidIDNumber { get; set; }
}