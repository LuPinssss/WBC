namespace WBC.api.Models.DTOs;

public class CellResponseDto
{
    public int CellID { get; set; }
    public string CellNumber { get; set; } = string.Empty;
    public string? Building { get; set; }
    public string? Block { get; set; }
    public int Capacity { get; set; }
    public string SecurityLevel { get; set; } = string.Empty;
    public string? CellType { get; set; }
    public string? Gender { get; set; }
    public string Status { get; set; } = string.Empty;
}