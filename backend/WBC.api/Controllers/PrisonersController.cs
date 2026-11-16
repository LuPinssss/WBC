
using AutoMapper;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WBC.api.Data;
using WBC.api.Models.DTOs;
using WBC.api.Models.Entities;

[ApiController]
[Route("api/[controller]")]
public class PrisonersController : ControllerBase
{
    private readonly WbcDbContext _context;
    private readonly IMapper _mapper;

    public PrisonersController(WbcDbContext context, IMapper mapper)
    {
        _context = context;
        _mapper = mapper;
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

        return Ok("Prisoner successfully deactivated.");
    }
}
