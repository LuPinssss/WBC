namespace WBC.api.Models.DTOs.Reports;

public class AdmissionTrendDto
{
    public int Year { get; set; }
    public int Month { get; set; }
    public string MonthName { get; set; } = string.Empty;
    public int Admissions { get; set; }
}