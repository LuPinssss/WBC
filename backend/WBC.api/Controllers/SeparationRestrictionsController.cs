using AutoMapper;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WBC.api.Data;
using WBC.api.Models.DTOs;
using WBC.api.Models.Entities;
using Microsoft.AspNetCore.Authorization;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "Super Admin,Administrator,Personnel")]

public class SeparationRestrictionsController : ControllerBase
{
    private readonly WbcDbContext _context;
    private readonly IMapper _mapper;

    public SeparationRestrictionsController(
        WbcDbContext context,
        IMapper mapper)
    {
        _context = context;
        _mapper = mapper;
    }

    // GET: api/separationrestrictions
    [HttpGet]
    public async Task<ActionResult<IEnumerable<SeparationRestrictionResponseDto>>>
        GetRestrictions()
    {
        var restrictions = await _context.separationrestrictions
            .AsNoTracking()
            .ToListAsync();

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
            return NotFound("Separation restriction not found.");

        var result = _mapper.Map<SeparationRestrictionResponseDto>(
            restriction);

        return Ok(result);
    }

    // POST: api/separationrestrictions
    [HttpPost]
    public async Task<ActionResult<SeparationRestrictionResponseDto>>
        CreateRestriction(CreateSeparationRestrictionDto newRestriction)
    {
        // Prevent a prisoner from being restricted from themselves.
        if (newRestriction.PrisonerID1 == newRestriction.PrisonerID2)
            return BadRequest("A prisoner cannot be restricted from themselves.");

        if (string.IsNullOrWhiteSpace(newRestriction.Reason))
            return BadRequest("Restriction reason is required.");

        // Validate both prisoners.
        var prisoner1Exists = await _context.prisoners
            .AnyAsync(p => p.PrisonerID == newRestriction.PrisonerID1);

        var prisoner2Exists = await _context.prisoners
            .AnyAsync(p => p.PrisonerID == newRestriction.PrisonerID2);

        if (!prisoner1Exists || !prisoner2Exists)
            return BadRequest("One or both prisoners do not exist.");

        // Validate the user creating the restriction.
        var userExists = await _context.users
            .AnyAsync(u => u.UserID == newRestriction.CreatedByUserID);

        if (!userExists)
            return BadRequest("The specified user does not exist.");

        // Normalize the prisoner IDs.
        var prisonerLow = Math.Min(
            newRestriction.PrisonerID1,
            newRestriction.PrisonerID2);

        var prisonerHigh = Math.Max(
            newRestriction.PrisonerID1,
            newRestriction.PrisonerID2);

        // Check whether this pair already exists.
        var existingRestriction = await _context.separationrestrictions
            .FirstOrDefaultAsync(r =>
                r.PrisonerIDLow == prisonerLow &&
                r.PrisonerIDHigh == prisonerHigh);

        if (existingRestriction != null)
        {
            if (existingRestriction.IsActive == true)
                return Conflict("An active restriction already exists for this prisoner pair.");

            // Reactivate an existing inactive restriction.
            existingRestriction.IsActive = true;
            existingRestriction.Reason = newRestriction.Reason;

            await _context.SaveChangesAsync();

            var reactivatedResult =
                _mapper.Map<SeparationRestrictionResponseDto>(
                    existingRestriction);

            return Ok(reactivatedResult);
        }

        // Create a new restriction.
        var restriction = _mapper.Map<separationrestriction>(
            newRestriction);

        restriction.PrisonerID1 = prisonerLow;
        restriction.PrisonerID2 = prisonerHigh;
        restriction.IsActive = true;

        _context.separationrestrictions.Add(restriction);

        await _context.SaveChangesAsync();

        var result = _mapper.Map<SeparationRestrictionResponseDto>(
            restriction);

        return CreatedAtAction(
            nameof(GetRestrictionById),
            new { id = restriction.RestrictionID },
            result);
    }

    // PUT: api/separationrestrictions/{id}
    [HttpPut("{id}")]
    public async Task<ActionResult<SeparationRestrictionResponseDto>>
        UpdateRestriction(
            int id,
            UpdateSeparationRestrictionDto updatedRestriction)
    {
        var restriction = await _context.separationrestrictions
            .FirstOrDefaultAsync(r => r.RestrictionID == id);

        if (restriction == null)
            return NotFound("Separation restriction not found.");

        if (string.IsNullOrWhiteSpace(updatedRestriction.Reason))
            return BadRequest("Restriction reason is required.");

        _mapper.Map(updatedRestriction, restriction);

        await _context.SaveChangesAsync();

        var result = _mapper.Map<SeparationRestrictionResponseDto>(
            restriction);

        return Ok(result);
    }

    // DELETE: api/separationrestrictions/{id}
    [HttpDelete("{id}")]
    public async Task<IActionResult> DeleteRestriction(int id)
    {
        var restriction = await _context.separationrestrictions
            .FirstOrDefaultAsync(r => r.RestrictionID == id);

        if (restriction == null)
            return NotFound("Separation restriction not found.");

        restriction.IsActive = false;

        await _context.SaveChangesAsync();

        return Ok("Separation restriction successfully deactivated.");
    }
}
