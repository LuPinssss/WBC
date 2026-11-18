using AutoMapper;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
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
public class CellAssignmentsController : ControllerBase
{
    private const int MaxRemarksLength = 255;

    private static readonly string[] UnassignableCellStatuses =
        { "Inactive", "Maintenance" };

    private readonly WbcDbContext _context;
    private readonly IMapper _mapper;
    private readonly AuditLogService _auditLogService;

    public CellAssignmentsController(
        WbcDbContext context,
        IMapper mapper,
        AuditLogService auditLogService)
    {
        _context = context;
        _mapper = mapper;
        _auditLogService = auditLogService;
    }

    private int? GetCurrentUserID()
    {
        var userID = User.FindFirstValue(
            ClaimTypes.NameIdentifier);

        return int.TryParse(userID, out var id) ? id : null;
    }

    // Validate that the authenticated account still exists and is active.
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

    private static string? NormalizeRemarks(string? remarks)
    {
        return string.IsNullOrWhiteSpace(remarks)
            ? null
            : remarks.Trim();
    }

    // Roll back the assignment transaction before recording
    // the rejected attempt outside that transaction.
    private async Task<ActionResult> DenyAsync(
        IDbContextTransaction transaction,
        int userID,
        int prisonerID,
        int cellID,
        string reason,
        ActionResult response)
    {
        await transaction.RollbackAsync();

        // Dispose the completed transaction so the audit service
        // can save using the DbContext without the rolled-back transaction.
        await transaction.DisposeAsync();

        try
        {
            await _auditLogService.LogAsync(
                userID,
                "ASSIGN_DENIED",
                "CellAssignment",
                null,
                JsonSerializer.Serialize(new
                {
                    prisonerID,
                    cellID,
                    reason
                }));
        }
        catch
        {
            // Best-effort logging. Do not turn a 4xx refusal into a 500.
        }

        return response;
    }

    // GET: api/cellassignments?active=true&prisonerId=1&cellId=2&page=1&pageSize=50
    // Total row count is returned in X-Total-Count.
    [HttpGet]
    public async Task<ActionResult<IEnumerable<CellAssignmentResponseDto>>>
        GetAssignments(
            [FromQuery] bool? active,
            [FromQuery] int? prisonerId,
            [FromQuery] int? cellId,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 50)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);

        var query = _context.cellassignments.AsNoTracking();

        if (active == true)
            query = query.Where(a => a.ReleasedAt == null);
        else if (active == false)
            query = query.Where(a => a.ReleasedAt != null);

        if (prisonerId.HasValue)
            query = query.Where(a =>
                a.PrisonerID == prisonerId.Value);

        if (cellId.HasValue)
            query = query.Where(a =>
                a.CellID == cellId.Value);

        var total = await query.CountAsync();

        var assignments = await query
            .OrderByDescending(a => a.AssignedAt)
            .ThenByDescending(a => a.AssignmentID)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();

        Response.Headers["X-Total-Count"] = total.ToString();

        return Ok(
            _mapper.Map<List<CellAssignmentResponseDto>>(assignments));
    }

    // GET: api/cellassignments/{id}
    [HttpGet("{id}")]
    public async Task<ActionResult<CellAssignmentResponseDto>>
        GetAssignmentById(int id)
    {
        var assignment = await _context.cellassignments
            .AsNoTracking()
            .FirstOrDefaultAsync(a => a.AssignmentID == id);

        if (assignment == null)
            return NotFound(new
            {
                message = "Cell assignment not found."
            });

        return Ok(
            _mapper.Map<CellAssignmentResponseDto>(assignment));
    }

    // POST: api/cellassignments
    [HttpPost]
    public async Task<ActionResult<CellAssignmentResponseDto>>
        CreateAssignment(CreateCellAssignmentDto newAssignment)
    {
        var assignedByUserID = await GetActiveUserIDAsync();

        if (assignedByUserID == null)
            return Unauthorized(new
            {
                message = "Authenticated user is inactive or does not exist."
            });

        if (newAssignment.PrisonerID <= 0 ||
            newAssignment.CellID <= 0)
        {
            return BadRequest(new
            {
                message = "PrisonerID and CellID are required."
            });
        }

        var remarks = NormalizeRemarks(newAssignment.Remarks);

        if (remarks != null && remarks.Length > MaxRemarksLength)
            return BadRequest(new
            {
                message = $"Remarks cannot exceed {MaxRemarksLength} characters."
            });

        newAssignment.Remarks = remarks;

        var userID = assignedByUserID.Value;

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        try
        {
            // Lock the cell row to coordinate concurrent assignments
            // targeting the same cell.
            var lockedCells = await _context.cells
                .FromSqlInterpolated(
                    $"SELECT * FROM cells WHERE CellID = {newAssignment.CellID} FOR UPDATE")
                .ToListAsync();

            var cell = lockedCells.FirstOrDefault();

            if (cell == null)
                return await DenyAsync(
                    transaction,
                    userID,
                    newAssignment.PrisonerID,
                    newAssignment.CellID,
                    "Cell does not exist.",
                    BadRequest(new
                    {
                        message = "Cell does not exist."
                    }));

            if (UnassignableCellStatuses.Contains(
                cell.Status?.Trim(),
                StringComparer.OrdinalIgnoreCase))
            {
                var message =
                    $"Cannot assign prisoners to a cell with status '{cell.Status}'.";

                return await DenyAsync(
                    transaction,
                    userID,
                    newAssignment.PrisonerID,
                    newAssignment.CellID,
                    message,
                    BadRequest(new { message }));
            }

            var prisoner = await _context.prisoners
                .FirstOrDefaultAsync(p =>
                    p.PrisonerID == newAssignment.PrisonerID);

            if (prisoner == null)
                return await DenyAsync(
                    transaction,
                    userID,
                    newAssignment.PrisonerID,
                    newAssignment.CellID,
                    "Prisoner does not exist.",
                    BadRequest(new
                    {
                        message = "Prisoner does not exist."
                    }));

            if (prisoner.Status != "Active")
                return await DenyAsync(
                    transaction,
                    userID,
                    newAssignment.PrisonerID,
                    newAssignment.CellID,
                    "Prisoner is not active.",
                    BadRequest(new
                    {
                        message = "Cannot assign an inactive prisoner."
                    }));

            // Friendly pre-check. The unique database index is
            // the final protection against concurrent assignments.
            var hasActiveAssignment = await _context.cellassignments
                .AnyAsync(a =>
                    a.PrisonerID == newAssignment.PrisonerID &&
                    a.ReleasedAt == null);

            if (hasActiveAssignment)
                return await DenyAsync(
                    transaction,
                    userID,
                    newAssignment.PrisonerID,
                    newAssignment.CellID,
                    "Prisoner already has an active assignment.",
                    Conflict(new
                    {
                        message = "Prisoner already has an active cell assignment."
                    }));

            if (string.IsNullOrWhiteSpace(
                    prisoner.SecurityClassification) ||
                string.IsNullOrWhiteSpace(cell.SecurityLevel))
            {
                return await DenyAsync(
                    transaction,
                    userID,
                    newAssignment.PrisonerID,
                    newAssignment.CellID,
                    "Missing security classification or cell security level.",
                    BadRequest(new
                    {
                        message = "Prisoner classification and cell security level must be specified."
                    }));
            }

            if (!string.Equals(
                prisoner.SecurityClassification.Trim(),
                cell.SecurityLevel.Trim(),
                StringComparison.OrdinalIgnoreCase))
            {
                return await DenyAsync(
                    transaction,
                    userID,
                    newAssignment.PrisonerID,
                    newAssignment.CellID,
                    "Security classification does not match cell security level.",
                    Conflict(new
                    {
                        message = "Prisoner security classification does not match the cell security level."
                    }));
            }

            // Read current occupants while the cell row is locked.
            var occupantIDs = await _context.cellassignments
                .Where(a =>
                    a.CellID == newAssignment.CellID &&
                    a.ReleasedAt == null)
                .Select(a => a.PrisonerID)
                .ToListAsync();

            if (occupantIDs.Count >= cell.Capacity)
                return await DenyAsync(
                    transaction,
                    userID,
                    newAssignment.PrisonerID,
                    newAssignment.CellID,
                    "Cell is at maximum capacity.",
                    Conflict(new
                    {
                        message = "Cell has reached its maximum capacity."
                    }));

            // Check active separation restrictions.
            var hasRestriction =
                await _context.separationrestrictions.AnyAsync(r =>
                    r.IsActive == true &&
                    (
                        (r.PrisonerID1 == newAssignment.PrisonerID &&
                         occupantIDs.Contains(r.PrisonerID2))
                        ||
                        (r.PrisonerID2 == newAssignment.PrisonerID &&
                         occupantIDs.Contains(r.PrisonerID1))
                    ));

            if (hasRestriction)
                return await DenyAsync(
                    transaction,
                    userID,
                    newAssignment.PrisonerID,
                    newAssignment.CellID,
                    "Active separation restriction with a current occupant.",
                    Conflict(new
                    {
                        message = "Prisoner has an active separation restriction with an occupant of this cell."
                    }));

            // Create assignment.
            var assignment = _mapper.Map<cellassignment>(
                newAssignment);

            assignment.AssignedByUserID = userID;
            assignment.AssignedAt = DateTime.UtcNow;

            _context.cellassignments.Add(assignment);

            await _context.SaveChangesAsync();

            // Record creation with the new values.
            var auditDescription = JsonSerializer.Serialize(new
            {
                oldValues = (object?)null,
                newValues = new
                {
                    assignment.AssignmentID,
                    assignment.PrisonerID,
                    assignment.CellID,
                    assignment.AssignedByUserID,
                    assignment.AssignedAt,
                    assignment.Remarks
                }
            });

            await _auditLogService.LogAsync(
                userID,
                "CREATE",
                "CellAssignment",
                assignment.AssignmentID,
                auditDescription);

            await transaction.CommitAsync();

            return CreatedAtAction(
                nameof(GetAssignmentById),
                new { id = assignment.AssignmentID },
                _mapper.Map<CellAssignmentResponseDto>(assignment));
        }
        catch (DbUpdateException ex)
            when (ex.InnerException is MySqlException mysqlException &&
                  mysqlException.Number == 1062)
        {
            await transaction.RollbackAsync();

            return Conflict(new
            {
                message = "A conflicting assignment already exists. Please refresh and try again."
            });
        }
        catch
        {
            await transaction.RollbackAsync();
            throw;
        }
    }

    // PUT: api/cellassignments/{id}
    [HttpPut("{id}")]
    public async Task<ActionResult<CellAssignmentResponseDto>>
        UpdateAssignment(
            int id,
            UpdateCellAssignmentDto updatedAssignment)
    {
        var userID = await GetActiveUserIDAsync();

        if (userID == null)
            return Unauthorized(new
            {
                message = "Authenticated user is inactive or does not exist."
            });

        var remarks = NormalizeRemarks(updatedAssignment.Remarks);

        if (remarks != null && remarks.Length > MaxRemarksLength)
            return BadRequest(new
            {
                message = $"Remarks cannot exceed {MaxRemarksLength} characters."
            });

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        try
        {
            // Lock this assignment to prevent concurrent modifications.
            var lockedAssignments = await _context.cellassignments
                .FromSqlInterpolated(
                    $"SELECT * FROM cellassignments WHERE AssignmentID = {id} FOR UPDATE")
                .ToListAsync();

            var assignment = lockedAssignments.FirstOrDefault();

            if (assignment == null)
                return NotFound(new
                {
                    message = "Cell assignment not found."
                });

            if (assignment.ReleasedAt != null)
                return BadRequest(new
                {
                    message = "Cannot update a released assignment."
                });

            var oldRemarks = assignment.Remarks;

            assignment.Remarks = remarks;

            await _context.SaveChangesAsync();

            var auditDescription = JsonSerializer.Serialize(new
            {
                oldValues = new
                {
                    remarks = oldRemarks
                },
                newValues = new
                {
                    remarks = assignment.Remarks
                }
            });

            await _auditLogService.LogAsync(
                userID,
                "UPDATE",
                "CellAssignment",
                assignment.AssignmentID,
                auditDescription);

            await transaction.CommitAsync();

            return Ok(
                _mapper.Map<CellAssignmentResponseDto>(assignment));
        }
        catch
        {
            await transaction.RollbackAsync();
            throw;
        }
    }

    // DELETE: api/cellassignments/{id}?reason=Transferred
    [HttpDelete("{id}")]
    public async Task<IActionResult> ReleaseAssignment(
        int id,
        [FromQuery] string? reason = null)
    {
        var userID = await GetActiveUserIDAsync();

        if (userID == null)
            return Unauthorized(new
            {
                message = "Authenticated user is inactive or does not exist."
            });

        reason = NormalizeRemarks(reason);

        if (reason != null && reason.Length > MaxRemarksLength)
            return BadRequest(new
            {
                message = $"Reason cannot exceed {MaxRemarksLength} characters."
            });

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        try
        {
            // Lock this assignment to prevent simultaneous releases.
            var lockedAssignments = await _context.cellassignments
                .FromSqlInterpolated(
                    $"SELECT * FROM cellassignments WHERE AssignmentID = {id} FOR UPDATE")
                .ToListAsync();

            var assignment = lockedAssignments.FirstOrDefault();

            if (assignment == null)
                return NotFound(new
                {
                    message = "Cell assignment not found."
                });

            if (assignment.ReleasedAt != null)
                return Conflict(new
                {
                    message = "This assignment has already been released."
                });

            var oldReleasedAt = assignment.ReleasedAt;

            assignment.ReleasedAt = DateTime.UtcNow;

            await _context.SaveChangesAsync();

            var auditDescription = JsonSerializer.Serialize(new
            {
                oldValues = new
                {
                    releasedAt = oldReleasedAt
                },
                newValues = new
                {
                    releasedAt = assignment.ReleasedAt
                },
                reason
            });

            await _auditLogService.LogAsync(
                userID,
                "RELEASE",
                "CellAssignment",
                assignment.AssignmentID,
                auditDescription);

            await transaction.CommitAsync();

            return Ok(new
            {
                message = "Prisoner successfully released from the cell."
            });
        }
        catch
        {
            await transaction.RollbackAsync();
            throw;
        }
    }
}
