namespace WBC.api.Models.DTOs;

public class PrisonerResponseDto
{
    public int PrisonerID { get; set; }
    public string FirstName { get; set; } = null!;
    public string LastName { get; set; } = null!;
    public DateOnly DateOfBirth { get; set; }
    public string Gender { get; set; } = null!;
    public string LegalStatus { get; set; } = null!;
    public string? PrisonerCategory { get; set; }
    public string? SecurityClassification { get; set; }
    public DateOnly AdmissionDate { get; set; }
    public string Status { get; set; } = null!;
}