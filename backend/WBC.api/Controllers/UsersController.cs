using AutoMapper;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WBC.api.Data;
using WBC.api.Models.DTOs;
using WBC.api.Models.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "Super Admin")]
public class UsersController : ControllerBase
{
    private readonly WbcDbContext _context;
    private readonly IMapper _mapper;
    private readonly IPasswordHasher<user> _passwordHasher;
    public UsersController(WbcDbContext context, IMapper mapper,IPasswordHasher<user> passwordHasher)
    {
        _context = context;
        _mapper = mapper;
        _passwordHasher = passwordHasher;
    }

    // GET: api/Users
    [HttpGet]
    public async Task<ActionResult<IEnumerable<UserResponseDto>>> GetUsers()
    {
        var users = await _context.users
            .Include(u => u.Role)
            .ToListAsync();

        return Ok(_mapper.Map<IEnumerable<UserResponseDto>>(users));
    }

    // GET: api/Users/5
    [HttpGet("{id}")]
    public async Task<ActionResult<UserResponseDto>> GetUserById(int id)
    {
        var existingUser = await _context.users
            .Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.UserID == id);

        if (existingUser == null)
            return NotFound(new { message = "User not found." });

        return Ok(_mapper.Map<UserResponseDto>(existingUser));
    }

    // POST: api/Users
    [HttpPost]
    public async Task<ActionResult<UserResponseDto>> CreateUser(
        CreateUserDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.FirstName) ||
            string.IsNullOrWhiteSpace(dto.LastName) ||
            string.IsNullOrWhiteSpace(dto.Email) ||
            string.IsNullOrWhiteSpace(dto.Password))
        {
            return BadRequest(new
            {
                message = "All required fields must be provided."
            });
        }

        if (dto.Password.Length < 8)
        {
            return BadRequest(new
            {
                message = "Password must contain at least 8 characters."
            });
        }

        var emailExists = await _context.users
            .AnyAsync(u => u.Email == dto.Email);

        if (emailExists)
        {
            return Conflict(new
            {
                message = "Email is already registered."
            });
        }

        var role = await _context.roles
            .FirstOrDefaultAsync(r => r.RoleID == dto.RoleID);

        if (role == null)
        {
            return BadRequest(new { message = "Invalid RoleID." });
        }

        var newUser = _mapper.Map<user>(dto);

        newUser.PasswordHash =
            _passwordHasher.HashPassword(newUser, dto.Password);

        newUser.IsActive = true;
        newUser.CreatedAt = DateTime.UtcNow;
        newUser.Role = role;

        _context.users.Add(newUser);
        await _context.SaveChangesAsync();

        var response = _mapper.Map<UserResponseDto>(newUser);

        return CreatedAtAction(
            nameof(GetUserById),
            new { id = newUser.UserID },
            response
        );
    }

    // PUT: api/Users/5
    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateUser(
        int id,
        UpdateUserDto dto)
    {
        var existingUser = await _context.users
            .Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.UserID == id);

        if (existingUser == null)
            return NotFound(new { message = "User not found." });

        if (string.IsNullOrWhiteSpace(dto.FirstName) ||
            string.IsNullOrWhiteSpace(dto.LastName) ||
            string.IsNullOrWhiteSpace(dto.Email))
        {
            return BadRequest(new
            {
                message = "Required fields must not be empty."
            });
        }

        var emailExists = await _context.users
            .AnyAsync(u => u.Email == dto.Email && u.UserID != id);

        if (emailExists)
        {
            return Conflict(new
            {
                message = "Email is already used by another account."
            });
        }

        var role = await _context.roles
            .FirstOrDefaultAsync(r => r.RoleID == dto.RoleID);

        if (role == null)
        {
            return BadRequest(new { message = "Invalid RoleID." });
        }

        _mapper.Map(dto, existingUser);
        existingUser.Role = role;

        await _context.SaveChangesAsync();

        return Ok(_mapper.Map<UserResponseDto>(existingUser));
    }

    // DELETE: api/Users/5
    [HttpDelete("{id}")]
    public async Task<IActionResult> DeactivateUser(int id)
    {
        var existingUser = await _context.users
            .FirstOrDefaultAsync(u => u.UserID == id);

        if (existingUser == null)
            return NotFound(new { message = "User not found." });

        if (existingUser.IsActive == false)
        {
            return BadRequest(new
            {
                message = "User is already inactive."
            });
        }

        existingUser.IsActive = false;

        await _context.SaveChangesAsync();

        return Ok(new { message = "User deactivated successfully." });
    }
}
