
using System.ComponentModel.DataAnnotations;

namespace WBC.api.Models.DTOs.Auth;

public class RegisterVisitorDto
{
    [Required]
    [StringLength(100, MinimumLength = 2)]
    public string FirstName { get; set; } = string.Empty;

    [Required]
    [StringLength(100, MinimumLength = 2)]
    public string LastName { get; set; } = string.Empty;

    [Required]
    [EmailAddress]
    [StringLength(150)]
    public string Email { get; set; } = string.Empty;

    [Required]
    [MinLength(8)]
    [StringLength(128)]
    [RegularExpression(
        @"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^a-zA-Z0-9]).+$",
        ErrorMessage = "Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character."
    )]
    public string Password { get; set; } = string.Empty;

    [Required]
    [Phone]
    [StringLength(20, MinimumLength = 7)]
    public string ContactNumber { get; set; } = string.Empty;

    [StringLength(100)]
    public string? RelationshipToPrisoner { get; set; }

    [Required]
    [StringLength(50)]
    public string ValidIDType { get; set; } = string.Empty;
    
    [Required]
    [StringLength(100)]
    public string ValidIDNumber { get; set; } = string.Empty;
}
