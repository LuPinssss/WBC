using System;

namespace WBC.api.Models.Entities;

// A verified visitor's request to change their profile. Staff approve or reject it.
// Kept apart from auditlogs so it is easy to query and the audit log stays a pure security trail.
public partial class visitorprofileupdaterequest
{
    public int RequestID { get; set; }

    public int VisitorID { get; set; }

    public int RequestedByUserID { get; set; }

    public string Status { get; set; } = "Pending";

    // JSON snapshots of the profile before and after the change (ID number masked).
    public string OldValuesJson { get; set; } = null!;

    public string NewValuesJson { get; set; } = null!;

    public bool IdChanged { get; set; }

    // New ID number, already AES-encrypted. Applied only on approval.
    public string? EncryptedValidIDNumber { get; set; }

    public string? PreviousVerificationStatus { get; set; }

    public DateTime SubmittedAt { get; set; }

    public int? ReviewedByUserID { get; set; }

    public DateTime? ReviewedAt { get; set; }

    public string? ReviewReason { get; set; }

    public virtual visitor Visitor { get; set; } = null!;

    public virtual user RequestedByUser { get; set; } = null!;

    public virtual user? ReviewedByUser { get; set; }
}
