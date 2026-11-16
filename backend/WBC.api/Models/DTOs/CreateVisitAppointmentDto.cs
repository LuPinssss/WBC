namespace WBC.api.Models.DTOs;

public class CreateVisitAppointmentDto
{
    public int VisitorID { get; set; }
    public int PrisonerID { get; set; }
    public DateOnly AppointmentDate { get; set; }
    public TimeOnly StartTime { get; set; }
    public TimeOnly EndTime { get; set; }
    public string? Purpose { get; set; }
}