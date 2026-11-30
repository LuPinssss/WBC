namespace WBC.api.Models.DTOs;

public class CreateVisitorDto
{
    public int UserID { get; set; }
    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    public string ContactNumber { get; set; } = string.Empty;
    public string? RelationshipToPrisoner { get; set; }
    public string? ValidIDType { get; set; }
    public string? ValidIDNumber { get; set; }
}