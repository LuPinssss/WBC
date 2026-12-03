namespace WBC.api.Models.DTOs;

public class VisitAppointmentResponseDto
{
    public int AppointmentID { get; set; }
    public int VisitorID { get; set; }
    public int PrisonerID { get; set; }
    public DateOnly AppointmentDate { get; set; }
    public TimeOnly StartTime { get; set; }
    public TimeOnly EndTime { get; set; }
    public string? Purpose { get; set; }
    public string Status { get; set; } = string.Empty;
    public int? ApprovedByUserID { get; set; }
    public string? ApprovedByName { get; set; }
    public DateTime? ApprovedAt { get; set; }
    public DateTime? CheckInTime { get; set; }
    public string? CheckedInByName { get; set; }
    public DateTime? CheckOutTime { get; set; }
    public string? CheckedOutByName { get; set; }
    public string? RejectionReason { get; set; }
    public DateTime CreatedAt { get; set; }
}