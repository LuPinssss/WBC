
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WBC.api.Data;
using WBC.api.Models.DTOs;

[ApiController]
[Route("api/[controller]")]
public class PrisonersController : ControllerBase
{
    private readonly WbcDbContext _context;
    public PrisonersController(WbcDbContext context)
    {
        _context = context;
    }

    // GET: api/prisoners
[HttpGet]
public async Task<ActionResult<IEnumerable<PrisonerResponseDto>>> GetPrisoners()
{
    var prisoners = await _context.prisoners
        .AsNoTracking()
        .Select(p => new PrisonerResponseDto
        {
            PrisonerID = p.PrisonerID,
            FirstName = p.FirstName,
            LastName = p.LastName,
            DateOfBirth = p.DateOfBirth,
            Gender = p.Gender,
            LegalStatus = p.LegalStatus,
            PrisonerCategory = p.PrisonerCategory,
            SecurityClassification = p.SecurityClassification,
            AdmissionDate = p.AdmissionDate,
            Status = p.Status
        })
        .ToListAsync();

    return Ok(prisoners);
}

    // GET: api/prisoners/{id}
    [HttpGet("{id}")]
    public async Task<ActionResult<PrisonerResponseDto>> GetPrisonerById(int id)
    {
        var prisoner = await _context.prisoners
            .AsNoTracking()
            .Where(p => p.PrisonerID == id)
            .Select(p => new PrisonerResponseDto
            {
                PrisonerID = p.PrisonerID,
                FirstName = p.FirstName,
                LastName = p.LastName,
                DateOfBirth = p.DateOfBirth,
                Gender = p.Gender,
                LegalStatus = p.LegalStatus,
                PrisonerCategory = p.PrisonerCategory,
                SecurityClassification = p.SecurityClassification,
                AdmissionDate = p.AdmissionDate,
                Status = p.Status
            })
            .FirstOrDefaultAsync();
    
        if (prisoner == null)
        {
            return NotFound("Prisoner not found.");
        }
    
        return Ok(prisoner);
    }

    // CREATE: Add a prisoner
    [HttpPost]
    public IActionResult CreatePrisoner(Prisoner newPrisoner)
    {
        newPrisoner.PrisonerId = nextId++;

        prisoners.Add(newPrisoner);

        return CreatedAtAction(
            nameof(GetPrisonerById),
            new { id = newPrisoner.PrisonerId },
            newPrisoner
        );
    }

    // UPDATE: Modify a prisoner
    [HttpPut("{id}")]
    public IActionResult UpdatePrisoner(int id, Prisoner updatedPrisoner)
    {
        var prisoner = prisoners.FirstOrDefault(p => p.PrisonerId == id);

        if (prisoner == null)
        {
            return NotFound("Prisoner not found.");
        }

        prisoner.FirstName = updatedPrisoner.FirstName;
        prisoner.LastName = updatedPrisoner.LastName;
        prisoner.Classification = updatedPrisoner.Classification;

        return Ok(prisoner);
    }

    // DELETE: Remove a prisoner
    [HttpDelete("{id}")]
    public IActionResult DeletePrisoner(int id)
    {
        var prisoner = prisoners.FirstOrDefault(p => p.PrisonerId == id);

        if (prisoner == null)
        {
            return NotFound("Prisoner not found.");
        }

        prisoners.Remove(prisoner);

        return Ok("Prisoner successfully deleted.");
    }
}
