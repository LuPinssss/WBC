namespace WBC.api.Models.DTOs;

public class UserResponseDto
{
    public int UserID { get; set; }
    public int RoleID { get; set; }
    public string RoleName { get; set; } = null!;
    public string FirstName { get; set; } = null!;
    public string LastName { get; set; } = null!;
    public string Email { get; set; } = null!;
    public bool? IsActive { get; set; }

    // Only set for Visitor accounts: Pending, Verified, or Rejected.
    public string? VerificationStatus { get; set; }
    public int FailedLoginAttempts { get; set; }
    public DateTime? LockoutEnd { get; set; }
    public DateTime CreatedAt { get; set; }
}