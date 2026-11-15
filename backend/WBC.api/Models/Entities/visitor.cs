using System;
using System.Collections.Generic;

namespace WBC.api.Models.Entities;

public partial class visitor
{
    public int VisitorID { get; set; }

    public int UserID { get; set; }

    public string FirstName { get; set; } = null!;

    public string LastName { get; set; } = null!;

    public string ContactNumber { get; set; } = null!;

    public string? RelationshipToPrisoner { get; set; }

    public string? ValidIDType { get; set; }

    public string? ValidIDNumber { get; set; }

    public string VerificationStatus { get; set; } = null!;

    public DateTime CreatedAt { get; set; }

    public virtual user User { get; set; } = null!;

    public virtual ICollection<visitappointment> visitappointments { get; set; } = new List<visitappointment>();
}
