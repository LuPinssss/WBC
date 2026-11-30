using AutoMapper;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using MySqlConnector;
using System.Security.Claims;
using System.Text.Json;
using WBC.api.Data;
using WBC.api.Models.DTOs;
using WBC.api.Models.Entities;
using WBC.api.Services;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "Super Admin,Administrator,Personnel")]
public class SeparationRestrictionsController : ControllerBase
{
    private const int MaxReasonLength = 255;

    private readonly WbcDbContext _context;
    private readonly IMapper _mapper;
    private readonly AuditLogService _auditLogService;

    public SeparationRestrictionsController(
        WbcDbContext context,
        IMapper mapper,
        AuditLogService auditLogService)
    {
        _context = context;
        _mapper = mapper;
        _auditLogService = auditLogService;
    }

    // Gets the authenticated user's ID.
    private int? GetCurrentUserID()
    {
        var userID = User.FindFirstValue(
            ClaimTypes.NameIdentifier);

        return int.TryParse(userID, out var id) ? id : null;
    }

    // Checks whether the authenticated account still exists and is active.
    private async Task<int?> GetActiveUserIDAsync()
    {
        var id = GetCurrentUserID();

        if (id == null)
            return null;

        var isActive = await _context.users
            .AnyAsync(u =>
                u.UserID == id.Value &&
                u.IsActive == true);

        return isActive ? id : null;
    }

    private static string NormalizeReason(string? reason)
    {
        return reason?.Trim() ?? string.Empty;
    }

    // Locks prisoner records individually in ascending ID order.
    // This locking order must match CellAssignmentsController.
    private async Task<List<prisoner>> LockPrisonersAsync(
        int prisonerID1,
        int prisonerID2)
    {
        var prisonerIDs = new[]
        {
            prisonerID1,
            prisonerID2
        }.Distinct().OrderBy(id => id);

        var lockedPrisoners = new List<prisoner>();

        foreach (var prisonerID in prisonerIDs)
        {
            var result = await _context.prisoners
                .FromSqlInterpolated(
                    $"SELECT * FROM prisoners WHERE PrisonerID = {prisonerID} FOR UPDATE")
                .ToListAsync();

            if (result.Count == 0)
                return lockedPrisoners;

            lockedPrisoners.Add(result[0]);
        }

        return lockedPrisoners;
    }

    // Checks whether both prisoners currently occupy the same cell.
    // Call this only after acquiring both prisoner-row locks.
    private async Task<bool> HasSameCellConflictAsync(
        int prisonerID1,
        int prisonerID2)
    {
        var prisoner1Cells = await _context.cellassignments
            .Where(a =>
                a.PrisonerID == prisonerID1 &&
                a.ReleasedAt == null)
            .Select(a => a.CellID)
            .ToListAsync();

        var prisoner2Cells = await _context.cellassignments
            .Where(a =>
                a.PrisonerID == prisonerID2 &&
                a.ReleasedAt == null)
            .Select(a => a.CellID)
            .ToListAsync();

        return prisoner1Cells.Intersect(prisoner2Cells).Any();
    }

    // Locks a restriction record before modifying it.
    private async Task<separationrestriction?> GetLockedRestrictionAsync(
        int id)
    {
        var restrictions = await _context.separationrestrictions
            .FromSqlInterpolated(
                $"SELECT * FROM separationrestrictions WHERE RestrictionID = {id} FOR UPDATE")
            .ToListAsync();

        return restrictions.FirstOrDefault();
    }

    // Records a rejected creation attempt outside the rolled-back transaction.
    private async Task<ActionResult<SeparationRestrictionResponseDto>>
        DenyCreateAsync(
            Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction transaction,
            int userID,
            int prisonerID1,
            int prisonerID2,
            string reason)
    {
        await transaction.RollbackAsync();
        await transaction.DisposeAsync();

        try
        {
            await _auditLogService.LogAsync(
                userID,
                "RESTRICTION_DENIED",
                "SeparationRestriction",
                null,
                JsonSerializer.Serialize(new
                {
                    prisonerID1,
                    prisonerID2,
                    reason
                }));
        }
        catch
        {
            // Audit failure must not change the intended 4xx response.
        }

        return Conflict(new
        {
            message = reason
        });
    }

    // GET: api/separationrestrictions
    // Example:
    // ?active=true&prisonerId=1&page=1&pageSize=50
    [HttpGet]
    public async Task<ActionResult<IEnumerable<SeparationRestrictionResponseDto>>>
        GetRestrictions(
            [FromQuery] bool? active,
            [FromQuery] int? prisonerId,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 50)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var query = _context.separationrestrictions
            .AsNoTracking()
            .AsQueryable();

        if (active == true)
            query = query.Where(r => r.IsActive == true);
        else if (active == false)
            query = query.Where(r => r.IsActive == false);

        if (prisonerId.HasValue)
        {
            query = query.Where(r =>
                r.PrisonerID1 == prisonerId.Value ||
                r.PrisonerID2 == prisonerId.Value);
        }

        var total = await query.CountAsync();

        var restrictions = await query
            .OrderByDescending(r => r.RestrictionID)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();

        Response.Headers["X-Total-Count"] = total.ToString();

        var result = _mapper.Map<List<SeparationRestrictionResponseDto>>(
            restrictions);

        return Ok(result);
    }

    // GET: api/separationrestrictions/{id}
    [HttpGet("{id}")]
    public async Task<ActionResult<SeparationRestrictionResponseDto>>
        GetRestrictionById(int id)
    {
        var restriction = await _context.separationrestrictions
            .AsNoTracking()
            .FirstOrDefaultAsync(r => r.RestrictionID == id);

        if (restriction == null)
            return NotFound(new
            {
                message = "Separation restriction not found."
            });

        var result = _mapper.Map<SeparationRestrictionResponseDto>(
            restriction);

        return Ok(result);
    }

    // POST: api/separationrestrictions
    [HttpPost]
    public async Task<ActionResult<SeparationRestrictionResponseDto>>
        CreateRestriction(CreateSeparationRestrictionDto newRestriction)
    {
        var createdByUserID = await GetActiveUserIDAsync();

        if (createdByUserID == null)
            return Unauthorized(new
            {
                message = "Authenticated user is inactive or does not exist."
            });

        if (newRestriction.PrisonerID1 <= 0 ||
            newRestriction.PrisonerID2 <= 0)
        {
            return BadRequest(new
            {
                message = "Valid prisoner IDs are required."
            });
        }

        if (newRestriction.PrisonerID1 ==
            newRestriction.PrisonerID2)
        {
            return BadRequest(new
            {
                message = "A prisoner cannot be restricted from themselves."
            });
        }

        var reason = NormalizeReason(newRestriction.Reason);

        if (string.IsNullOrWhiteSpace(reason))
            return BadRequest(new
            {
                message = "Restriction reason is required."
            });

        if (reason.Length > MaxReasonLength)
            return BadRequest(new
            {
                message = $"Restriction reason cannot exceed {MaxReasonLength} characters."
            });

        // Normalize the pair to maintain consistent ordering.
        var prisonerLow = Math.Min(
            newRestriction.PrisonerID1,
            newRestriction.PrisonerID2);

        var prisonerHigh = Math.Max(
            newRestriction.PrisonerID1,
            newRestriction.PrisonerID2);

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        try
        {
            // IMPORTANT:
            // Lock both prisoners before checking assignments.
            // This must match the locking strategy in CellAssignmentsController.
            var lockedPrisoners = await LockPrisonersAsync(
                prisonerLow,
                prisonerHigh);

            if (lockedPrisoners.Count != 2)
            {
                await transaction.RollbackAsync();

                return BadRequest(new
                {
                    message = "One or both prisoners do not exist."
                });
            }

            var prisoner1 = lockedPrisoners[0];
            var prisoner2 = lockedPrisoners[1];

            // Only active prisoners can receive new restrictions.
            if (!string.Equals(
                    prisoner1.Status?.Trim(),
                    "Active",
                    StringComparison.OrdinalIgnoreCase) ||
                !string.Equals(
                    prisoner2.Status?.Trim(),
                    "Active",
                    StringComparison.OrdinalIgnoreCase))
            {
                await transaction.RollbackAsync();

                return BadRequest(new
                {
                    message = "Restrictions can only be created for active prisoners."
                });
            }

            // Check whether both prisoners already share a cell.
            if (await HasSameCellConflictAsync(
                prisonerLow,
                prisonerHigh))
            {
                return await DenyCreateAsync(
                    transaction,
                    createdByUserID.Value,
                    prisonerLow,
                    prisonerHigh,
                    "Cannot create this restriction because both prisoners are currently assigned to the same cell. Resolve their assignments first.");
            }

            // Look for an existing restriction using the generated columns.
            // The unique index protects against duplicate prisoner pairs.
            var existingRestrictions =
                await _context.separationrestrictions
                    .FromSqlInterpolated(
                        $"SELECT * FROM separationrestrictions WHERE PrisonerIDLow = {prisonerLow} AND PrisonerIDHigh = {prisonerHigh} FOR UPDATE")
                    .ToListAsync();

            var existingRestriction =
                existingRestrictions.FirstOrDefault();

            if (existingRestriction != null)
            {
                if (existingRestriction.IsActive == true)
                {
                    await transaction.RollbackAsync();

                    return Conflict(new
                    {
                        message = "An active restriction already exists for this prisoner pair."
                    });
                }

                // Reactivate an existing inactive restriction.
                var oldValues = new
                {
                    isActive = existingRestriction.IsActive,
                    reason = existingRestriction.Reason
                };

                existingRestriction.IsActive = true;
                existingRestriction.Reason = reason;

                await _context.SaveChangesAsync();

                var newValues = new
                {
                    isActive = existingRestriction.IsActive,
                    reason = existingRestriction.Reason
                };

                await _auditLogService.LogAsync(
                    createdByUserID.Value,
                    "REACTIVATE",
                    "SeparationRestriction",
                    existingRestriction.RestrictionID,
                    JsonSerializer.Serialize(new
                    {
                        oldValues,
                        newValues
                    }));

                await transaction.CommitAsync();

                var reactivatedResult =
                    _mapper.Map<SeparationRestrictionResponseDto>(
                        existingRestriction);

                return Ok(reactivatedResult);
            }

            // Create a new restriction.
            var restriction = new separationrestriction
            {
                PrisonerID1 = prisonerLow,
                PrisonerID2 = prisonerHigh,
                CreatedByUserID = createdByUserID.Value,
                Reason = reason,
                IsActive = true
            };

            _context.separationrestrictions.Add(restriction);

            await _context.SaveChangesAsync();

            var newRestrictionValues = new
            {
                restriction.RestrictionID,
                restriction.PrisonerID1,
                restriction.PrisonerID2,
                restriction.CreatedByUserID,
                restriction.Reason,
                restriction.IsActive
            };

            await _auditLogService.LogAsync(
                createdByUserID.Value,
                "CREATE",
                "SeparationRestriction",
                restriction.RestrictionID,
                JsonSerializer.Serialize(new
                {
                    oldValues = (object?)null,
                    newValues = newRestrictionValues
                }));

            await transaction.CommitAsync();

            var result = _mapper.Map<SeparationRestrictionResponseDto>(
                restriction);

            return CreatedAtAction(
                nameof(GetRestrictionById),
                new { id = restriction.RestrictionID },
                result);
        }
        catch (DbUpdateException ex)
            when (ex.InnerException is MySqlException mysqlException &&
                  mysqlException.Number == 1062)
        {
            await transaction.RollbackAsync();

            return Conflict(new
            {
                message = "A restriction already exists for this prisoner pair."
            });
        }
        catch
        {
            await transaction.RollbackAsync();
            throw;
        }
    }

    // PUT: api/separationrestrictions/{id}
    [HttpPut("{id}")]
    public async Task<ActionResult<SeparationRestrictionResponseDto>>
        UpdateRestriction(
            int id,
            UpdateSeparationRestrictionDto updatedRestriction)
    {
        var userID = await GetActiveUserIDAsync();

        if (userID == null)
            return Unauthorized(new
            {
                message = "Authenticated user is inactive or does not exist."
            });

        var reason = NormalizeReason(updatedRestriction.Reason);

        if (string.IsNullOrWhiteSpace(reason))
            return BadRequest(new
            {
                message = "Restriction reason is required."
            });

        if (reason.Length > MaxReasonLength)
            return BadRequest(new
            {
                message = $"Restriction reason cannot exceed {MaxReasonLength} characters."
            });

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        try
        {
            var restriction = await GetLockedRestrictionAsync(id);

            if (restriction == null)
                return NotFound(new
                {
                    message = "Separation restriction not found."
                });

            if (restriction.IsActive != true)
                return Conflict(new
                {
                    message = "Cannot update an inactive restriction."
                });

            var oldValues = new
            {
                reason = restriction.Reason
            };

            restriction.Reason = reason;

            await _context.SaveChangesAsync();

            var newValues = new
            {
                reason = restriction.Reason
            };

            await _auditLogService.LogAsync(
                userID.Value,
                "UPDATE",
                "SeparationRestriction",
                restriction.RestrictionID,
                JsonSerializer.Serialize(new
                {
                    oldValues,
                    newValues
                }));

            await transaction.CommitAsync();

            var result = _mapper.Map<SeparationRestrictionResponseDto>(
                restriction);

            return Ok(result);
        }
        catch
        {
            await transaction.RollbackAsync();
            throw;
        }
    }

    // DELETE: api/separationrestrictions/{id}?reason=Transferred
    [HttpDelete("{id}")]
    public async Task<IActionResult> DeleteRestriction(
        int id,
        [FromQuery] string? reason = null)
    {
        var userID = await GetActiveUserIDAsync();

        if (userID == null)
            return Unauthorized(new
            {
                message = "Authenticated user is inactive or does not exist."
            });

        reason = NormalizeReason(reason);

        if (reason.Length > MaxReasonLength)
            return BadRequest(new
            {
                message = $"Reason cannot exceed {MaxReasonLength} characters."
            });

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        try
        {
            var restriction = await GetLockedRestrictionAsync(id);

            if (restriction == null)
                return NotFound(new
                {
                    message = "Separation restriction not found."
                });

            if (restriction.IsActive != true)
                return Conflict(new
                {
                    message = "This restriction has already been deactivated."
                });

            var oldValues = new
            {
                isActive = restriction.IsActive
            };

            // Soft delete.
            restriction.IsActive = false;

            await _context.SaveChangesAsync();

            var newValues = new
            {
                isActive = restriction.IsActive
            };

            await _auditLogService.LogAsync(
                userID.Value,
                "DEACTIVATE",
                "SeparationRestriction",
                restriction.RestrictionID,
                JsonSerializer.Serialize(new
                {
                    oldValues,
                    newValues,
                    reason
                }));

            await transaction.CommitAsync();

            return Ok(new
            {
                message = "Separation restriction successfully deactivated."
            });
        }
        catch
        {
            await transaction.RollbackAsync();
            throw;
        }
    }
}
