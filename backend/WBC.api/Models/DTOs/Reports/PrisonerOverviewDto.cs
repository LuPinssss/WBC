namespace WBC.api.Models.DTOs.Reports;

public class PrisonerOverviewDto
{
    public int TotalPrisoners { get; set; }
    public int ActivePrisoners { get; set; }
    public int InactivePrisoners { get; set; }
    public int OtherStatusPrisoners { get; set; }
}