namespace WBC.api.Models.DTOs;

public class UpdateCellDto
{
    public string CellNumber { get; set; } = string.Empty;
    public int Capacity { get; set; }
    public string SecurityLevel { get; set; } = string.Empty;
    public string? CellType { get; set; }
    public string Status { get; set; } = "Available";
}
