using AutoMapper;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WBC.api.Data;
using WBC.api.Models.DTOs;
using Microsoft.AspNetCore.Authorization;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "Super Admin")]
public class RolesController : ControllerBase
{
    private readonly WbcDbContext _context;
    private readonly IMapper _mapper;

    public RolesController(WbcDbContext context, IMapper mapper)
    {
        _context = context;
        _mapper = mapper;
    }

    // GET: api/Roles
    [HttpGet]
    public async Task<ActionResult<IEnumerable<RoleResponseDto>>> GetRoles()
    {
        var roles = await _context.roles.ToListAsync();

        return Ok(_mapper.Map<IEnumerable<RoleResponseDto>>(roles));
    }

    // GET: api/Roles/1
    [HttpGet("{id}")]
    public async Task<ActionResult<RoleResponseDto>> GetRoleById(int id)
    {
        var role = await _context.roles
            .FirstOrDefaultAsync(r => r.RoleID == id);

        if (role == null)
            return NotFound(new { message = "Role not found." });

        return Ok(_mapper.Map<RoleResponseDto>(role));
    }
}
