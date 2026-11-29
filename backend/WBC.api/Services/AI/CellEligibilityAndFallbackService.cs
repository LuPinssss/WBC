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

    public async Task<(bool Ok, string? Error, AnonymizedPrisonerFact? PrisonerFact, List<CandidateCellFact> Candidates)>
        LoadEligibleAsync(int prisonerId, CancellationToken ct = default)
    {
        var p = await _db.prisoners
            .AsNoTracking()
            .FirstOrDefaultAsync(x => x.PrisonerID == prisonerId, ct);

        if (p == null)
            return (false, "Prisoner not found.", null, new());

        if (!string.Equals(p.Status?.Trim(), "Active", StringComparison.OrdinalIgnoreCase))
            return (false, "Prisoner is not active.", null, new());

        var hasActiveAssignment = await _db.cellassignments
            .AsNoTracking()
            .AnyAsync(a => a.PrisonerID == prisonerId && a.ReleasedAt == null, ct);

        if (hasActiveAssignment)
            return (false, "Prisoner already has an active cell assignment.", null, new());

        var restrictedIds = await _db.separationrestrictions
            .AsNoTracking()
            .Where(r => r.IsActive == true && (r.PrisonerID1 == prisonerId || r.PrisonerID2 == prisonerId))
            .Select(r => r.PrisonerID1 == prisonerId ? r.PrisonerID2 : r.PrisonerID1)
            .Distinct()
            .ToListAsync(ct);

        var activeAssignments = await _db.cellassignments
            .AsNoTracking()
            .Where(a => a.ReleasedAt == null)
            .Select(a => new { a.CellID, a.PrisonerID })
            .ToListAsync(ct);

        var occupantsByCell = activeAssignments
            .GroupBy(a => a.CellID)
            .ToDictionary(g => g.Key, g => g.Select(x => x.PrisonerID).ToList());

        var pSec = NormalizeSecurity(p.SecurityClassification);
        var restrictedSet = restrictedIds.ToHashSet();

        var cells = await _db.cells
            .AsNoTracking()
            .ToListAsync(ct);

        var eligible = new List<CandidateCellFact>();

        foreach (var c in cells)
        {
            var status = (c.Status ?? string.Empty).Trim();
            if (BlockedCellStatuses.Contains(status))
                continue;

            var occIds = occupantsByCell.TryGetValue(c.CellID, out var list) ? list : new List<int>();
            if (occIds.Count >= c.Capacity || c.Capacity <= 0)
                continue;

            var cSec = NormalizeSecurity(c.SecurityLevel);
            if (!string.Equals(pSec, cSec, StringComparison.OrdinalIgnoreCase))
                continue;

            // Hard block if any current occupant has an active separation restriction with this prisoner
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

        return (true, null, fact, eligible);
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