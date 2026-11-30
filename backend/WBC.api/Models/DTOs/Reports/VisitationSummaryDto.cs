namespace WBC.api.Models.DTOs.Reports;

public class VisitationSummaryDto
{
    public int TotalAppointments { get; set; }
    public int Pending { get; set; }
    public int Approved { get; set; }
    public int Rejected { get; set; }
    public int Cancelled { get; set; }
    public int CheckedIn { get; set; }
    public int Completed { get; set; }
    public int OtherStatuses { get; set; }
    public int UpcomingAppointments { get; set; }
}