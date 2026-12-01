using Microsoft.EntityFrameworkCore;
using WBC.api.Data;

namespace WBC.api.Services.AI;

public sealed class CellEligibilityAndFallbackService
{
    private static readonly HashSet<string> BlockedCellStatuses = new(StringComparer.OrdinalIgnoreCase)
    {
        "Inactive",
        "Maintenance"
    };

    private readonly WbcDbContext _db;

    public CellEligibilityAndFallbackService(WbcDbContext db)
    {
        _db = db;
    }

    public static string NormalizeSecurity(string? level)
    {
        var v = (level ?? string.Empty).Trim();
        if (v.Equals("High", StringComparison.OrdinalIgnoreCase) ||
            v.Equals("Maximum", StringComparison.OrdinalIgnoreCase))
            return "High";
        if (v.Equals("Minimum", StringComparison.OrdinalIgnoreCase))
            return "Minimum";
        return "Medium";
    }

    // Gender housing rule: a cell must never hold prisoners of different genders.
    // Normalizes common spellings so "M", "male" and "Male " compare equal.
    public static string NormalizeGender(string? gender)
    {
        var v = (gender ?? string.Empty).Trim().ToLowerInvariant();
        if (v is "m" or "male") return "male";
        if (v is "f" or "female") return "female";
        return v;
    }

    // True when the prisoner's gender differs from ANY current occupant's gender.
    public static bool HasGenderConflict(string? prisonerGender, IEnumerable<string?> occupantGenders)
    {
        var mine = NormalizeGender(prisonerGender);
        return occupantGenders.Any(g => NormalizeGender(g) != mine);
    }

    public static string? NormalizeDesignatedGender(string? gender)
    {
        var v = (gender ?? string.Empty).Trim().ToLowerInvariant();
        if (v is "f" or "female") return "Female";
        if (v is "m" or "male") return "Male";
        return null;
    }

    public static string? ParseCellGender(string? cellType)
    {
        var v = (cellType ?? string.Empty).Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(v)) return null;
        if (v == "f" || v.Contains("female")) return "Female";
        if (v == "m" || v.Contains("male")) return "Male";
        return null;
    }

    public static string? ApplyCellGenderToCellType(string? cellType, string? gender)
    {
        var canonicalGender = NormalizeDesignatedGender(gender);
        var cleaned = System.Text.RegularExpressions.Regex
            .Replace(
                (cellType ?? string.Empty).Trim(),
                @"\s*\((?:Male|Female)\)\s*$",
                string.Empty,
                System.Text.RegularExpressions.RegexOptions.IgnoreCase)
            .Trim();

        if (canonicalGender == null)
        {
            return string.IsNullOrWhiteSpace(cleaned) ? null : cleaned;
        }

        if (string.IsNullOrWhiteSpace(cleaned) ||
            cleaned.Equals("Standard", StringComparison.OrdinalIgnoreCase) ||
            cleaned.Equals("General", StringComparison.OrdinalIgnoreCase) ||
            cleaned.Equals("Male", StringComparison.OrdinalIgnoreCase) ||
            cleaned.Equals("Female", StringComparison.OrdinalIgnoreCase))
        {
            return canonicalGender;
        }

        var combined = $"{cleaned} ({canonicalGender})";
        return combined.Length <= 50 ? combined : canonicalGender;
    }

    public async Task<(bool Ok, string? Error, bool IsTransfer, AnonymizedPrisonerFact? PrisonerFact, List<CandidateCellFact> Candidates)>
        LoadEligibleAsync(int prisonerId, CancellationToken ct = default)
    {
        var p = await _db.prisoners
            .AsNoTracking()
            .FirstOrDefaultAsync(x => x.PrisonerID == prisonerId, ct);

        if (p == null)
            return (false, "Prisoner not found.", false, null, new());

        if (!string.Equals(p.Status?.Trim(), "Active", StringComparison.OrdinalIgnoreCase))
            return (false, "Prisoner is not active.", false, null, new());

        var activeAssignments = await _db.cellassignments
            .AsNoTracking()
            .Where(a => a.ReleasedAt == null)
            .Select(a => new { a.CellID, a.PrisonerID })
            .ToListAsync(ct);

        var currentCellId = activeAssignments
            .FirstOrDefault(a => a.PrisonerID == prisonerId)?.CellID;

        var isTransfer = currentCellId.HasValue;

        var restrictedIds = await _db.separationrestrictions
            .AsNoTracking()
            .Where(r => r.IsActive == true && (r.PrisonerID1 == prisonerId || r.PrisonerID2 == prisonerId))
            .Select(r => r.PrisonerID1 == prisonerId ? r.PrisonerID2 : r.PrisonerID1)
            .Distinct()
            .ToListAsync(ct);

        var occupantsByCell = activeAssignments
            .GroupBy(a => a.CellID)
            .ToDictionary(g => g.Key, g => g.Select(x => x.PrisonerID).ToList());

        var allOccupantIds = activeAssignments.Select(a => a.PrisonerID).Distinct().ToList();
        var genderById = await _db.prisoners
            .AsNoTracking()
            .Where(x => allOccupantIds.Contains(x.PrisonerID))
            .ToDictionaryAsync(x => x.PrisonerID, x => x.Gender, ct);

        var pSec = NormalizeSecurity(p.SecurityClassification);
        var restrictedSet = restrictedIds.ToHashSet();

        var cells = await _db.cells
            .AsNoTracking()
            .ToListAsync(ct);

        var eligible = new List<CandidateCellFact>();

        foreach (var c in cells)
        {
            // When transferring an already-assigned prisoner, exclude their current cell
            if (currentCellId.HasValue && c.CellID == currentCellId.Value)
                continue;

            var status = (c.Status ?? string.Empty).Trim();
            if (BlockedCellStatuses.Contains(status))
                continue;

            var occIds = occupantsByCell.TryGetValue(c.CellID, out var list)
                ? list.Where(id => id != prisonerId).ToList()
                : new List<int>();

            if (c.Capacity <= 0 || occIds.Count >= c.Capacity)
                continue;

            // Hard rule: designated cell gender and current occupants must match prisoner gender
            var cellGender = ParseCellGender(c.CellType);
            if (cellGender != null &&
                !string.Equals(NormalizeGender(p.Gender), NormalizeGender(cellGender), StringComparison.OrdinalIgnoreCase))
                continue;

            if (HasGenderConflict(p.Gender, occIds.Select(id => genderById.GetValueOrDefault(id))))
                continue;

            var cSec = NormalizeSecurity(c.SecurityLevel);
            if (!string.Equals(pSec, cSec, StringComparison.OrdinalIgnoreCase))
                continue;

            // Hard rule: two prisoners with an active separation restriction cannot share a cell
            if (occIds.Any(id => restrictedSet.Contains(id)))
                continue;

            eligible.Add(new CandidateCellFact(
                CellID: c.CellID,
                CellNumber: c.CellNumber,
                Building: string.IsNullOrWhiteSpace(c.Building) ? "Main Building" : c.Building.Trim(),
                Block: string.IsNullOrWhiteSpace(c.Block) ? "General" : c.Block.Trim(),
                SecurityLevel: cSec,
                CellType: c.CellType,
                Capacity: c.Capacity,
                ActiveOccupants: occIds.Count,
                FreeBeds: c.Capacity - occIds.Count,
                ActiveRestrictionConflictsWithOccupants: 0
            ));
        }

        // Strip all PII and PrisonerID before sending to AI
        var fact = new AnonymizedPrisonerFact(
            SecurityClassification: pSec,
            LegalStatus: string.IsNullOrWhiteSpace(p.LegalStatus) ? "Detained" : p.LegalStatus.Trim(),
            PrisonerCategory: string.IsNullOrWhiteSpace(p.PrisonerCategory) ? "Standard" : p.PrisonerCategory.Trim(),
            ActiveRestrictionCount: restrictedSet.Count
        );

        return (true, null, isTransfer, fact, eligible);
    }

    public List<RankedCellRecommendation> RankByRules(
        AnonymizedPrisonerFact prisoner,
        List<CandidateCellFact> candidates)
    {
        var preferSingle = prisoner.ActiveRestrictionCount > 0 ||
                           string.Equals(prisoner.SecurityClassification, "High", StringComparison.OrdinalIgnoreCase);

        return candidates
            .Select(c =>
            {
                var score = 60;
                var reasons = new List<string> { $"Matched {c.SecurityLevel} security & passed eligibility checks" };
                var warnings = new List<string>();

                if (c.ActiveOccupants == 0)
                {
                    score += 20;
                    reasons.Add("Empty cell (0 active occupants)");
                }
                else
                {
                    score += Math.Min(15, c.FreeBeds * 5);
                    reasons.Add($"{c.FreeBeds} of {c.Capacity} bed(s) available");
                }

                if (preferSingle && c.Capacity == 1)
                {
                    score += 15;
                    reasons.Add("Single-capacity cell suits separation/high-security profile");
                }
                else if (preferSingle && c.Capacity > 1 && c.ActiveOccupants > 0)
                {
                    score -= 10;
                    warnings.Add("Shared cell already has active occupants");
                }

                return new RankedCellRecommendation(
                    CellID: c.CellID,
                    CellNumber: c.CellNumber,
                    Building: c.Building ?? "Main Building",
                    Block: c.Block ?? "General",
                    Score: Math.Clamp(score, 1, 99),
                    Reasons: reasons,
                    Warnings: warnings
                );
            })
            .OrderByDescending(r => r.Score)
            .ThenBy(r => r.CellID)
            .ToList();
    }
}