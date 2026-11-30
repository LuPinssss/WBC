namespace WBC.api.Models.DTOs;

public class UpdateVisitAppointmentDto
{
    public DateOnly AppointmentDate { get; set; }
    public TimeOnly StartTime { get; set; }
    public TimeOnly EndTime { get; set; }
    public string? Purpose { get; set; }
}