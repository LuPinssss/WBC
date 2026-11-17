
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
