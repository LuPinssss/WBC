using System;
using System.Collections.Generic;

namespace WBC.api.Models.Entities;

public partial class cellassignment
{
    public int AssignmentID { get; set; }

    public int PrisonerID { get; set; }

    public int CellID { get; set; }

    public int AssignedByUserID { get; set; }

    public DateTime AssignedAt { get; set; }

    public DateTime? ReleasedAt { get; set; }

    public string? Remarks { get; set; }

    public int? ActivePrisonerID { get; set; }

    public virtual user AssignedByUser { get; set; } = null!;

    public virtual cell Cell { get; set; } = null!;

    public virtual prisoner Prisoner { get; set; } = null!;
}
