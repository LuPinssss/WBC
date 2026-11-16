namespace WBC.api.Models.DTOs;

public class RoleResponseDto
{
    public int RoleID { get; set; }
    public string RoleName { get; set; } = null!;
    public string? Description { get; set; }
}