using System;
using System.Collections.Generic;

namespace WBC.api.Models.Entities;

public partial class auditlog
{
    public int AuditLogID { get; set; }

    public int? UserID { get; set; }

    public string Action { get; set; } = null!;

    public string EntityName { get; set; } = null!;

    public int? EntityID { get; set; }

    public string? Description { get; set; }

    public string? IPAddress { get; set; }

    public DateTime CreatedAt { get; set; }

    public virtual user? User { get; set; }
}
