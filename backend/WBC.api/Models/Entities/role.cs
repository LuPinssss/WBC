using System;
using System.Collections.Generic;

namespace WBC.api.Models.Entities;

public partial class role
{
    public int RoleID { get; set; }

    public string RoleName { get; set; } = null!;

    public string? Description { get; set; }

    public virtual ICollection<user> users { get; set; } = new List<user>();
}
