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
[Authorize(Roles = "Super Admin,Administrator")]
public class UsersController : ControllerBase
{
    public sealed class AdminResetPasswordDto
    {
        public string NewPassword { get; set; } = string.Empty;
    }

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

    private bool IsSuperAdmin() => User.IsInRole("Super Admin");

    private bool IsAdministratorOnly() =>
        !IsSuperAdmin() && User.IsInRole("Administrator");

    private static bool IsSuperAdminRole(string? roleName) =>
        string.Equals(roleName, "Super Admin", StringComparison.OrdinalIgnoreCase);

    private static bool IsAdminManageableRole(string? roleName) =>
        string.Equals(roleName, "Personnel", StringComparison.OrdinalIgnoreCase) ||
        string.Equals(roleName, "Visitor", StringComparison.OrdinalIgnoreCase);

    private static bool IsStrongPassword(string password, out string error)
    {
        if (string.IsNullOrEmpty(password) || password.Length < 8 || password.Length > 128)
        {
            error = "Password must contain between 8 and 128 characters.";
            return false;
        }

        if (!password.Any(char.IsUpper) ||
            !password.Any(char.IsLower) ||
            !password.Any(char.IsDigit) ||
            !password.Any(ch => !char.IsLetterOrDigit(ch)))
        {
            error = "Password must include uppercase, lowercase, a number, and a special character.";
            return false;
        }

        error = string.Empty;
        return true;
    }

    // GET: api/Users/assignable-roles
    [HttpGet("assignable-roles")]
    public async Task<ActionResult<IEnumerable<RoleResponseDto>>> GetAssignableRoles()
    {
        var query = _context.roles.AsNoTracking();

        if (IsAdministratorOnly())
        {
            query = query.Where(r =>
                r.RoleName == "Personnel" || r.RoleName == "Visitor");
        }

        var roles = await query.OrderBy(r => r.RoleID).ToListAsync();
        return Ok(_mapper.Map<IEnumerable<RoleResponseDto>>(roles));
    }

    // GET: api/Users
    [HttpGet]
    public async Task<ActionResult<IEnumerable<UserResponseDto>>> GetUsers()
    {
        var query = _context.users
            .AsNoTracking()
            .Include(u => u.Role)
            .Include(u => u.visitor)
            .AsQueryable();

        if (IsAdministratorOnly())
        {
            query = query.Where(u =>
                u.Role.RoleName == "Personnel" || u.Role.RoleName == "Visitor");
        }

        var users = await query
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

        if (IsAdministratorOnly() && !IsAdminManageableRole(existingUser.Role?.RoleName))
        {
            return StatusCode(403, new
            {
                message = "Administrators can only view Personnel and Visitor accounts."
            });
        }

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

        if (!IsStrongPassword(dto.Password, out var passwordError))
        {
            return BadRequest(new { message = passwordError });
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

        var role = dto.RoleID > 0
            ? await _context.roles.FirstOrDefaultAsync(r => r.RoleID == dto.RoleID)
            : !string.IsNullOrWhiteSpace(dto.RoleName)
                ? await _context.roles.FirstOrDefaultAsync(r => r.RoleName.ToLower() == dto.RoleName.Trim().ToLower())
                : null;

        if (role == null)
            return BadRequest(new { message = "Invalid RoleID." });

        if (IsAdministratorOnly() && !IsAdminManageableRole(role.RoleName))
        {
            return StatusCode(403, new
            {
                message = "Administrators can only create Personnel or Visitor accounts."
            });
        }

        var newUser = _mapper.Map<user>(dto);

        newUser.FirstName = dto.FirstName.Trim();
        newUser.LastName = dto.LastName.Trim();
        newUser.Email = email;
        newUser.RoleID = role.RoleID;
        newUser.Role = role;
        newUser.PasswordHash =
            _passwordHasher.HashPassword(newUser, dto.Password);
        newUser.IsActive = dto.IsActive ?? true;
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

        // Protect Super Admin accounts from ordinary User Management modifications.
        if (IsSuperAdminRole(existingUser.Role?.RoleName))
        {
            return StatusCode(403, new
            {
                message = "Super Admin accounts are protected and cannot be modified through User Management."
            });
        }

        var currentUserID = GetCurrentUserID();

        if (IsAdministratorOnly())
        {
            if (currentUserID == id)
            {
                return StatusCode(403, new
                {
                    message = "Administrators cannot modify their own account through User Management."
                });
            }

            if (!IsAdminManageableRole(existingUser.Role?.RoleName))
            {
                return StatusCode(403, new
                {
                    message = "Administrators can only manage Personnel and Visitor accounts."
                });
            }
        }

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

        var role = dto.RoleID > 0
            ? await _context.roles.FirstOrDefaultAsync(r => r.RoleID == dto.RoleID)
            : !string.IsNullOrWhiteSpace(dto.RoleName)
                ? await _context.roles.FirstOrDefaultAsync(r => r.RoleName.ToLower() == dto.RoleName.Trim().ToLower())
                : existingUser.Role;

        if (role == null)
            return BadRequest(new { message = "Invalid RoleID." });

        if (IsAdministratorOnly() && !IsAdminManageableRole(role.RoleName))
        {
            return StatusCode(403, new
            {
                message = "Administrators can only assign Personnel or Visitor roles."
            });
        }

        // Prevent changing a user's own role.
        if (currentUserID == id &&
            existingUser.RoleID != role.RoleID)
        {
            return BadRequest(new
            {
                message = "You cannot change your own role."
            });
        }

        if (dto.IsActive.HasValue && currentUserID == id && !dto.IsActive.Value)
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
            // Update only permitted fields.
            existingUser.FirstName = dto.FirstName.Trim();
            existingUser.LastName = dto.LastName.Trim();
            existingUser.Email = email;
            existingUser.RoleID = role.RoleID;
            existingUser.Role = role;

            if (dto.IsActive.HasValue)
            {
                existingUser.IsActive = dto.IsActive.Value;
                if (dto.IsActive.Value)
                {
                    existingUser.FailedLoginAttempts = 0;
                    existingUser.LockoutEnd = null;
                }
            }

            if (existingUser.visitor != null)
            {
                existingUser.visitor.FirstName = existingUser.FirstName;
                existingUser.visitor.LastName = existingUser.LastName;
            }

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
    // because an Administrator or Super Admin is approving the account.
    [HttpPatch("{id}/activate")]
    public async Task<IActionResult> ActivateUser(int id)
    {
        var existingUser = await _context.users
            .Include(u => u.Role)
            .Include(u => u.visitor)
            .FirstOrDefaultAsync(u => u.UserID == id);

        if (existingUser == null)
            return NotFound(new { message = "User not found." });

        if (IsSuperAdminRole(existingUser.Role?.RoleName))
        {
            return StatusCode(403, new
            {
                message = "Super Admin accounts are protected and cannot be modified through User Management."
            });
        }

        if (IsAdministratorOnly() && !IsAdminManageableRole(existingUser.Role?.RoleName))
        {
            return StatusCode(403, new
            {
                message = "Administrators can only activate Personnel and Visitor accounts."
            });
        }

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
            .Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.UserID == id);

        if (existingUser == null)
            return NotFound(new { message = "User not found." });

        if (IsSuperAdminRole(existingUser.Role?.RoleName))
        {
            return StatusCode(403, new
            {
                message = "Super Admin accounts are protected and cannot be deactivated through User Management."
            });
        }

        if (IsAdministratorOnly() && !IsAdminManageableRole(existingUser.Role?.RoleName))
        {
            return StatusCode(403, new
            {
                message = "Administrators can only deactivate Personnel and Visitor accounts."
            });
        }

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

    // POST: api/Users/5/reset-password
    [Authorize(Roles = "Super Admin")]
    [HttpPost("{id}/reset-password")]
    public async Task<IActionResult> ResetUserPassword(int id, AdminResetPasswordDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.NewPassword))
        {
            return BadRequest(new { message = "New password is required." });
        }

        if (!IsStrongPassword(dto.NewPassword, out var passwordError))
        {
            return BadRequest(new { message = passwordError });
        }

        var existingUser = await _context.users
            .Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.UserID == id);

        if (existingUser == null)
            return NotFound(new { message = "User not found." });

        if (IsSuperAdminRole(existingUser.Role?.RoleName))
        {
            return StatusCode(403, new
            {
                message = "Super Admin accounts are protected and cannot be modified through User Management."
            });
        }

        existingUser.PasswordHash = _passwordHasher.HashPassword(existingUser, dto.NewPassword);
        existingUser.FailedLoginAttempts = 0;
        existingUser.LockoutEnd = null;

        await _context.SaveChangesAsync();

        await _auditLogService.LogAsync(
            GetCurrentUserID(),
            "RESET_PASSWORD",
            "User",
            existingUser.UserID,
            $"Reset password for user account: {existingUser.Email}"
        );

        return Ok(new { message = "Password reset successfully." });
    }
}
