using AutoMapper;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
using System.Text.Json;
using WBC.api.Data;
using WBC.api.Models.DTOs;
using WBC.api.Models.Entities;
using WBC.api.Services;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "Super Admin,Administrator,Personnel")]
public class PrisonerSentencesController : ControllerBase
{
    private readonly WbcDbContext _context;
    private readonly IMapper _mapper;
    private readonly AuditLogService _auditLogService;

    public PrisonerSentencesController(
        WbcDbContext context,
        IMapper mapper,
        AuditLogService auditLogService)
    {
        _context = context;
        _mapper = mapper;
        _auditLogService = auditLogService;
    }

    // Get the authenticated user's ID.
    private int? GetCurrentUserID()
    {
        var userIDClaim = User.FindFirstValue(
            ClaimTypes.NameIdentifier);

        return int.TryParse(userIDClaim, out var userID)
            ? userID
            : null;
    }

    // Verify that the authenticated user still exists and is active.
    private async Task<int?> GetActiveUserIDAsync()
    {
        var userID = GetCurrentUserID();

        if (!userID.HasValue)
            return null;

        var isActive = await _context.users
            .AnyAsync(u =>
                u.UserID == userID.Value &&
                u.IsActive == true);

        return isActive ? userID.Value : null;
    }

    // Shared sentence validation.
    private string? ValidateSentence(
        string? caseNumber,
        string? sentenceNature,
        int years,
        int months,
        int days,
        DateOnly sentencingDate,
        DateOnly? sentenceStartDate)
    {
        if (string.IsNullOrWhiteSpace(caseNumber))
            return "Case number is required.";

        if (string.IsNullOrWhiteSpace(sentenceNature))
            return "Sentence nature is required.";

        if (years < 0 || months < 0 || days < 0)
            return "Sentence duration cannot contain negative values.";

        if (months > 11 || days > 30)
            return "Months must be between 0 and 11, and days between 0 and 30.";

        if (sentenceNature.Equals(
            "Fixed Term",
            StringComparison.OrdinalIgnoreCase) &&
            years == 0 && months == 0 && days == 0)
        {
            return "A fixed-term sentence must have a duration.";
        }

        var today = DateOnly.FromDateTime(
            DateTimeOffset.UtcNow
                .ToOffset(TimeSpan.FromHours(8))
                .DateTime);

        if (sentencingDate > today)
            return "Sentencing date cannot be in the future.";

        if (sentenceStartDate.HasValue)
        {
            if (sentenceStartDate.Value > today)
                return "Sentence start date cannot be in the future.";

            if (sentenceStartDate.Value < sentencingDate)
                return "Sentence start date cannot be earlier than sentencing date.";
        }

        return null;
    }

    // GET: api/PrisonerSentences
    [HttpGet]
    public async Task<ActionResult<IEnumerable<PrisonerSentenceResponseDto>>>
        GetAllSentences()
    {
        var sentences = await _context.prisonersentences
            .AsNoTracking()
            .OrderByDescending(s => s.CreatedAt)
            .ToListAsync();

        return Ok(
            _mapper.Map<IEnumerable<PrisonerSentenceResponseDto>>(
                sentences));
    }

    // GET: api/PrisonerSentences/5
    [HttpGet("{id}")]
    public async Task<ActionResult<PrisonerSentenceResponseDto>>
        GetSentenceById(int id)
    {
        var sentence = await _context.prisonersentences
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.SentenceID == id);

        if (sentence == null)
            return NotFound(new
            {
                message = "Sentence record not found."
            });

        return Ok(
            _mapper.Map<PrisonerSentenceResponseDto>(sentence));
    }

    // GET: api/PrisonerSentences/prisoner/5
    [HttpGet("prisoner/{prisonerId}")]
    public async Task<ActionResult<IEnumerable<PrisonerSentenceResponseDto>>>
        GetSentencesByPrisoner(int prisonerId)
    {
        var prisonerExists = await _context.prisoners
            .AnyAsync(p => p.PrisonerID == prisonerId);

        if (!prisonerExists)
            return NotFound(new
            {
                message = "Prisoner not found."
            });

        var sentences = await _context.prisonersentences
            .AsNoTracking()
            .Where(s => s.PrisonerID == prisonerId)
            .OrderByDescending(s => s.SentencingDate)
            .ToListAsync();

        return Ok(
            _mapper.Map<IEnumerable<PrisonerSentenceResponseDto>>(
                sentences));
    }

    // POST: api/PrisonerSentences
    [HttpPost]
    public async Task<ActionResult<PrisonerSentenceResponseDto>>
        CreateSentence(CreatePrisonerSentenceDto dto)
    {
        var userID = await GetActiveUserIDAsync();

        if (!userID.HasValue)
            return Unauthorized(new
            {
                message = "Authenticated user is inactive or does not exist."
            });

        var validationError = ValidateSentence(
            dto.CaseNumber,
            dto.SentenceNature,
            dto.SentenceYears,
            dto.SentenceMonths,
            dto.SentenceDays,
            dto.SentencingDate,
            dto.SentenceStartDate);

        if (validationError != null)
            return BadRequest(new { message = validationError });

        if (dto.PrisonerID <= 0)
            return BadRequest(new
            {
                message = "A valid prisoner ID is required."
            });

        var normalizedCaseNumber = dto.CaseNumber.Trim();

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        try
        {
            var prisonerExists = await _context.prisoners
                .AnyAsync(p => p.PrisonerID == dto.PrisonerID);

            if (!prisonerExists)
            {
                await transaction.RollbackAsync();

                return NotFound(new
                {
                    message = "Prisoner not found."
                });
            }

            var caseExists = await _context.prisonersentences
                .AnyAsync(s =>
                    s.CaseNumber == normalizedCaseNumber);

            if (caseExists)
            {
                await transaction.RollbackAsync();

                return Conflict(new
                {
                    message = "A sentence record with this case number already exists."
                });
            }

            var sentence = _mapper.Map<prisonersentence>(dto);

            sentence.CaseNumber = normalizedCaseNumber;
            sentence.SentenceNature = dto.SentenceNature.Trim();
            sentence.CreatedAt = DateTime.UtcNow;

            _context.prisonersentences.Add(sentence);

            await _context.SaveChangesAsync();

            var newValues = new
            {
                sentence.SentenceID,
                sentence.PrisonerID,
                sentence.CaseNumber,
                sentence.SentenceNature,
                sentence.SentenceYears,
                sentence.SentenceMonths,
                sentence.SentenceDays,
                sentence.SentencingDate,
                sentence.SentenceStartDate,
                sentence.CreatedAt
            };

            await _auditLogService.LogAsync(
                userID.Value,
                "CREATE",
                "PrisonerSentence",
                sentence.SentenceID,
                JsonSerializer.Serialize(new
                {
                    oldValues = (object?)null,
                    newValues
                }));

            await transaction.CommitAsync();

            var response = _mapper.Map<PrisonerSentenceResponseDto>(
                sentence);

            return CreatedAtAction(
                nameof(GetSentenceById),
                new { id = sentence.SentenceID },
                response);
        }
        catch
        {
            await transaction.RollbackAsync();
            throw;
        }
    }

    // PUT: api/PrisonerSentences/5
    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateSentence(
        int id,
        UpdatePrisonerSentenceDto dto)
    {
        var userID = await GetActiveUserIDAsync();

        if (!userID.HasValue)
            return Unauthorized(new
            {
                message = "Authenticated user is inactive or does not exist."
            });

        var validationError = ValidateSentence(
            dto.CaseNumber,
            dto.SentenceNature,
            dto.SentenceYears,
            dto.SentenceMonths,
            dto.SentenceDays,
            dto.SentencingDate,
            dto.SentenceStartDate);

        if (validationError != null)
            return BadRequest(new { message = validationError });

        var normalizedCaseNumber = dto.CaseNumber.Trim();

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        try
        {
            // Lock the sentence record before updating it.
            var sentenceResults = await _context.prisonersentences
                .FromSqlInterpolated(
                    $"SELECT * FROM prisonersentences WHERE SentenceID = {id} FOR UPDATE")
                .ToListAsync();

            var sentence = sentenceResults.FirstOrDefault();

            if (sentence == null)
            {
                await transaction.RollbackAsync();

                return NotFound(new
                {
                    message = "Sentence record not found."
                });
            }

            var duplicateCase = await _context.prisonersentences
                .AnyAsync(s =>
                    s.CaseNumber == normalizedCaseNumber &&
                    s.SentenceID != id);

            if (duplicateCase)
            {
                await transaction.RollbackAsync();

                return Conflict(new
                {
                    message = "Another sentence record already uses this case number."
                });
            }

            // Capture old values before modifying the entity.
            var oldValues = new
            {
                sentence.CaseNumber,
                sentence.SentenceNature,
                sentence.SentenceYears,
                sentence.SentenceMonths,
                sentence.SentenceDays,
                sentence.SentencingDate,
                sentence.SentenceStartDate
            };

            // Update permitted fields only.
            // PrisonerID and CreatedAt remain unchanged.
            sentence.CaseNumber = normalizedCaseNumber;
            sentence.SentenceNature = dto.SentenceNature.Trim();
            sentence.SentenceYears = dto.SentenceYears;
            sentence.SentenceMonths = dto.SentenceMonths;
            sentence.SentenceDays = dto.SentenceDays;
            sentence.SentencingDate = dto.SentencingDate;
            sentence.SentenceStartDate = dto.SentenceStartDate;

            var newValues = new
            {
                sentence.CaseNumber,
                sentence.SentenceNature,
                sentence.SentenceYears,
                sentence.SentenceMonths,
                sentence.SentenceDays,
                sentence.SentencingDate,
                sentence.SentenceStartDate
            };

            await _context.SaveChangesAsync();

            await _auditLogService.LogAsync(
                userID.Value,
                "UPDATE",
                "PrisonerSentence",
                sentence.SentenceID,
                JsonSerializer.Serialize(new
                {
                    oldValues,
                    newValues
                }));

            await transaction.CommitAsync();

            return Ok(
                _mapper.Map<PrisonerSentenceResponseDto>(sentence));
        }
        catch
        {
            await transaction.RollbackAsync();
            throw;
        }
    }
}
