using System;
using System.Collections.Generic;

namespace WBC.api.Models.Entities;

public partial class prisonersentence
{
    public int SentenceID { get; set; }

    public int PrisonerID { get; set; }

    public string CaseNumber { get; set; } = null!;

    public string? CourtName { get; set; }

    public string SentenceNature { get; set; } = null!;

    public int SentenceYears { get; set; }

    public int SentenceMonths { get; set; }

    public int SentenceDays { get; set; }

    public DateOnly SentencingDate { get; set; }

    public DateOnly? SentenceStartDate { get; set; }

    public DateOnly? ProjectedReleaseDate { get; set; }

    public DateTime CreatedAt { get; set; }

    public virtual prisoner Prisoner { get; set; } = null!;
}
