using AutoMapper;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WBC.api.Data;
using WBC.api.Models.DTOs;
using WBC.api.Models.Entities;

namespace WBC.api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class VisitorsController : ControllerBase
{
    private readonly WbcDbContext _context;
    private readonly IMapper _mapper;

    public VisitorsController(WbcDbContext context, IMapper mapper)
    {
        _context = context;
        _mapper = mapper;
    }

    // GET: api/Visitors
    [HttpGet]
    public async Task<ActionResult<IEnumerable<VisitorResponseDto>>> GetVisitors()
    {
        var visitors = await _context.visitors.ToListAsync();

        return Ok(_mapper.Map<IEnumerable<VisitorResponseDto>>(visitors));
    }

    // GET: api/Visitors/5
    [HttpGet("{id}")]
    public async Task<ActionResult<VisitorResponseDto>> GetVisitor(int id)
    {
        var visitor = await _context.visitors.FindAsync(id);

        if (visitor == null)
        {
            return NotFound("Visitor not found.");
        }

        return Ok(_mapper.Map<VisitorResponseDto>(visitor));
    }

    // POST: api/Visitors
    [HttpPost]
    public async Task<ActionResult<VisitorResponseDto>> CreateVisitor(
        CreateVisitorDto createVisitorDto)
    {
        // Check if the user account exists
        var userExists = await _context.users
            .AnyAsync(u => u.UserID == createVisitorDto.UserID);

        if (!userExists)
        {
            return BadRequest("User account does not exist.");
        }

        // Prevent multiple visitor profiles for one account
        var existingVisitor = await _context.visitors
            .AnyAsync(v => v.UserID == createVisitorDto.UserID);

        if (existingVisitor)
        {
            return Conflict("This user already has a visitor profile.");
        }

        // Convert DTO into database entity
        var visitor = _mapper.Map<visitor>(createVisitorDto);

        // Set default verification status
        visitor.VerificationStatus = "Pending";

        _context.visitors.Add(visitor);
        await _context.SaveChangesAsync();

        // Convert saved entity into response DTO
        var response = _mapper.Map<VisitorResponseDto>(visitor);

        return CreatedAtAction(
            nameof(GetVisitor),
            new { id = visitor.VisitorID },
            response
        );
    }

    // PUT: api/Visitors/5
    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateVisitor(
        int id,
        UpdateVisitorDto updateVisitorDto)
    {
        var visitor = await _context.visitors.FindAsync(id);

        if (visitor == null)
        {
            return NotFound("Visitor not found.");
        }

        _mapper.Map(updateVisitorDto, visitor);

        await _context.SaveChangesAsync();

        return Ok("Visitor information successfully updated.");
    }

    // DELETE: api/Visitors/5
    [HttpDelete("{id}")]
    public async Task<IActionResult> DeleteVisitor(int id)
    {
        var visitor = await _context.visitors.FindAsync(id);
    
        if (visitor == null)
        {
            return NotFound("Visitor not found.");
        }
    
        if (visitor.VerificationStatus == "Inactive")
        {
            return BadRequest("Visitor is already inactive.");
        }
    
        visitor.VerificationStatus = "Inactive";
    
        await _context.SaveChangesAsync();
    
        return Ok("Visitor successfully deactivated.");
    }
    
}
