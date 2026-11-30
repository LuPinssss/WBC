using System;
using System.Collections.Generic;

namespace WBC.api.Models.Entities;

public partial class cell
{
    public int CellID { get; set; }

    public string CellNumber { get; set; } = null!;

    public string? Building { get; set; }

    public string? Block { get; set; }

    public int Capacity { get; set; }

    public string SecurityLevel { get; set; } = null!;

    public string? CellType { get; set; }

    public string Status { get; set; } = null!;

    public DateTime CreatedAt { get; set; }

    public virtual ICollection<cellassignment> cellassignments { get; set; } = new List<cellassignment>();
}