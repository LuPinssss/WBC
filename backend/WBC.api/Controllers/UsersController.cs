using System.Security.Claims;
using AutoMapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WBC.api.Data;
using WBC.api.Models.DTOs;
using WBC.api.Models.Entities;
using WBC.api.Services;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "Super Admin")]
public class UsersController : ControllerBase
{
    private readonly WbcDbContext _context;
    private readonly IMapper _mapper;
    private readonly IPasswordHasher<user> _passwordHasher;
    private readonly AuditLogService _auditLogService;

    public UsersController(
        WbcDbContext context,
        IMapper mapper,
        IPasswordHasher<user> passwordHasher,
        AuditLogService auditLogService)
    {
        _context = context;
        _mapper = mapper;
        _passwordHasher = passwordHasher;
        _auditLogService = auditLogService;
    }

    private int? GetCurrentUserID()
    {
        var userID = User.FindFirstValue(ClaimTypes.NameIdentifier);

        return int.TryParse(userID, out var id) ? id : null;
    }

    // GET: api/Users
    [HttpGet]
    public async Task<ActionResult<IEnumerable<UserResponseDto>>> GetUsers()
    {
        var users = await _context.users
            .AsNoTracking()
            .Include(u => u.Role)
            .Include(u => u.visitor)
            .OrderBy(u => u.LastName)
            .ToListAsync();

        return Ok(_mapper.Map<IEnumerable<UserResponseDto>>(users));
    }

    // GET: api/Users/5
    [HttpGet("{id}")]
    public async Task<ActionResult<UserResponseDto>> GetUserById(int id)
    {
        var existingUser = await _context.users
            .AsNoTracking()
            .Include(u => u.Role)
            .Include(u => u.visitor)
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

        var email = dto.Email.Trim().ToLowerInvariant();

        var emailExists = await _context.users
            .AnyAsync(u => u.Email.ToLower() == email);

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
            return BadRequest(new { message = "Invalid RoleID." });

        var newUser = _mapper.Map<user>(dto);

        newUser.FirstName = dto.FirstName.Trim();
        newUser.LastName = dto.LastName.Trim();
        newUser.Email = email;
        newUser.RoleID = role.RoleID;
        newUser.Role = role;
        newUser.PasswordHash =
            _passwordHasher.HashPassword(newUser, dto.Password);
        newUser.IsActive = true;
        newUser.CreatedAt = DateTime.UtcNow;

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        try
        {
            _context.users.Add(newUser);
            await _context.SaveChangesAsync();

            await _auditLogService.LogAsync(
                GetCurrentUserID(),
                "CREATE",
                "User",
                newUser.UserID,
                $"Created user account: {newUser.Email}"
            );

            await transaction.CommitAsync();

            var response = _mapper.Map<UserResponseDto>(newUser);

            return CreatedAtAction(
                nameof(GetUserById),
                new { id = newUser.UserID },
                response
            );
        }
        catch
        {
            await transaction.RollbackAsync();
            throw;
        }
    }

    // PUT: api/Users/5
    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateUser(
        int id,
        UpdateUserDto dto)
    {
        var existingUser = await _context.users
            .Include(u => u.Role)
            .Include(u => u.visitor)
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

        var email = dto.Email.Trim().ToLowerInvariant();

        var emailExists = await _context.users
            .AnyAsync(u => u.Email.ToLower() == email &&
                           u.UserID != id);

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
            return BadRequest(new { message = "Invalid RoleID." });

        var currentUserID = GetCurrentUserID();

        // Prevent the Super Admin from changing their own role.
        if (currentUserID == id &&
            existingUser.RoleID != role.RoleID)
        {
            return BadRequest(new
            {
                message = "You cannot change your own role."
            });
        }

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        try
        {
            // Update only permitted fields.
            existingUser.FirstName = dto.FirstName.Trim();
            existingUser.LastName = dto.LastName.Trim();
            existingUser.Email = email;
            existingUser.RoleID = role.RoleID;
            existingUser.Role = role;

            await _context.SaveChangesAsync();

            await _auditLogService.LogAsync(
                currentUserID,
                "UPDATE",
                "User",
                existingUser.UserID,
                $"Updated user account: {existingUser.Email}"
            );

            await transaction.CommitAsync();

            return Ok(_mapper.Map<UserResponseDto>(existingUser));
        }
        catch
        {
            await transaction.RollbackAsync();
            throw;
        }
    }

    // PATCH: api/Users/5/activate
    // Approves a pending account or restores a deactivated one. For a Visitor
    // whose ID check is still Pending, this also marks the visitor Verified,
    // because the Super Admin is approving the account.
    [HttpPatch("{id}/activate")]
    public async Task<IActionResult> ActivateUser(int id)
    {
        var existingUser = await _context.users
            .Include(u => u.visitor)
            .FirstOrDefaultAsync(u => u.UserID == id);

        if (existingUser == null)
            return NotFound(new { message = "User not found." });

        if (existingUser.IsActive == true)
        {
            return BadRequest(new
            {
                message = "User is already active."
            });
        }

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        try
        {
            existingUser.IsActive = true;
            existingUser.FailedLoginAttempts = 0;
            existingUser.LockoutEnd = null;

            var approvedVisitor = false;

            if (existingUser.visitor != null &&
                string.Equals(existingUser.visitor.VerificationStatus,
                    "Pending", StringComparison.OrdinalIgnoreCase))
            {
                existingUser.visitor.VerificationStatus = "Verified";
                approvedVisitor = true;
            }

            await _context.SaveChangesAsync();

            await _auditLogService.LogAsync(
                GetCurrentUserID(),
                "ACTIVATE",
                "User",
                existingUser.UserID,
                approvedVisitor
                    ? $"Activated and verified visitor account: {existingUser.Email}"
                    : $"Activated user account: {existingUser.Email}"
            );

            await transaction.CommitAsync();

            return Ok(new
            {
                message = "User activated successfully."
            });
        }
        catch
        {
            await transaction.RollbackAsync();
            throw;
        }
    }

    // PATCH: api/Users/5/deactivate
    [HttpPatch("{id}/deactivate")]
    public Task<IActionResult> DeactivateUserPatch(int id) =>
        DeactivateUser(id);

    // DELETE: api/Users/5
    [HttpDelete("{id}")]
    public async Task<IActionResult> DeactivateUser(int id)
    {
        var existingUser = await _context.users
            .FirstOrDefaultAsync(u => u.UserID == id);

        if (existingUser == null)
            return NotFound(new { message = "User not found." });

        if (existingUser.IsActive != true)
        {
            return BadRequest(new
            {
                message = "User is already inactive."
            });
        }

        var currentUserID = GetCurrentUserID();

        if (currentUserID == id)
        {
            return BadRequest(new
            {
                message = "You cannot deactivate your own account."
            });
        }

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        try
        {
            existingUser.IsActive = false;

            await _context.SaveChangesAsync();

            await _auditLogService.LogAsync(
                currentUserID,
                "DEACTIVATE",
                "User",
                existingUser.UserID,
                $"Deactivated user account: {existingUser.Email}"
            );

            await transaction.CommitAsync();

            return Ok(new
            {
                message = "User deactivated successfully."
            });
        }
        catch
        {
            await transaction.RollbackAsync();
            throw;
        }
    }
}
