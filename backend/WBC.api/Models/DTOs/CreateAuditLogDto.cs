namespace WBC.api.Models.DTOs;

public class CreateAuditLogDto
{
    public int? UserID { get; set; }
    public string Action { get; set; } = null!;
    public string EntityName { get; set; } = null!;
    public int? EntityID { get; set; }
    public string? Description { get; set; }
    public string? IPAddress { get; set; }
}