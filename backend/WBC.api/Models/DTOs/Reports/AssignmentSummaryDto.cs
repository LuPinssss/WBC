namespace WBC.api.Models.DTOs.Reports;

public class AssignmentSummaryDto
{
    public int TotalAssignments { get; set; }
    public int ActiveAssignments { get; set; }
    public int ReleasedAssignments { get; set; }
}