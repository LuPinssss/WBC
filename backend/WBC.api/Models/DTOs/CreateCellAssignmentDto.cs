namespace WBC.api.Models.DTOs;

public class CreateCellAssignmentDto
{
    public int PrisonerID { get; set; }
    public int CellID { get; set; }
    public int AssignedByUserID { get; set; }
    public string? Remarks { get; set; }
}
