
using AutoMapper;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using MySqlConnector;
using System.Security.Claims;
using WBC.api.Data;
using WBC.api.Models.DTOs;
using WBC.api.Models.Entities;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "Super Admin,Administrator,Personnel")]

public class CellAssignmentsController : ControllerBase
{
    private readonly WbcDbContext _context;
    private readonly IMapper _mapper;

    public CellAssignmentsController(
        WbcDbContext context,
        IMapper mapper)
    {
        _context = context;
        _mapper = mapper;
    }

    // GET: api/cellassignments
    [HttpGet]
    public async Task<ActionResult<IEnumerable<CellAssignmentResponseDto>>>
        GetAssignments()
    {
        var assignments = await _context.cellassignments
            .AsNoTracking()
            .ToListAsync();

        var result = _mapper.Map<List<CellAssignmentResponseDto>>(
            assignments);

        return Ok(result);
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
            return NotFound("Cell assignment not found.");

        var result = _mapper.Map<CellAssignmentResponseDto>(assignment);

        return Ok(result);
    }

    // POST: api/cellassignments
    [HttpPost]
    public async Task<ActionResult<CellAssignmentResponseDto>>
        CreateAssignment(CreateCellAssignmentDto newAssignment)
    {
        // Get authenticated user ID from JWT
        var userIDClaim = User.FindFirstValue(
            ClaimTypes.NameIdentifier);

        if (!int.TryParse(userIDClaim, out var assignedByUserID))
            return Unauthorized("Invalid authenticated user.");

        // Validate authenticated user
        var assigningUser = await _context.users
            .FirstOrDefaultAsync(u =>
                u.UserID == assignedByUserID &&
                u.IsActive == true);

        if (assigningUser == null)
            return Unauthorized(
                "Authenticated user is inactive or does not exist.");

        // Begin database transaction
        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        try
        {
            // Lock the selected cell until transaction completes.
            // Other assignment requests targeting this cell must wait.
            var cell = await _context.cells
                .FromSqlInterpolated(
                    $"SELECT * FROM cells WHERE CellID = {newAssignment.CellID} FOR UPDATE")
                .FirstOrDefaultAsync();

            if (cell == null)
                return BadRequest("Cell does not exist.");

            if (cell.Status == "Inactive")
                return BadRequest(
                    "Cannot assign prisoners to an inactive cell.");

            // Validate prisoner
            var prisoner = await _context.prisoners
                .FirstOrDefaultAsync(p =>
                    p.PrisonerID == newAssignment.PrisonerID);

            if (prisoner == null)
                return BadRequest("Prisoner does not exist.");

            if (prisoner.Status != "Active")
                return BadRequest(
                    "Cannot assign an inactive prisoner.");

            // Check existing active assignment
            var hasActiveAssignment = await _context.cellassignments
                .AnyAsync(a =>
                    a.PrisonerID == newAssignment.PrisonerID &&
                    a.ReleasedAt == null);

            if (hasActiveAssignment)
                return Conflict(
                    "Prisoner already has an active cell assignment.");

            // Validate security-level compatibility
            if (string.IsNullOrWhiteSpace(
                    prisoner.SecurityClassification) ||
                string.IsNullOrWhiteSpace(cell.SecurityLevel))
            {
                return BadRequest(
                    "Prisoner classification and cell security level must be specified.");
            }

            if (!string.Equals(
                prisoner.SecurityClassification.Trim(),
                cell.SecurityLevel.Trim(),
                StringComparison.OrdinalIgnoreCase))
            {
                return Conflict(
                    "Prisoner security classification does not match the cell security level.");
            }

            // Check cell capacity while the cell is locked
            var currentOccupancy = await _context.cellassignments
                .CountAsync(a =>
                    a.CellID == newAssignment.CellID &&
                    a.ReleasedAt == null);

            if (currentOccupancy >= cell.Capacity)
                return Conflict(
                    "Cell has reached its maximum capacity.");

            // Get current occupants
            var occupantIDs = await _context.cellassignments
                .Where(a =>
                    a.CellID == newAssignment.CellID &&
                    a.ReleasedAt == null)
                .Select(a => a.PrisonerID)
                .ToListAsync();

            // Check active separation restrictions
            var hasRestriction = await _context.separationrestrictions
                .AnyAsync(r =>
                    r.IsActive == true &&
                    (
                        (r.PrisonerID1 == newAssignment.PrisonerID &&
                         occupantIDs.Contains(r.PrisonerID2))
                        ||
                        (r.PrisonerID2 == newAssignment.PrisonerID &&
                         occupantIDs.Contains(r.PrisonerID1))
                    ));

            if (hasRestriction)
                return Conflict(
                    "Prisoner has an active separation restriction " +
                    "with an occupant of this cell.");

            // Create assignment
            var assignment = _mapper.Map<cellassignment>(
                newAssignment);

            assignment.AssignedByUserID = assignedByUserID;
            assignment.AssignedAt = DateTime.UtcNow;

            _context.cellassignments.Add(assignment);

            await _context.SaveChangesAsync();

            // Commit only after successful insertion
            await transaction.CommitAsync();

            var result = _mapper.Map<CellAssignmentResponseDto>(
                assignment);

            return CreatedAtAction(
                nameof(GetAssignmentById),
                new { id = assignment.AssignmentID },
                result);
        }
        catch (DbUpdateException ex)
            when (ex.InnerException is MySqlException mysqlException &&
                  mysqlException.Number == 1062)
        {
            await transaction.RollbackAsync();

            return Conflict(
                "A conflicting assignment already exists. " +
                "Please refresh and try again.");
        }
    }

    // PUT: api/cellassignments/{id}
    [HttpPut("{id}")]
    public async Task<ActionResult<CellAssignmentResponseDto>>
        UpdateAssignment(
            int id,
            UpdateCellAssignmentDto updatedAssignment)
    {
        var assignment = await _context.cellassignments
            .FirstOrDefaultAsync(a => a.AssignmentID == id);

        if (assignment == null)
            return NotFound("Cell assignment not found.");

        if (assignment.ReleasedAt != null)
            return BadRequest(
                "Cannot update a released assignment.");

        // Only remarks can be updated
        assignment.Remarks = updatedAssignment.Remarks;

        await _context.SaveChangesAsync();

        var result = _mapper.Map<CellAssignmentResponseDto>(
            assignment);

        return Ok(result);
    }

    // DELETE: api/cellassignments/{id}
    // Release prisoner from the assigned cell
    [HttpDelete("{id}")]
    public async Task<IActionResult> ReleaseAssignment(int id)
    {
        var assignment = await _context.cellassignments
            .FirstOrDefaultAsync(a => a.AssignmentID == id);

        if (assignment == null)
            return NotFound("Cell assignment not found.");

        if (assignment.ReleasedAt != null)
            return Conflict(
                "This assignment has already been released.");

        assignment.ReleasedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();

        return Ok(
            "Prisoner successfully released from the cell.");
    }
}
