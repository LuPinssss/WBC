namespace WBC.api.Models.DTOs;

public class UpdateUserDto
{
    public int RoleID { get; set; }
    public string? RoleName { get; set; }
    public string FirstName { get; set; } = null!;
    public string LastName { get; set; } = null!;
    public string Email { get; set; } = null!;
    public bool? IsActive { get; set; }
}