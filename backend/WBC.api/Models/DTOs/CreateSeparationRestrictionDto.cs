namespace WBC.api.Models.DTOs;

public class CreateSeparationRestrictionDto
{
    public int PrisonerID1 { get; set; }
    public int PrisonerID2 { get; set; }
    public string Reason { get; set; } = string.Empty;
    public int CreatedByUserID { get; set; }
}
