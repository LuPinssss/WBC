namespace WBC.api.Models.DTOs;

public class CreatePrisonerDto
{
    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    public DateOnly DateOfBirth { get; set; }
    public string Gender { get; set; } = string.Empty;
    public string LegalStatus { get; set; } = string.Empty;
    public string? PrisonerCategory { get; set; }
    public string? SecurityClassification { get; set; }
    public DateOnly AdmissionDate { get; set; }
    public string Status { get; set; } = "Active";
}