using System;
using System.Collections.Generic;

namespace WBC.api.Models.Entities;

public partial class prisoner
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

    public DateTime CreatedAt { get; set; }

    public virtual ICollection<cellassignment> cellassignments { get; set; } = new List<cellassignment>();

    public virtual ICollection<prisonersentence> prisonersentences { get; set; } = new List<prisonersentence>();

    public virtual ICollection<separationrestriction> separationrestrictionPrisonerID1Navigations { get; set; } = new List<separationrestriction>();

    public virtual ICollection<separationrestriction> separationrestrictionPrisonerID2Navigations { get; set; } = new List<separationrestriction>();

    public virtual ICollection<visitappointment> visitappointments { get; set; } = new List<visitappointment>();
}
