using Microsoft.AspNetCore.RateLimiting;
using AutoMapper;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
using System.Text.RegularExpressions;
using WBC.api.Data;
using WBC.api.Models.DTOs;
using WBC.api.Models.Entities;
using WBC.api.Services;

namespace WBC.api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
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

    private int? GetCurrentUserID()
    {
        var userID = User.FindFirstValue(ClaimTypes.NameIdentifier);

        return int.TryParse(userID, out var id) ? id : null;
    }

    private DateOnly GetToday()
    {
        return DateOnly.FromDateTime(
            DateTimeOffset.UtcNow
                .ToOffset(TimeSpan.FromHours(8))
                .DateTime);
    }

    private string? ValidatePrisoner(
        string firstName,
        string lastName,
        DateOnly dateOfBirth,
        string gender,
        string legalStatus,
        string? securityClassification,
        DateOnly admissionDate)
    {
        if (string.IsNullOrWhiteSpace(firstName) ||
            string.IsNullOrWhiteSpace(lastName))
            return "First name and last name are required.";

        if (string.IsNullOrWhiteSpace(gender))
            return "Gender is required.";

        if (string.IsNullOrWhiteSpace(legalStatus))
            return "Legal status is required.";

        if (dateOfBirth >= GetToday())
            return "Date of birth must be before today.";

        if (admissionDate > GetToday())
            return "Admission date cannot be in the future.";

        if (dateOfBirth >= admissionDate)
            return "Date of birth must be earlier than admission date.";

        if (!string.IsNullOrWhiteSpace(securityClassification) &&
            securityClassification != "Minimum" &&
            securityClassification != "Medium" &&
            securityClassification != "High")
        {
            return "Security classification must be Minimum, Medium, or High.";
        }

        return null;
    }

    // GET: api/prisoners
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpGet]
    public async Task<ActionResult<IEnumerable<PrisonerResponseDto>>>
        GetPrisoners()
    {
        var prisoners = await _context.prisoners
            .AsNoTracking()
            .OrderBy(p => p.LastName)
            .ToListAsync();

        return Ok(
            _mapper.Map<List<PrisonerResponseDto>>(prisoners));
    }

    // GET: api/prisoners/{id}
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpGet("{id}")]
    public async Task<ActionResult<PrisonerResponseDto>>
        GetPrisonerById(int id)
    {
        var prisoner = await _context.prisoners
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.PrisonerID == id);

        if (prisoner == null)
            return NotFound(new
            {
                message = "Prisoner not found."
            });

        return Ok(_mapper.Map<PrisonerResponseDto>(prisoner));
    }

    public sealed class VerifyPrisonerRequestDto
    {
        public string FullName { get; set; } = string.Empty;
        public string? InmateNumber { get; set; }
        public string? DateOfBirth { get; set; }
    }

    private static string NormalizeFullName(string? value)
    {
        return string.Join(
            ' ',
            (value ?? string.Empty).Split(' ', StringSplitOptions.RemoveEmptyEntries)
        ).ToLowerInvariant();
    }

    // POST: api/prisoners/verify
    // Privacy-safe prisoner verification for visitor portal: requires FullName + (InmateNumber or DateOfBirth)
    // and strictly matches Active prisoner records only.
    [Authorize(Roles = "Visitor,Super Admin,Administrator,Personnel")]
    [EnableRateLimiting("LookupPolicy")]
    [HttpPost("verify")]
    public async Task<IActionResult> VerifyPrisonerForVisit(VerifyPrisonerRequestDto dto)
    {
        var normalizedInputName = NormalizeFullName(dto.FullName);
        if (string.IsNullOrWhiteSpace(normalizedInputName))
        {
            return BadRequest(new { message = "Prisoner's full name is required." });
        }

        var hasInmateNumber = !string.IsNullOrWhiteSpace(dto.InmateNumber);
        var hasDob = !string.IsNullOrWhiteSpace(dto.DateOfBirth);

        if (!hasInmateNumber && !hasDob)
        {
            return BadRequest(new
            {
                message = "Please provide an inmate number or date of birth to verify the prisoner."
            });
        }

        IQueryable<prisoner> query = _context.prisoners
            .AsNoTracking()
            .Where(p => p.Status == "Active");

        int? expectedYear = null;

        if (hasInmateNumber)
        {
            var raw = dto.InmateNumber!.Trim();
            int? parsedId = null;

            if (int.TryParse(raw, out var directId) && directId > 0)
            {
                parsedId = directId;
            }
            else
            {
                var fullFormat = Regex.Match(raw, @"^P-(\d{4})-(\d+)$", RegexOptions.IgnoreCase);
                if (fullFormat.Success &&
                    int.TryParse(fullFormat.Groups[1].Value, out var yearVal) &&
                    int.TryParse(fullFormat.Groups[2].Value, out var idVal) &&
                    idVal > 0)
                {
                    expectedYear = yearVal;
                    parsedId = idVal;
                }
                else
                {
                    var shortFormat = Regex.Match(raw, @"^(?:P|PR)-?(\d+)$", RegexOptions.IgnoreCase);
                    if (shortFormat.Success &&
                        int.TryParse(shortFormat.Groups[1].Value, out var shortId) &&
                        shortId > 0)
                    {
                        parsedId = shortId;
                    }
                }
            }

            if (parsedId == null)
            {
                return NotFound(new
                {
                    message = "No matching Active prisoner was found. Check the full name and inmate number."
                });
            }

            query = query.Where(p => p.PrisonerID == parsedId.Value);
        }
        else if (hasDob)
        {
            if (!DateOnly.TryParse(dto.DateOfBirth!.Trim(), out var parsedDob))
            {
                return BadRequest(new { message = "Please enter a valid date of birth (YYYY-MM-DD)." });
            }

            query = query.Where(p => p.DateOfBirth == parsedDob);
        }

        var candidates = await query.ToListAsync();

        var match = candidates.FirstOrDefault(p =>
        {
            if (expectedYear.HasValue && p.AdmissionDate.Year != expectedYear.Value)
                return false;

            var legalFull = NormalizeFullName($"{p.FirstName} {p.LastName}");
            return legalFull == normalizedInputName;
        });

        if (match == null)
        {
            return NotFound(new
            {
                message = "No matching Active prisoner was found. Please verify the prisoner's full name and inmate number or date of birth."
            });
        }

        var idDigits = match.PrisonerID.ToString().PadLeft(2, '0');
        var maskedSuffix = idDigits[^2..];

        return Ok(new
        {
            prisonerID = match.PrisonerID,
            fullName = $"{match.FirstName} {match.LastName}".Trim(),
            maskedId = $"P-{match.AdmissionDate.Year}-••••{maskedSuffix}",
            status = match.Status
        });
    }

    // POST: api/prisoners
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpPost]
    public async Task<ActionResult<PrisonerResponseDto>>
        CreatePrisoner(CreatePrisonerDto newPrisoner)
    {
        var validationError = ValidatePrisoner(
            newPrisoner.FirstName,
            newPrisoner.LastName,
            newPrisoner.DateOfBirth,
            newPrisoner.Gender,
            newPrisoner.LegalStatus,
            newPrisoner.SecurityClassification,
            newPrisoner.AdmissionDate);

        if (validationError != null)
            return BadRequest(new { message = validationError });

        var prisoner = _mapper.Map<prisoner>(newPrisoner);

        prisoner.FirstName = newPrisoner.FirstName.Trim();
        prisoner.LastName = newPrisoner.LastName.Trim();
        prisoner.Gender = newPrisoner.Gender.Trim();
        prisoner.LegalStatus = newPrisoner.LegalStatus.Trim();

        if (!string.IsNullOrWhiteSpace(prisoner.SecurityClassification))
            prisoner.SecurityClassification =
                prisoner.SecurityClassification.Trim();

        prisoner.Status = "Active";

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        _context.prisoners.Add(prisoner);
        await _context.SaveChangesAsync();

        await _auditLogService.LogAsync(
            GetCurrentUserID(),
            "CREATE",
            "Prisoner",
            prisoner.PrisonerID,
            "Created a new prisoner record."
        );

        await transaction.CommitAsync();

        var result = _mapper.Map<PrisonerResponseDto>(prisoner);

        return CreatedAtAction(
            nameof(GetPrisonerById),
            new { id = prisoner.PrisonerID },
            result);
    }

    // PUT: api/prisoners/{id}
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpPut("{id}")]
    public async Task<ActionResult<PrisonerResponseDto>>
        UpdatePrisoner(int id, UpdatePrisonerDto updatedPrisoner)
    {
        var prisoner = await _context.prisoners
            .FirstOrDefaultAsync(p => p.PrisonerID == id);

        if (prisoner == null)
            return NotFound(new
            {
                message = "Prisoner not found."
            });

        if (prisoner.Status == "Inactive")
            return Conflict(new
            {
                message = "Inactive prisoner records cannot be updated."
            });

        var validationError = ValidatePrisoner(
            updatedPrisoner.FirstName,
            updatedPrisoner.LastName,
            updatedPrisoner.DateOfBirth,
            updatedPrisoner.Gender,
            updatedPrisoner.LegalStatus,
            updatedPrisoner.SecurityClassification,
            prisoner.AdmissionDate);

        if (validationError != null)
            return BadRequest(new { message = validationError });

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        // Explicitly update permitted fields only.
        prisoner.FirstName = updatedPrisoner.FirstName.Trim();
        prisoner.LastName = updatedPrisoner.LastName.Trim();
        prisoner.DateOfBirth = updatedPrisoner.DateOfBirth;
        prisoner.Gender = updatedPrisoner.Gender.Trim();
        prisoner.LegalStatus = updatedPrisoner.LegalStatus.Trim();
        prisoner.PrisonerCategory =
            updatedPrisoner.PrisonerCategory?.Trim();

        prisoner.SecurityClassification =
            updatedPrisoner.SecurityClassification?.Trim();

        await _context.SaveChangesAsync();

        await _auditLogService.LogAsync(
            GetCurrentUserID(),
            "UPDATE",
            "Prisoner",
            prisoner.PrisonerID,
            "Updated a prisoner record."
        );

        await transaction.CommitAsync();

        return Ok(_mapper.Map<PrisonerResponseDto>(prisoner));
    }

    // DELETE: api/prisoners/{id}
    // Soft deactivation only. No physical deletion.
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpDelete("{id}")]
    public async Task<IActionResult> DeletePrisoner(int id)
    {
        var prisoner = await _context.prisoners
            .FirstOrDefaultAsync(p => p.PrisonerID == id);

        if (prisoner == null)
            return NotFound(new
            {
                message = "Prisoner not found."
            });

        if (prisoner.Status == "Inactive")
            return Conflict(new
            {
                message = "Prisoner is already inactive."
            });

        // An actively assigned prisoner cannot be deactivated.
        var hasActiveAssignment = await _context.cellassignments
            .AnyAsync(a =>
                a.PrisonerID == id &&
                a.ReleasedAt == null);

        if (hasActiveAssignment)
            return Conflict(new
            {
                message = "Release the prisoner's active cell assignment before deactivation."
            });

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        prisoner.Status = "Inactive";

        await _context.SaveChangesAsync();

        await _auditLogService.LogAsync(
            GetCurrentUserID(),
            "DEACTIVATE",
            "Prisoner",
            prisoner.PrisonerID,
            "Deactivated a prisoner record."
        );

        await transaction.CommitAsync();

        return Ok(new
        {
            message = "Prisoner successfully deactivated."
        });
    }
}
