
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

public class PrisonersController : ControllerBase
{
    private readonly WbcDbContext _context;
    private readonly IMapper _mapper;
    private readonly AuditLogService _auditLogService;

    public PrisonersController(
        WbcDbContext context,
        IMapper mapper,
        AuditLogService auditLogService)
    {
        _context = context;
        _mapper = mapper;
        _auditLogService = auditLogService;
    }

    // GET: api/prisoners
    [HttpGet]
    public async Task<ActionResult<IEnumerable<PrisonerResponseDto>>> GetPrisoners()
    {
        var prisoners = await _context.prisoners
            .AsNoTracking()
            .ToListAsync();

        var result = _mapper.Map<List<PrisonerResponseDto>>(prisoners);

        return Ok(result);
    }

    // GET: api/prisoners/{id}
    [HttpGet("{id}")]
    public async Task<ActionResult<PrisonerResponseDto>> GetPrisonerById(int id)
    {
        var prisoner = await _context.prisoners
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.PrisonerID == id);

        if (prisoner == null)
        {
            return NotFound("Prisoner not found.");
        }

        var result = _mapper.Map<PrisonerResponseDto>(prisoner);

        return Ok(result);
    }

    // POST: api/prisoners
    [HttpPost]
    public async Task<ActionResult<PrisonerResponseDto>> CreatePrisoner(
        CreatePrisonerDto newPrisoner)
    {
        var prisoner = _mapper.Map<prisoner>(newPrisoner);

        _context.prisoners.Add(prisoner);

        await _context.SaveChangesAsync();

        await _auditLogService.LogAsync(
            null,
            "CREATE",
            "Prisoner",
            prisoner.PrisonerID,
            "Created a new prisoner record."
        );

        var result = _mapper.Map<PrisonerResponseDto>(prisoner);

        return CreatedAtAction(
            nameof(GetPrisonerById),
            new { id = prisoner.PrisonerID },
            result
        );
    }

    // PUT: api/prisoners/{id}
    [HttpPut("{id}")]
    public async Task<ActionResult<PrisonerResponseDto>> UpdatePrisoner(
        int id, UpdatePrisonerDto updatedPrisoner)
    {
        var prisoner = await _context.prisoners
            .FirstOrDefaultAsync(p => p.PrisonerID == id);

        if (prisoner == null)
        {
            return NotFound("Prisoner not found.");
        }

        _mapper.Map(updatedPrisoner, prisoner);

        await _context.SaveChangesAsync();

        await _auditLogService.LogAsync(
            null,
            "UPDATE",
            "Prisoner",
            prisoner.PrisonerID,
            "Updated a prisoner record."
        );

        var result = _mapper.Map<PrisonerResponseDto>(prisoner);

        return Ok(result);
    }

    // DELETE: api/prisoners/{id}
    [HttpDelete("{id}")]
    public async Task<IActionResult> DeletePrisoner(int id)
    {
        var prisoner = await _context.prisoners
            .FirstOrDefaultAsync(p => p.PrisonerID == id);

        if (prisoner == null)
        {
            return NotFound("Prisoner not found.");
        }

        // Soft delete: preserve historical records
        prisoner.Status = "Inactive";

        await _context.SaveChangesAsync();

        await _auditLogService.LogAsync(
            null,
            "DEACTIVATE",
            "Prisoner",
            prisoner.PrisonerID,
            "Deactivated a prisoner record."
        );

        return Ok("Prisoner successfully deactivated.");
    }
}
