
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
public class PrisonerSentencesController : ControllerBase
{
    private readonly WbcDbContext _context;
    private readonly IMapper _mapper;

    public PrisonerSentencesController(
        WbcDbContext context,
        IMapper mapper)
    {
        _context = context;
        _mapper = mapper;
    }

    // GET: api/PrisonerSentences
    [HttpGet]
    public async Task<ActionResult<IEnumerable<PrisonerSentenceResponseDto>>>
        GetAllSentences()
    {
        var sentences = await _context.prisonersentences
            .OrderByDescending(s => s.CreatedAt)
            .ToListAsync();

        return Ok(
            _mapper.Map<IEnumerable<PrisonerSentenceResponseDto>>(sentences)
        );
    }

    // GET: api/PrisonerSentences/5
    [HttpGet("{id}")]
    public async Task<ActionResult<PrisonerSentenceResponseDto>>
        GetSentenceById(int id)
    {
        var sentence = await _context.prisonersentences
            .FirstOrDefaultAsync(s => s.SentenceID == id);

        if (sentence == null)
        {
            return NotFound(new
            {
                message = "Sentence record not found."
            });
        }

        return Ok(_mapper.Map<PrisonerSentenceResponseDto>(sentence));
    }

    // GET: api/PrisonerSentences/prisoner/5
    [HttpGet("prisoner/{prisonerId}")]
    public async Task<ActionResult<IEnumerable<PrisonerSentenceResponseDto>>>
        GetSentencesByPrisoner(int prisonerId)
    {
        var prisonerExists = await _context.prisoners
            .AnyAsync(p => p.PrisonerID == prisonerId);

        if (!prisonerExists)
        {
            return NotFound(new
            {
                message = "Prisoner not found."
            });
        }

        var sentences = await _context.prisonersentences
            .Where(s => s.PrisonerID == prisonerId)
            .OrderByDescending(s => s.SentencingDate)
            .ToListAsync();

        return Ok(
            _mapper.Map<IEnumerable<PrisonerSentenceResponseDto>>(sentences)
        );
    }

    // POST: api/PrisonerSentences
    [HttpPost]
    public async Task<ActionResult<PrisonerSentenceResponseDto>>
        CreateSentence(CreatePrisonerSentenceDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.CaseNumber))
        {
            return BadRequest(new
            {
                message = "Case number is required."
            });
        }

        if (string.IsNullOrWhiteSpace(dto.SentenceNature))
        {
            return BadRequest(new
            {
                message = "Sentence nature is required."
            });
        }

        if (dto.SentenceYears < 0 ||
            dto.SentenceMonths < 0 ||
            dto.SentenceDays < 0)
        {
            return BadRequest(new
            {
                message = "Sentence duration cannot contain negative values."
            });
        }

        if (dto.SentenceMonths > 11 || dto.SentenceDays > 30)
        {
            return BadRequest(new
            {
                message = "Months must be between 0 and 11, and days between 0 and 30."
            });
        }

        if (dto.SentenceNature == "Fixed Term" &&
            dto.SentenceYears == 0 &&
            dto.SentenceMonths == 0 &&
            dto.SentenceDays == 0)
        {
            return BadRequest(new
            {
                message = "A fixed-term sentence must have a duration."
            });
        }

        if (dto.SentencingDate > DateOnly.FromDateTime(DateTime.UtcNow))
        {
            return BadRequest(new
            {
                message = "Sentencing date cannot be in the future."
            });
        }

        if (dto.SentenceStartDate.HasValue &&
            dto.SentenceStartDate.Value > DateOnly.FromDateTime(DateTime.UtcNow))
        {
            return BadRequest(new
            {
                message = "Sentence start date cannot be in the future."
            });
        }

        var prisonerExists = await _context.prisoners
            .AnyAsync(p => p.PrisonerID == dto.PrisonerID);

        if (!prisonerExists)
        {
            return NotFound(new
            {
                message = "Prisoner not found."
            });
        }

        var sentence = _mapper.Map<prisonersentence>(dto);

        sentence.CreatedAt = DateTime.UtcNow;

        _context.prisonersentences.Add(sentence);
        await _context.SaveChangesAsync();

        var response = _mapper.Map<PrisonerSentenceResponseDto>(sentence);

        return CreatedAtAction(
            nameof(GetSentenceById),
            new { id = sentence.SentenceID },
            response
        );
    }

    // PUT: api/PrisonerSentences/5
    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateSentence(
        int id,
        UpdatePrisonerSentenceDto dto)
    {
        var sentence = await _context.prisonersentences
            .FirstOrDefaultAsync(s => s.SentenceID == id);

        if (sentence == null)
        {
            return NotFound(new
            {
                message = "Sentence record not found."
            });
        }

        if (string.IsNullOrWhiteSpace(dto.CaseNumber))
        {
            return BadRequest(new
            {
                message = "Case number is required."
            });
        }

        if (string.IsNullOrWhiteSpace(dto.SentenceNature))
        {
            return BadRequest(new
            {
                message = "Sentence nature is required."
            });
        }

        if (dto.SentenceYears < 0 ||
            dto.SentenceMonths < 0 ||
            dto.SentenceDays < 0)
        {
            return BadRequest(new
            {
                message = "Sentence duration cannot contain negative values."
            });
        }

        if (dto.SentenceMonths > 11 || dto.SentenceDays > 30)
        {
            return BadRequest(new
            {
                message = "Months must be between 0 and 11, and days between 0 and 30."
            });
        }

        if (dto.SentenceNature == "Fixed Term" &&
            dto.SentenceYears == 0 &&
            dto.SentenceMonths == 0 &&
            dto.SentenceDays == 0)
        {
            return BadRequest(new
            {
                message = "A fixed-term sentence must have a duration."
            });
        }

        if (dto.SentencingDate > DateOnly.FromDateTime(DateTime.UtcNow))
        {
            return BadRequest(new
            {
                message = "Sentencing date cannot be in the future."
            });
        }

        if (dto.SentenceStartDate.HasValue &&
            dto.SentenceStartDate.Value > DateOnly.FromDateTime(DateTime.UtcNow))
        {
            return BadRequest(new
            {
                message = "Sentence start date cannot be in the future."
            });
        }

        _mapper.Map(dto, sentence);

        await _context.SaveChangesAsync();

        return Ok(_mapper.Map<PrisonerSentenceResponseDto>(sentence));
    }
}
