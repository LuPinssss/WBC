using System;

namespace WBC.api.Models.Entities;

// One row per "forgot password" request. Only a SHA-256 hash of the code is stored,
// so a database leak does not reveal usable reset codes.
public partial class passwordresettoken
{
    public int TokenID { get; set; }

    public int UserID { get; set; }

    public string TokenHash { get; set; } = null!;

    public DateTime CreatedAt { get; set; }

    public DateTime ExpiresAt { get; set; }

    public DateTime? UsedAt { get; set; }

    public int FailedAttempts { get; set; }

    public string? RequestedIP { get; set; }

    public virtual user User { get; set; } = null!;
}
