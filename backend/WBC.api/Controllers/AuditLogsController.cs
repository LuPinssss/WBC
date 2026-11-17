
using AutoMapper;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WBC.api.Data;
using WBC.api.Models.DTOs;
using Microsoft.AspNetCore.Authorization;

namespace WBC.api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "Super Admin")]
public class AuditLogsController : ControllerBase
{
    private readonly WbcDbContext _context;
    private readonly IMapper _mapper;

    public AuditLogsController(
        WbcDbContext context,
        IMapper mapper)
    {
        _context = context;
        _mapper = mapper;
    }

    // GET: api/AuditLogs
    [HttpGet]
    public async Task<IActionResult> GetAll()
    {
        var logs = await _context.auditlogs
            .Include(a => a.User)
            .OrderByDescending(a => a.CreatedAt)
            .ToListAsync();

        var response = _mapper.Map<List<AuditLogResponseDto>>(logs);

        return Ok(response);
    }

    // GET: api/AuditLogs/5
    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(int id)
    {
        var log = await _context.auditlogs
            .Include(a => a.User)
            .FirstOrDefaultAsync(a => a.AuditLogID == id);

        if (log == null)
        {
            return NotFound(new
            {
                message = "Audit log not found."
            });
        }

        var response = _mapper.Map<AuditLogResponseDto>(log);

        return Ok(response);
    }
}
