using System;
using System.Collections.Generic;

namespace WBC.api.Models.Entities;

public partial class user
{
    public int UserID { get; set; }

    public int RoleID { get; set; }

    public string FirstName { get; set; } = null!;

    public string LastName { get; set; } = null!;

    public string Email { get; set; } = null!;

    public string PasswordHash { get; set; } = null!;

    public bool? IsActive { get; set; }

    public int FailedLoginAttempts { get; set; } = 0;

    public DateTime? LockoutEnd { get; set; }

    public DateTime CreatedAt { get; set; }

    public virtual role Role { get; set; } = null!;

    public virtual ICollection<auditlog> auditlogs { get; set; } = new List<auditlog>();

    public virtual ICollection<cellassignment> cellassignments { get; set; } = new List<cellassignment>();

    public virtual ICollection<separationrestriction> separationrestrictions { get; set; } = new List<separationrestriction>();

    public virtual ICollection<visitappointment> visitappointments { get; set; } = new List<visitappointment>();

    public virtual visitor? visitor { get; set; }
}
