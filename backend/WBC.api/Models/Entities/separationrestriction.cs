using System;
using System.Collections.Generic;

namespace WBC.api.Models.Entities;

public partial class separationrestriction
{
    public int RestrictionID { get; set; }

    public int PrisonerID1 { get; set; }

    public int PrisonerID2 { get; set; }

    public string Reason { get; set; } = null!;

    public int CreatedByUserID { get; set; }

    public DateTime CreatedAt { get; set; }

    public bool? IsActive { get; set; }

    public int? PrisonerIDLow { get; set; }

    public int? PrisonerIDHigh { get; set; }

    public virtual user CreatedByUser { get; set; } = null!;

    public virtual prisoner PrisonerID1Navigation { get; set; } = null!;

    public virtual prisoner PrisonerID2Navigation { get; set; } = null!;
}
