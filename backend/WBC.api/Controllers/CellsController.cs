using AutoMapper;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WBC.api.Data;
using WBC.api.Models.DTOs;
using WBC.api.Models.Entities;
using WBC.api.Services;
using Microsoft.AspNetCore.Authorization;

namespace WBC.api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "Super Admin,Administrator,Personnel")]

public class CellsController : ControllerBase
{
    private readonly WbcDbContext _context;
    private readonly IMapper _mapper;
    private readonly AuditLogService _auditLogService;

    public CellsController(
        WbcDbContext context,
        IMapper mapper,
        AuditLogService auditLogService)
    {
        _context = context;
        _mapper = mapper;
        _auditLogService = auditLogService;
    }

    // GET: api/cells
    [HttpGet]
    public async Task<ActionResult<IEnumerable<CellResponseDto>>> GetCells()
    {
        var cells = await _context.cells
            .AsNoTracking()
            .ToListAsync();

        var result = _mapper.Map<List<CellResponseDto>>(cells);

        return Ok(result);
    }

    // GET: api/cells/{id}
    [HttpGet("{id}")]
    public async Task<ActionResult<CellResponseDto>> GetCellById(int id)
    {
        var cell = await _context.cells
            .AsNoTracking()
            .FirstOrDefaultAsync(c => c.CellID == id);

        if (cell == null)
            return NotFound("Cell not found.");

        var result = _mapper.Map<CellResponseDto>(cell);

        return Ok(result);
    }

    // POST: api/cells
    [HttpPost]
    public async Task<ActionResult<CellResponseDto>> CreateCell(
        CreateCellDto newCell)
    {
        // Validate capacity
        if (newCell.Capacity <= 0)
            return BadRequest("Cell capacity must be greater than zero.");

        // Validate security level
        if (string.IsNullOrWhiteSpace(newCell.SecurityLevel) ||
            !(newCell.SecurityLevel.Equals(
                "Medium", StringComparison.OrdinalIgnoreCase) ||
              newCell.SecurityLevel.Equals(
                "High", StringComparison.OrdinalIgnoreCase)))
        {
            return BadRequest(
                "Cell security level must be Medium or High.");
        }

        var cell = _mapper.Map<cell>(newCell);

        _context.cells.Add(cell);
        await _context.SaveChangesAsync();

        await _auditLogService.LogAsync(
            null,
            "CREATE",
            "Cell",
            cell.CellID,
            $"Created cell {cell.CellNumber}."
        );

        var result = _mapper.Map<CellResponseDto>(cell);

        return CreatedAtAction(
            nameof(GetCellById),
            new { id = cell.CellID },
            result
        );
    }

    // PUT: api/cells/{id}
    [HttpPut("{id}")]
    public async Task<ActionResult<CellResponseDto>> UpdateCell(
        int id,
        UpdateCellDto updatedCell)
    {
        var cell = await _context.cells
            .FirstOrDefaultAsync(c => c.CellID == id);

        if (cell == null)
            return NotFound("Cell not found.");

        // Validate capacity
        if (updatedCell.Capacity <= 0)
            return BadRequest(
                "Cell capacity must be greater than zero.");

        // Validate security level
        if (string.IsNullOrWhiteSpace(updatedCell.SecurityLevel) ||
            !(updatedCell.SecurityLevel.Equals(
                "Medium", StringComparison.OrdinalIgnoreCase) ||
              updatedCell.SecurityLevel.Equals(
                "High", StringComparison.OrdinalIgnoreCase)))
        {
            return BadRequest(
                "Cell security level must be Medium or High.");
        }

        // Check current occupancy
        var currentOccupancy = await _context.cellassignments
            .CountAsync(a =>
                a.CellID == id &&
                a.ReleasedAt == null);

        // Prevent capacity from being reduced below occupancy
        if (updatedCell.Capacity < currentOccupancy)
        {
            return Conflict(
                $"Cannot reduce capacity below current occupancy ({currentOccupancy}).");
        }

        // Prevent changing security level while occupied
        if (!string.Equals(
            cell.SecurityLevel,
            updatedCell.SecurityLevel,
            StringComparison.OrdinalIgnoreCase)
            && currentOccupancy > 0)
        {
            return Conflict(
                "Cannot change the security level of an occupied cell.");
        }

        // Prevent deactivating an occupied cell
        if (updatedCell.Status == "Inactive" &&
            currentOccupancy > 0)
        {
            return Conflict(
                "Cannot deactivate a cell that has active prisoners assigned.");
        }

        _mapper.Map(updatedCell, cell);

        await _context.SaveChangesAsync();

        await _auditLogService.LogAsync(
            null,
            "UPDATE",
            "Cell",
            cell.CellID,
            $"Updated cell {cell.CellNumber}."
        );

        var result = _mapper.Map<CellResponseDto>(cell);

        return Ok(result);
    }

    // DELETE: api/cells/{id}
    [HttpDelete("{id}")]
    public async Task<IActionResult> DeleteCell(int id)
    {
        var cell = await _context.cells
            .FirstOrDefaultAsync(c => c.CellID == id);

        if (cell == null)
            return NotFound("Cell not found.");

        // Check current occupancy
        var currentOccupancy = await _context.cellassignments
            .CountAsync(a =>
                a.CellID == id &&
                a.ReleasedAt == null);

        if (currentOccupancy > 0)
        {
            return Conflict(
                "Cannot deactivate a cell that has active prisoners assigned.");
        }

        if (cell.Status == "Inactive")
            return Conflict("Cell is already inactive.");

        cell.Status = "Inactive";

        await _context.SaveChangesAsync();

        await _auditLogService.LogAsync(
            null,
            "DEACTIVATE",
            "Cell",
            cell.CellID,
            $"Deactivated cell {cell.CellNumber}."
        );

        return Ok("Cell successfully deactivated.");
    }
}
