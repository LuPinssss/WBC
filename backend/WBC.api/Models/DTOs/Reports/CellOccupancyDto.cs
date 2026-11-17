namespace WBC.api.Models.DTOs.Reports;

public class CellOccupancyDto
{
    public int TotalCells { get; set; }
    public int TotalCapacity { get; set; }
    public int OccupiedSlots { get; set; }
    public int AvailableSlots { get; set; }
    public decimal OccupancyRate { get; set; }

    public List<CellOccupancyItemDto> Cells { get; set; } = new();
}

public class CellOccupancyItemDto
{
    public int CellID { get; set; }
    public string CellNumber { get; set; } = string.Empty;
    public string SecurityLevel { get; set; } = string.Empty;
    public int Capacity { get; set; }
    public int OccupiedSlots { get; set; }
    public int AvailableSlots { get; set; }
    public decimal OccupancyRate { get; set; }
    public string Status { get; set; } = string.Empty;
}