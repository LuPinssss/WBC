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
        // Get authenticated user ID from JWT
        var userIDClaim = User.FindFirstValue(
            ClaimTypes.NameIdentifier);

        if (!int.TryParse(userIDClaim, out var createdByUserID))
            return Unauthorized("Invalid authenticated user.");

        // Validate authenticated user
        var creatingUser = await _context.users
            .FirstOrDefaultAsync(u =>
                u.UserID == createdByUserID &&
                u.IsActive == true);

        if (creatingUser == null)
            return Unauthorized(
                "Authenticated user is inactive or does not exist.");

        // Validate prisoner IDs
        if (newRestriction.PrisonerID1 <= 0 ||
            newRestriction.PrisonerID2 <= 0)
        {
            return BadRequest("Valid prisoner IDs are required.");
        }

        // Prevent self-restriction
        if (newRestriction.PrisonerID1 ==
            newRestriction.PrisonerID2)
        {
            return BadRequest(
                "A prisoner cannot be restricted from themselves.");
        }

        // Validate reason
        if (string.IsNullOrWhiteSpace(newRestriction.Reason))
            return BadRequest("Restriction reason is required.");

        // Validate both prisoners
        var prisonerIDs = new[]
        {
            newRestriction.PrisonerID1,
            newRestriction.PrisonerID2
        };

        var existingPrisonerCount = await _context.prisoners
            .CountAsync(p => prisonerIDs.Contains(p.PrisonerID));

        if (existingPrisonerCount != 2)
            return BadRequest("One or both prisoners do not exist.");

        // Normalize prisoner IDs
        var prisonerLow = Math.Min(
            newRestriction.PrisonerID1,
            newRestriction.PrisonerID2);

        var prisonerHigh = Math.Max(
            newRestriction.PrisonerID1,
            newRestriction.PrisonerID2);

        // Check whether this prisoner pair already exists
        var existingRestriction = await _context.separationrestrictions
            .FirstOrDefaultAsync(r =>
                r.PrisonerIDLow == prisonerLow &&
                r.PrisonerIDHigh == prisonerHigh);

        if (existingRestriction != null)
        {
            // Prevent duplicate active restrictions
            if (existingRestriction.IsActive == true)
                return Conflict(
                    "An active restriction already exists for this prisoner pair.");

            // Reactivate an existing inactive restriction
            existingRestriction.IsActive = true;
            existingRestriction.Reason = newRestriction.Reason;

            await _context.SaveChangesAsync();

            var reactivatedResult =
                _mapper.Map<SeparationRestrictionResponseDto>(
                    existingRestriction);

            return Ok(reactivatedResult);
        }

        // Create a new restriction
        var restriction = new separationrestriction
        {
            PrisonerID1 = prisonerLow,
            PrisonerID2 = prisonerHigh,
            CreatedByUserID = createdByUserID,
            Reason = newRestriction.Reason,
            IsActive = true
        };

        _context.separationrestrictions.Add(restriction);

        try
        {
            await _context.SaveChangesAsync();
        }
        catch (DbUpdateException ex)
            when (ex.InnerException is MySqlException mysqlException &&
                  mysqlException.Number == 1062)
        {
            // Handle simultaneous duplicate creation requests
            return Conflict(
                "A restriction already exists for this prisoner pair.");
        }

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

        if (restriction.IsActive != true)
            return Conflict(
                "Cannot update an inactive restriction.");

        if (string.IsNullOrWhiteSpace(updatedRestriction.Reason))
            return BadRequest("Restriction reason is required.");

        // Only update the reason
        restriction.Reason = updatedRestriction.Reason;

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

        if (restriction.IsActive != true)
            return Conflict(
                "This restriction has already been deactivated.");

        // Soft delete
        restriction.IsActive = false;

        await _context.SaveChangesAsync();

        return Ok(
            "Separation restriction successfully deactivated.");
    }
}
