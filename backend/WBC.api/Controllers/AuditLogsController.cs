using AutoMapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WBC.api.Data;
using WBC.api.Models.DTOs;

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

    // GET: api/AuditLogs?page=1&pageSize=20&sort=newest
    [HttpGet]
    public async Task<IActionResult> GetAll(
        int page = 1,
        int pageSize = 20,
        [FromQuery] string sort = "newest")
    {
        if (page < 1)
            page = 1;

        // Prevent excessively large requests.
        pageSize = Math.Clamp(pageSize, 1, 100);

        var baseQuery = _context.auditlogs
            .AsNoTracking()
            .Include(a => a.User);

        var query = string.Equals(sort, "oldest", StringComparison.OrdinalIgnoreCase)
            ? baseQuery.OrderBy(a => a.CreatedAt).ThenBy(a => a.AuditLogID)
            : baseQuery.OrderByDescending(a => a.CreatedAt).ThenByDescending(a => a.AuditLogID);

        var totalRecords = await query.CountAsync();

        var logs = await query
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();

        var response = _mapper.Map<List<AuditLogResponseDto>>(logs);

        return Ok(new
        {
            data = response,
            pagination = new
            {
                currentPage = page,
                pageSize,
                totalRecords,
                totalPages = (int)Math.Ceiling(
                    totalRecords / (double)pageSize
                )
            }
        });
    }

    // GET: api/AuditLogs/5
    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(int id)
    {
        var log = await _context.auditlogs
            .AsNoTracking()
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
