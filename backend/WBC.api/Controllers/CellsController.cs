using AutoMapper;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WBC.api.Data;
using WBC.api.Models.DTOs;
using WBC.api.Models.Entities;
using WBC.api.Services;
using WBC.api.Services.AI;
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

        var occupantGenderByCell = await _context.cellassignments
            .AsNoTracking()
            .Where(a => a.ReleasedAt == null)
            .Join(
                _context.prisoners.AsNoTracking(),
                a => a.PrisonerID,
                p => p.PrisonerID,
                (a, p) => new { a.CellID, p.Gender })
            .ToListAsync();

        var inferredGenderLookup = occupantGenderByCell
            .GroupBy(x => x.CellID)
            .ToDictionary(
                g => g.Key,
                g => CellEligibilityAndFallbackService.NormalizeDesignatedGender(
                    g.Select(x => x.Gender).FirstOrDefault(v => !string.IsNullOrWhiteSpace(v))));

        var result = _mapper.Map<List<CellResponseDto>>(cells);
        foreach (var dto in result)
        {
            dto.Gender = CellEligibilityAndFallbackService.ParseCellGender(dto.CellType)
                ?? (inferredGenderLookup.TryGetValue(dto.CellID, out var inferred) ? inferred : null);
        }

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
        var parsedGender = CellEligibilityAndFallbackService.ParseCellGender(cell.CellType);
        if (parsedGender == null)
        {
            var occupantGender = await _context.cellassignments
                .AsNoTracking()
                .Where(a => a.CellID == id && a.ReleasedAt == null)
                .Join(
                    _context.prisoners.AsNoTracking(),
                    a => a.PrisonerID,
                    p => p.PrisonerID,
                    (a, p) => p.Gender)
                .FirstOrDefaultAsync();

            parsedGender = CellEligibilityAndFallbackService.NormalizeDesignatedGender(occupantGender);
        }

        result.Gender = parsedGender;

        return Ok(result);
    }

    // POST: api/cells
    [HttpPost]
    public async Task<ActionResult<CellResponseDto>> CreateCell(
        CreateCellDto newCell)
    {
        if (string.IsNullOrWhiteSpace(newCell.CellNumber))
            return BadRequest("Cell number is required.");

        if (newCell.Capacity <= 0)
            return BadRequest("Cell capacity must be greater than zero.");

        if (string.IsNullOrWhiteSpace(newCell.SecurityLevel) ||
            !(newCell.SecurityLevel.Equals(
                "Medium", StringComparison.OrdinalIgnoreCase) ||
              newCell.SecurityLevel.Equals(
                "High", StringComparison.OrdinalIgnoreCase)))
        {
            return BadRequest(
                "Cell security level must be Medium or High.");
        }

        string? normalizedGender = null;
        if (!string.IsNullOrWhiteSpace(newCell.Gender))
        {
            normalizedGender = CellEligibilityAndFallbackService.NormalizeDesignatedGender(newCell.Gender);
            if (normalizedGender == null)
            {
                return BadRequest("Cell gender designation must be Male or Female.");
            }
        }

        var normalizedCellNumber = newCell.CellNumber.Trim();
        var normalizedBuilding = string.IsNullOrWhiteSpace(newCell.Building)
            ? "Main Building"
            : newCell.Building.Trim();
        var normalizedBlock = string.IsNullOrWhiteSpace(newCell.Block)
            ? null
            : newCell.Block.Trim();

        var duplicateExists = await _context.cells.AnyAsync(c =>
            c.CellNumber == normalizedCellNumber &&
            (c.Building ?? "Main Building") == normalizedBuilding &&
            c.Block == normalizedBlock);

        if (duplicateExists)
        {
            return Conflict(
                $"Cell number '{normalizedCellNumber}' already exists in {normalizedBuilding}" +
                (normalizedBlock != null ? $" ({normalizedBlock})." : "."));
        }

        var cell = _mapper.Map<cell>(newCell);
        cell.CellNumber = normalizedCellNumber;
        cell.Building = normalizedBuilding;
        cell.Block = normalizedBlock;
        cell.CellType = CellEligibilityAndFallbackService.ApplyCellGenderToCellType(
            newCell.CellType,
            normalizedGender);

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
        result.Gender = CellEligibilityAndFallbackService.ParseCellGender(cell.CellType);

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

        if (string.IsNullOrWhiteSpace(updatedCell.CellNumber))
            return BadRequest("Cell number is required.");

        if (updatedCell.Capacity <= 0)
            return BadRequest(
                "Cell capacity must be greater than zero.");

        if (string.IsNullOrWhiteSpace(updatedCell.SecurityLevel) ||
            !(updatedCell.SecurityLevel.Equals(
                "Medium", StringComparison.OrdinalIgnoreCase) ||
              updatedCell.SecurityLevel.Equals(
                "High", StringComparison.OrdinalIgnoreCase)))
        {
            return BadRequest(
                "Cell security level must be Medium or High.");
        }

        string? requestedGender = null;
        if (!string.IsNullOrWhiteSpace(updatedCell.Gender))
        {
            requestedGender = CellEligibilityAndFallbackService.NormalizeDesignatedGender(updatedCell.Gender);
            if (requestedGender == null)
            {
                return BadRequest("Cell gender designation must be Male or Female.");
            }
        }

        var normalizedCellNumber = updatedCell.CellNumber.Trim();
        var normalizedBuilding = string.IsNullOrWhiteSpace(updatedCell.Building)
            ? "Main Building"
            : updatedCell.Building.Trim();
        var normalizedBlock = string.IsNullOrWhiteSpace(updatedCell.Block)
            ? null
            : updatedCell.Block.Trim();

        var duplicateExists = await _context.cells.AnyAsync(c =>
            c.CellID != id &&
            c.CellNumber == normalizedCellNumber &&
            (c.Building ?? "Main Building") == normalizedBuilding &&
            c.Block == normalizedBlock);

        if (duplicateExists)
        {
            return Conflict(
                $"Cell number '{normalizedCellNumber}' already exists in {normalizedBuilding}" +
                (normalizedBlock != null ? $" ({normalizedBlock})." : "."));
        }

        var currentOccupancy = await _context.cellassignments
            .CountAsync(a =>
                a.CellID == id &&
                a.ReleasedAt == null);

        if (updatedCell.Capacity < currentOccupancy)
        {
            return Conflict(
                $"Cannot reduce capacity below current occupancy ({currentOccupancy}).");
        }

        if (!string.Equals(
            cell.SecurityLevel,
            updatedCell.SecurityLevel,
            StringComparison.OrdinalIgnoreCase)
            && currentOccupancy > 0)
        {
            return Conflict(
                "Cannot change the security level of an occupied cell.");
        }

        var existingCellType = cell.CellType;
        var existingGender = CellEligibilityAndFallbackService.ParseCellGender(existingCellType);
        if (existingGender == null && currentOccupancy > 0)
        {
            var occupantGender = await _context.cellassignments
                .AsNoTracking()
                .Where(a => a.CellID == id && a.ReleasedAt == null)
                .Join(
                    _context.prisoners.AsNoTracking(),
                    a => a.PrisonerID,
                    p => p.PrisonerID,
                    (a, p) => p.Gender)
                .FirstOrDefaultAsync();

            existingGender = CellEligibilityAndFallbackService.NormalizeDesignatedGender(occupantGender);
        }

        if (requestedGender != null &&
            existingGender != null &&
            !string.Equals(existingGender, requestedGender, StringComparison.OrdinalIgnoreCase) &&
            currentOccupancy > 0)
        {
            return Conflict(
                "Cannot change the gender designation of an occupied cell.");
        }

        if (updatedCell.Status == "Inactive" &&
            currentOccupancy > 0)
        {
            return Conflict(
                "Cannot deactivate a cell that has active prisoners assigned.");
        }

        _mapper.Map(updatedCell, cell);
        cell.CellNumber = normalizedCellNumber;
        cell.Building = normalizedBuilding;
        cell.Block = normalizedBlock;

        var resolvedGender = requestedGender ?? existingGender;
        var baseCellType = updatedCell.CellType ?? existingCellType;
        cell.CellType = CellEligibilityAndFallbackService.ApplyCellGenderToCellType(
            baseCellType,
            resolvedGender);

        await _context.SaveChangesAsync();

        await _auditLogService.LogAsync(
            null,
            "UPDATE",
            "Cell",
            cell.CellID,
            $"Updated cell {cell.CellNumber}."
        );

        var result = _mapper.Map<CellResponseDto>(cell);
        result.Gender = CellEligibilityAndFallbackService.ParseCellGender(cell.CellType) ?? resolvedGender;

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