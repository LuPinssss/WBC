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
using WBC.api.Services.AI;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "Super Admin,Administrator,Personnel")]
public class CellAssignmentsController : ControllerBase
{
    // LOCK ORDER CONTRACT (shared with SeparationRestrictionsController)
    //
    //   1. prisoner row(s)   - several prisoners always in ascending ID order
    //   2. then exactly one secondary row: cell (create), assignment
    //      (update/release) or restriction (restriction create)
    //
    // Every write path acquires locks in this order, and no path acquires
    // a prisoner lock while already holding a secondary lock, so the
    // lock graph cannot contain a cycle. Locking reads must be the first
    // statements of the transaction so later plain SELECTs read a
    // snapshot taken after the locks are held.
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

    private async Task<int?> GetAssignmentPrisonerIDAsync(int assignmentID)
    {
        return await _context.cellassignments
            .AsNoTracking()
            .Where(a => a.AssignmentID == assignmentID)
            .Select(a => (int?)a.PrisonerID)
            .FirstOrDefaultAsync();
    }

    private async Task<prisoner?> LockPrisonerAsync(int prisonerID)
    {
        var rows = await _context.prisoners
            .FromSqlInterpolated(
                $"SELECT * FROM prisoners WHERE PrisonerID = {prisonerID} FOR UPDATE")
            .ToListAsync();

        return rows.FirstOrDefault();
    }

    private async Task<cellassignment?> LockAssignmentAsync(
        int assignmentID,
        int expectedPrisonerID)
    {
        var rows = await _context.cellassignments
            .FromSqlInterpolated(
                $"SELECT * FROM cellassignments WHERE AssignmentID = {assignmentID} FOR UPDATE")
            .ToListAsync();

        var row = rows.FirstOrDefault();

        return row != null && row.PrisonerID == expectedPrisonerID
            ? row
            : null;
    }

    private async Task<ActionResult> DenyAsync(
        IDbContextTransaction transaction,
        int userID,
        int prisonerID,
        int cellID,
        string reason,
        ActionResult response)
    {
        await transaction.RollbackAsync();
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
            var lockedPrisoners = await _context.prisoners
                .FromSqlInterpolated(
                    $"SELECT * FROM prisoners WHERE PrisonerID = {newAssignment.PrisonerID} FOR UPDATE")
                .ToListAsync();

            var prisoner = lockedPrisoners.FirstOrDefault();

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

            var normPrisonerSec = CellEligibilityAndFallbackService.NormalizeSecurity(
                prisoner.SecurityClassification);
            var normCellSec = CellEligibilityAndFallbackService.NormalizeSecurity(
                cell.SecurityLevel);

            if (!string.Equals(
                normPrisonerSec,
                normCellSec,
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

            var designatedGender = CellEligibilityAndFallbackService.ParseCellGender(cell.CellType);
            if (designatedGender != null &&
                !string.Equals(
                    CellEligibilityAndFallbackService.NormalizeGender(prisoner.Gender),
                    CellEligibilityAndFallbackService.NormalizeGender(designatedGender),
                    StringComparison.OrdinalIgnoreCase))
                return await DenyAsync(
                    transaction,
                    userID,
                    newAssignment.PrisonerID,
                    newAssignment.CellID,
                    $"Cell is designated for {designatedGender} prisoners.",
                    Conflict(new
                    {
                        message = $"Cannot assign: cell is designated for {designatedGender} prisoners."
                    }));

            var occupantGenders = await _context.prisoners
                .AsNoTracking()
                .Where(p => occupantIDs.Contains(p.PrisonerID))
                .Select(p => p.Gender)
                .ToListAsync();

            if (CellEligibilityAndFallbackService.HasGenderConflict(
                    prisoner.Gender,
                    occupantGenders))
                return await DenyAsync(
                    transaction,
                    userID,
                    newAssignment.PrisonerID,
                    newAssignment.CellID,
                    "Gender mismatch with current occupants of the cell.",
                    Conflict(new
                    {
                        message = "Cannot assign: male and female prisoners cannot share a cell."
                    }));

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

            var assignment = _mapper.Map<cellassignment>(
                newAssignment);

            assignment.AssignedByUserID = userID;
            assignment.AssignedAt = DateTime.UtcNow;

            _context.cellassignments.Add(assignment);

            await _context.SaveChangesAsync();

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
        catch (DbUpdateException ex)
            when (ex.InnerException is MySqlException triggerException &&
                  triggerException.Number == 1644)
        {
            // Raised by the gender_cell_constraint.sql triggers (SIGNAL SQLSTATE '45000').
            await transaction.RollbackAsync();

            return Conflict(new
            {
                message = triggerException.Message
            });
        }
        catch
        {
            await transaction.RollbackAsync();
            throw;
        }
    }

    // POST: api/cellassignments/transfer
    [HttpPost("transfer")]
    public async Task<ActionResult<CellAssignmentResponseDto>>
        TransferAssignment(TransferCellAssignmentDto transferDto)
    {
        var userID = await GetActiveUserIDAsync();

        if (userID == null)
            return Unauthorized(new
            {
                message = "Authenticated user is inactive or does not exist."
            });

        if (transferDto.PrisonerID <= 0 || transferDto.TargetCellID <= 0)
            return BadRequest(new
            {
                message = "PrisonerID and TargetCellID are required."
            });

        var remarks = NormalizeRemarks(transferDto.Remarks);

        if (remarks != null && remarks.Length > MaxRemarksLength)
            return BadRequest(new
            {
                message = $"Remarks cannot exceed {MaxRemarksLength} characters."
            });

        var actorUserID = userID.Value;

        var currentAssignmentID = await _context.cellassignments
            .AsNoTracking()
            .Where(a =>
                a.PrisonerID == transferDto.PrisonerID &&
                a.ReleasedAt == null)
            .Select(a => (int?)a.AssignmentID)
            .FirstOrDefaultAsync();

        if (currentAssignmentID == null)
            return BadRequest(new
            {
                message = "Prisoner does not currently have an active cell assignment."
            });

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        try
        {
            var lockedPrisoners = await _context.prisoners
                .FromSqlInterpolated(
                    $"SELECT * FROM prisoners WHERE PrisonerID = {transferDto.PrisonerID} FOR UPDATE")
                .ToListAsync();

            var prisoner = lockedPrisoners.FirstOrDefault();

            if (prisoner == null)
                return await DenyAsync(
                    transaction,
                    actorUserID,
                    transferDto.PrisonerID,
                    transferDto.TargetCellID,
                    "Prisoner does not exist.",
                    BadRequest(new { message = "Prisoner does not exist." }));

            if (!string.Equals(
                    prisoner.Status?.Trim(),
                    "Active",
                    StringComparison.OrdinalIgnoreCase))
                return await DenyAsync(
                    transaction,
                    actorUserID,
                    transferDto.PrisonerID,
                    transferDto.TargetCellID,
                    "Prisoner is not active.",
                    BadRequest(new { message = "Cannot transfer an inactive prisoner." }));

            var currentAssignment = await LockAssignmentAsync(
                currentAssignmentID.Value,
                transferDto.PrisonerID);

            if (currentAssignment == null || currentAssignment.ReleasedAt != null)
                return await DenyAsync(
                    transaction,
                    actorUserID,
                    transferDto.PrisonerID,
                    transferDto.TargetCellID,
                    "Assignment changed during transfer.",
                    Conflict(new
                    {
                        message = "The prisoner's assignment changed. Please refresh and try again."
                    }));

            if (currentAssignment.CellID == transferDto.TargetCellID)
                return await DenyAsync(
                    transaction,
                    actorUserID,
                    transferDto.PrisonerID,
                    transferDto.TargetCellID,
                    "Target cell is the same as the prisoner's current cell.",
                    BadRequest(new
                    {
                        message = "Prisoner is already assigned to the selected target cell."
                    }));

            var targetCellRows = await _context.cells
                .FromSqlInterpolated(
                    $"SELECT * FROM cells WHERE CellID = {transferDto.TargetCellID} FOR UPDATE")
                .ToListAsync();

            var targetCell = targetCellRows.FirstOrDefault();

            if (targetCell == null)
                return await DenyAsync(
                    transaction,
                    actorUserID,
                    transferDto.PrisonerID,
                    transferDto.TargetCellID,
                    "Target cell does not exist.",
                    BadRequest(new { message = "Target cell does not exist." }));

            if (UnassignableCellStatuses.Contains(
                    targetCell.Status?.Trim(),
                    StringComparer.OrdinalIgnoreCase))
            {
                var msg = $"Cannot transfer prisoners to a cell with status '{targetCell.Status}'.";
                return await DenyAsync(
                    transaction,
                    actorUserID,
                    transferDto.PrisonerID,
                    transferDto.TargetCellID,
                    msg,
                    BadRequest(new { message = msg }));
            }

            if (string.IsNullOrWhiteSpace(prisoner.SecurityClassification) ||
                string.IsNullOrWhiteSpace(targetCell.SecurityLevel))
                return await DenyAsync(
                    transaction,
                    actorUserID,
                    transferDto.PrisonerID,
                    transferDto.TargetCellID,
                    "Missing security classification or cell security level.",
                    BadRequest(new
                    {
                        message = "Prisoner classification and cell security level must be specified."
                    }));

            var normPrisonerSec = CellEligibilityAndFallbackService.NormalizeSecurity(
                prisoner.SecurityClassification);
            var normTargetSec = CellEligibilityAndFallbackService.NormalizeSecurity(
                targetCell.SecurityLevel);

            if (!string.Equals(
                    normPrisonerSec,
                    normTargetSec,
                    StringComparison.OrdinalIgnoreCase))
                return await DenyAsync(
                    transaction,
                    actorUserID,
                    transferDto.PrisonerID,
                    transferDto.TargetCellID,
                    "Security classification does not match target cell security level.",
                    Conflict(new
                    {
                        message = "Prisoner security classification does not match the target cell security level."
                    }));

            var targetOccupantIDs = await _context.cellassignments
                .Where(a =>
                    a.CellID == transferDto.TargetCellID &&
                    a.ReleasedAt == null &&
                    a.PrisonerID != transferDto.PrisonerID)
                .Select(a => a.PrisonerID)
                .ToListAsync();

            if (targetCell.Capacity <= 0 || targetOccupantIDs.Count >= targetCell.Capacity)
                return await DenyAsync(
                    transaction,
                    actorUserID,
                    transferDto.PrisonerID,
                    transferDto.TargetCellID,
                    "Target cell is at maximum capacity.",
                    Conflict(new
                    {
                        message = "Target cell has reached its maximum capacity."
                    }));

            var targetDesignatedGender = CellEligibilityAndFallbackService.ParseCellGender(targetCell.CellType);
            if (targetDesignatedGender != null &&
                !string.Equals(
                    CellEligibilityAndFallbackService.NormalizeGender(prisoner.Gender),
                    CellEligibilityAndFallbackService.NormalizeGender(targetDesignatedGender),
                    StringComparison.OrdinalIgnoreCase))
                return await DenyAsync(
                    transaction,
                    actorUserID,
                    transferDto.PrisonerID,
                    transferDto.TargetCellID,
                    $"Target cell is designated for {targetDesignatedGender} prisoners.",
                    Conflict(new
                    {
                        message = $"Cannot transfer: target cell is designated for {targetDesignatedGender} prisoners."
                    }));

            var targetOccupantGenders = await _context.prisoners
                .AsNoTracking()
                .Where(p => targetOccupantIDs.Contains(p.PrisonerID))
                .Select(p => p.Gender)
                .ToListAsync();

            if (CellEligibilityAndFallbackService.HasGenderConflict(
                    prisoner.Gender,
                    targetOccupantGenders))
                return await DenyAsync(
                    transaction,
                    actorUserID,
                    transferDto.PrisonerID,
                    transferDto.TargetCellID,
                    "Gender mismatch with current occupants of the target cell.",
                    Conflict(new
                    {
                        message = "Cannot transfer: male and female prisoners cannot share a cell."
                    }));

            var hasRestrictionConflict = await _context.separationrestrictions
                .AnyAsync(r =>
                    r.IsActive == true &&
                    (
                        (r.PrisonerID1 == transferDto.PrisonerID &&
                         targetOccupantIDs.Contains(r.PrisonerID2))
                        ||
                        (r.PrisonerID2 == transferDto.PrisonerID &&
                         targetOccupantIDs.Contains(r.PrisonerID1))
                    ));

            if (hasRestrictionConflict)
                return await DenyAsync(
                    transaction,
                    actorUserID,
                    transferDto.PrisonerID,
                    transferDto.TargetCellID,
                    "Active separation restriction with a current occupant of the target cell.",
                    Conflict(new
                    {
                        message = "Cannot transfer: prisoner has an active separation restriction with an occupant of the target cell."
                    }));

            var now = DateTime.UtcNow;
            var previousCellID = currentAssignment.CellID;
            var previousAssignmentID = currentAssignment.AssignmentID;

            currentAssignment.ReleasedAt = now;
            await _context.SaveChangesAsync();

            var transferRemarks = string.IsNullOrWhiteSpace(remarks)
                ? $"Transferred from Cell #{previousCellID} to Cell #{transferDto.TargetCellID}"
                : remarks.StartsWith("Transfer", StringComparison.OrdinalIgnoreCase)
                    ? remarks
                    : $"Transfer: {remarks} (from Cell #{previousCellID})";

            var newAssignment = new cellassignment
            {
                PrisonerID = transferDto.PrisonerID,
                CellID = transferDto.TargetCellID,
                AssignedByUserID = actorUserID,
                AssignedAt = now,
                ReleasedAt = null,
                Remarks = transferRemarks.Length > MaxRemarksLength
                    ? transferRemarks[..MaxRemarksLength]
                    : transferRemarks
            };

            _context.cellassignments.Add(newAssignment);
            await _context.SaveChangesAsync();

            var auditDescription = JsonSerializer.Serialize(new
            {
                oldValues = new
                {
                    assignmentID = previousAssignmentID,
                    cellID = previousCellID,
                    releasedAt = now
                },
                newValues = new
                {
                    newAssignment.AssignmentID,
                    newAssignment.PrisonerID,
                    newAssignment.CellID,
                    newAssignment.AssignedByUserID,
                    newAssignment.AssignedAt,
                    newAssignment.Remarks
                }
            });

            await _auditLogService.LogAsync(
                actorUserID,
                "TRANSFER",
                "CellAssignment",
                newAssignment.AssignmentID,
                auditDescription);

            await transaction.CommitAsync();

            return CreatedAtAction(
                nameof(GetAssignmentById),
                new { id = newAssignment.AssignmentID },
                _mapper.Map<CellAssignmentResponseDto>(newAssignment));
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
        catch (DbUpdateException ex)
            when (ex.InnerException is MySqlException triggerException &&
                  triggerException.Number == 1644)
        {
            // Raised by the gender_cell_constraint.sql triggers (SIGNAL SQLSTATE '45000').
            await transaction.RollbackAsync();

            return Conflict(new
            {
                message = triggerException.Message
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

        var prisonerID = await GetAssignmentPrisonerIDAsync(id);

        if (prisonerID == null)
            return NotFound(new
            {
                message = "Cell assignment not found."
            });

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        try
        {
            var lockedPrisoner = await LockPrisonerAsync(prisonerID.Value);

            if (lockedPrisoner == null)
            {
                await transaction.RollbackAsync();

                return StatusCode(
                    StatusCodes.Status500InternalServerError,
                    new
                    {
                        message = "The prisoner record for this assignment could not be found."
                    });
            }

            var assignment = await LockAssignmentAsync(
                id,
                prisonerID.Value);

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

        var prisonerID = await GetAssignmentPrisonerIDAsync(id);

        if (prisonerID == null)
            return NotFound(new
            {
                message = "Cell assignment not found."
            });

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        try
        {
            var lockedPrisoner = await LockPrisonerAsync(prisonerID.Value);

            if (lockedPrisoner == null)
            {
                await transaction.RollbackAsync();

                return StatusCode(
                    StatusCodes.Status500InternalServerError,
                    new
                    {
                        message = "The prisoner record for this assignment could not be found."
                    });
            }

            var assignment = await LockAssignmentAsync(
                id,
                prisonerID.Value);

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

    // GET: api/cellassignments/recommendations/status
    // Super Admin AI console: is Gemini configured, which model, is MongoDB reachable.
    [Authorize(Roles = "Super Admin,Administrator")]
    [HttpGet("recommendations/status")]
    public async Task<IActionResult> GetRecommendationStatus(
        [FromServices] GeminiCellRankerService gemini,
        [FromServices] MongoAiRepository mongo,
        CancellationToken ct)
    {
        var mongoReachable = mongo.IsConfigured && await mongo.PingAsync(ct);
        return Ok(new
        {
            geminiConfigured = gemini.IsConfigured,
            geminiModel = gemini.ModelName,
            mongoConfigured = mongo.IsConfigured,
            mongoReachable,
            mode = gemini.IsConfigured ? "Gemini with rule-based fallback" : "Rule-based only (no Gemini key)",
            checkedAtUtc = DateTime.UtcNow
        });
    }

    // GET: api/cellassignments/recommendations/history?limit=50
    // Recent AI recommendation runs and what staff did with them (from MongoDB wbc_ai_db).
    [Authorize(Roles = "Super Admin,Administrator")]
    [HttpGet("recommendations/history")]
    public async Task<IActionResult> GetRecommendationHistory(
        [FromServices] MongoAiRepository mongo,
        CancellationToken ct,
        [FromQuery] int limit = 50)
    {
        var items = await mongo.TryGetRecentRecommendationsAsync(limit, ct);
        if (items == null)
        {
            return Ok(new
            {
                available = false,
                message = mongo.IsConfigured
                    ? "MongoDB (wbc_ai_db) is not reachable right now."
                    : "MongoDB is not configured (MongoDb:ConnectionString), so recommendation history is not stored.",
                items = Array.Empty<AiRecommendationLogItem>(),
                summary = (object?)null
            });
        }

        var decided = items.Where(i => i.Outcome != null).ToList();
        return Ok(new
        {
            available = true,
            message = (string?)null,
            items,
            summary = new
            {
                total = items.Count,
                bySource = items.GroupBy(i => i.Source).ToDictionary(g => g.Key, g => g.Count()),
                decided = decided.Count,
                accepted = decided.Count(i => i.Outcome == "Accepted"),
                overridden = decided.Count(i => i.Outcome == "Overridden"),
                rejected = decided.Count(i => i.Outcome == "Rejected")
            }
        });
    }

    [HttpGet("recommendations")]
    public async Task<ActionResult<CellRecommendationResponse>> GetRecommendations(
        [FromQuery] int prisonerId,
        [FromServices] CellEligibilityAndFallbackService eligibility,
        [FromServices] GeminiCellRankerService gemini,
        [FromServices] MongoAiRepository mongo,
        CancellationToken ct)
    {
        if (prisonerId <= 0)
            return BadRequest(new { message = "Valid prisonerId is required." });

        var (ok, error, isTransfer, prisonerFact, candidates) = await eligibility.LoadEligibleAsync(prisonerId, ct);
        if (!ok || prisonerFact == null)
            return BadRequest(new { message = error ?? "Prisoner is not eligible for assignment." });

        var recommendationId = $"REC-{Guid.NewGuid():N}"[..16];

        if (candidates.Count == 0)
        {
            var emptyResp = new CellRecommendationResponse(
                recommendationId, prisonerId, "RuleFallback", "No eligible cells available.", new());
            await mongo.TryLogRecommendationAsync(recommendationId, "RuleFallback", "No eligible cells available.", prisonerFact, 0, new(), ct);
            return Ok(emptyResp);
        }

        var fingerprint = System.Security.Cryptography.SHA256.HashData(
            System.Text.Encoding.UTF8.GetBytes(
                System.Text.Json.JsonSerializer.Serialize(new { isTransfer, prisonerFact, candidates })));
        var cacheKey = Convert.ToHexString(fingerprint);

        var cached = await mongo.TryGetCachedAsync(cacheKey, ct);
        if (cached != null && cached.Count > 0)
        {
            var cacheResp = new CellRecommendationResponse(recommendationId, prisonerId, "Cache", null, cached);
            await mongo.TryLogRecommendationAsync(recommendationId, "Cache", null, prisonerFact, candidates.Count, cached, ct);
            return Ok(cacheResp);
        }

        var (aiOk, aiErr, aiRanked) = await gemini.RankAsync(prisonerFact, candidates, isTransfer, ct);
        if (aiOk && aiRanked != null && aiRanked.Count > 0)
        {
            await mongo.TrySetCacheAsync(cacheKey, aiRanked, ct);
            await mongo.TryLogRecommendationAsync(recommendationId, "Gemini", null, prisonerFact, candidates.Count, aiRanked, ct);
            return Ok(new CellRecommendationResponse(recommendationId, prisonerId, "Gemini", null, aiRanked));
        }

        var fallbackRanked = eligibility.RankByRules(prisonerFact, candidates);
        await mongo.TryLogRecommendationAsync(recommendationId, "RuleFallback", aiErr ?? "Gemini fallback", prisonerFact, candidates.Count, fallbackRanked, ct);
        return Ok(new CellRecommendationResponse(recommendationId, prisonerId, "RuleFallback", aiErr, fallbackRanked));
    }

    private static readonly string[] AllowedRecommendationOutcomes = { "Accepted", "Overridden", "Rejected" };

    [HttpPost("recommendations/outcome")]
    public async Task<IActionResult> RecordRecommendationOutcome(
        [FromBody] RecordRecommendationOutcomeRequest req,
        [FromServices] MongoAiRepository mongo,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.RecommendationId) || string.IsNullOrWhiteSpace(req.Outcome))
            return BadRequest(new { message = "RecommendationId and Outcome are required." });

        var outcome = AllowedRecommendationOutcomes.FirstOrDefault(o =>
            string.Equals(o, req.Outcome.Trim(), StringComparison.OrdinalIgnoreCase));
        if (outcome == null)
            return BadRequest(new { message = "Outcome must be Accepted, Overridden or Rejected." });

        if (req.Notes != null && req.Notes.Length > 500)
            return BadRequest(new { message = "Notes cannot exceed 500 characters." });

        req = req with { Outcome = outcome, RecommendationId = req.RecommendationId.Trim() };

        var userId = await GetActiveUserIDAsync();
        await mongo.TryRecordOutcomeAsync(req, userId, ct);
        return Ok(new { message = "Outcome recorded." });
    }
}