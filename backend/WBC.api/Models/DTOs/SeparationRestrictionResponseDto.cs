namespace WBC.api.Models.DTOs;

public class SeparationRestrictionResponseDto
{
    public int RestrictionID { get; set; }
    public int PrisonerID1 { get; set; }
    public int PrisonerID2 { get; set; }
    public string Reason { get; set; } = string.Empty;
    public int CreatedByUserID { get; set; }
    public DateTime CreatedAt { get; set; }
    public bool? IsActive { get; set; }
}
