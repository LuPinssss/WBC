using System;
using System.Collections.Generic;

namespace WBC.api.Models.Entities;

public partial class visitappointment
{
    public int AppointmentID { get; set; }

    public int VisitorID { get; set; }

    public int PrisonerID { get; set; }

    public DateOnly AppointmentDate { get; set; }

    public TimeOnly StartTime { get; set; }

    public TimeOnly EndTime { get; set; }

    public string? Purpose { get; set; }

    public string Status { get; set; } = null!;

    public int? ApprovedByUserID { get; set; }

    public DateTime? ApprovedAt { get; set; }

    public DateTime? CheckInTime { get; set; }

    public DateTime? CheckOutTime { get; set; }

    public DateTime CreatedAt { get; set; }

    public virtual user? ApprovedByUser { get; set; }

    public virtual prisoner Prisoner { get; set; } = null!;

    public virtual visitor Visitor { get; set; } = null!;
}
