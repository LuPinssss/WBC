namespace WBC.api.Models.DTOs;

public class AuditLogResponseDto
{
    public int AuditLogID { get; set; }
    public int? UserID { get; set; }
    public string? UserEmail { get; set; }
    public string Action { get; set; } = null!;
    public string EntityName { get; set; } = null!;
    public int? EntityID { get; set; }
    public string? Description { get; set; }
    public string? IPAddress { get; set; }
    public DateTime CreatedAt { get; set; }
}