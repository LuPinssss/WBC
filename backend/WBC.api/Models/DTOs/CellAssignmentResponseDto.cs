namespace WBC.api.Models.DTOs;

public class CellAssignmentResponseDto
{
    public int AssignmentID { get; set; }
    public int PrisonerID { get; set; }
    public int CellID { get; set; }
    public int AssignedByUserID { get; set; }
    public DateTime AssignedAt { get; set; }
    public DateTime? ReleasedAt { get; set; }
    public string? Remarks { get; set; }
}
