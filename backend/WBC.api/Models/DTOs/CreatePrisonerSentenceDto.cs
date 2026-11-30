namespace WBC.api.Models.DTOs;

public class CreatePrisonerSentenceDto
{
    public int PrisonerID { get; set; }
    public string CaseNumber { get; set; } = null!;
    public string? CourtName { get; set; }
    public string SentenceNature { get; set; } = "Fixed Term";
    public int SentenceYears { get; set; }
    public int SentenceMonths { get; set; }
    public int SentenceDays { get; set; }
    public DateOnly SentencingDate { get; set; }
    public DateOnly? SentenceStartDate { get; set; }
    public DateOnly? ProjectedReleaseDate { get; set; }
}