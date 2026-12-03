using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
using MySqlConnector;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Caching.Memory;
using WBC.api.Services;
using WBC.api.Data;
using WBC.api.Models.DTOs;
using WBC.api.Models.DTOs.Auth;
using WBC.api.Models.Entities;

namespace WBC.api.Controllers;

public class ForgotPasswordDto
{
    public string Email { get; set; } = string.Empty;
}

public class ResetPasswordDto
{
    public string Email { get; set; } = string.Empty;
    public string Token { get; set; } = string.Empty;
    public string NewPassword { get; set; } = string.Empty;
}

public class ChangePasswordDto
{
    public string CurrentPassword { get; set; } = string.Empty;
    public string NewPassword { get; set; } = string.Empty;
    public string? ConfirmPassword { get; set; }
}

public class UpdateMyProfileDto
{
    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
}

public sealed record PasswordResetEntry(int UserId, string Token);

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly WbcDbContext _context;
    private readonly IPasswordHasher<user> _passwordHasher;
    private readonly IConfiguration _configuration;
    private readonly IEncryptionService _encryptionService;
    private readonly IMemoryCache _cache;
    private readonly AuditLogService _auditLogService;

    public AuthController(
        WbcDbContext context,
        IPasswordHasher<user> passwordHasher,
        IConfiguration configuration,
        IEncryptionService encryptionService,
        IMemoryCache cache,
        AuditLogService auditLogService)
    {
        _context = context;
        _passwordHasher = passwordHasher;
        _configuration = configuration;
        _encryptionService = encryptionService;
        _cache = cache;
        _auditLogService = auditLogService;
    }

    // REGISTER VISITOR
    [AllowAnonymous]
    [HttpPost("register")]
    public async Task<IActionResult> Register(RegisterVisitorDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.FirstName) ||
            string.IsNullOrWhiteSpace(dto.LastName) ||
            string.IsNullOrWhiteSpace(dto.Email) ||
            string.IsNullOrWhiteSpace(dto.Password) ||
            string.IsNullOrWhiteSpace(dto.ContactNumber))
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
            .AnyAsync(u => u.Email == email);

        if (emailExists)
        {
            return Conflict(new
            {
                message = "Email is already registered."
            });
        }

        // Public registration always uses the Visitor role.
        var visitorRole = await _context.roles
            .FirstOrDefaultAsync(r => r.RoleName == "Visitor");

        if (visitorRole == null)
        {
            return StatusCode(500, new
            {
                message = "Visitor role is not configured."
            });
        }

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        try
        {
            var newUser = new user
            {
                RoleID = visitorRole.RoleID,
                Role = visitorRole,
                FirstName = dto.FirstName.Trim(),
                LastName = dto.LastName.Trim(),
                Email = email,
                // Visitor accounts stay inactive until a Super Admin verifies them.
                IsActive = false,
                CreatedAt = DateTime.UtcNow
            };

            newUser.PasswordHash = _passwordHasher.HashPassword(
                newUser,
                dto.Password
            );

            _context.users.Add(newUser);
            await _context.SaveChangesAsync();

            var newVisitor = new visitor
            {
                UserID = newUser.UserID,
                User = newUser,
                FirstName = dto.FirstName.Trim(),
                LastName = dto.LastName.Trim(),
                ContactNumber = dto.ContactNumber.Trim(),
                RelationshipToPrisoner = dto.RelationshipToPrisoner?.Trim(),
                ValidIDType = dto.ValidIDType.Trim(),
                ValidIDNumber = _encryptionService.Encrypt(
                    dto.ValidIDNumber.Trim()
                ),
                VerificationStatus = "Pending",
                CreatedAt = DateTime.UtcNow
            };

            _context.visitors.Add(newVisitor);
            await _context.SaveChangesAsync();

            await transaction.CommitAsync();

            // The account is inactive, so no token is issued. The visitor can
            // sign in once an Administrator or Super Admin verifies the account.
            return Ok(new
            {
                message = "Registration successful. Your account is pending verification by an Administrator or Super Admin. You can sign in once it has been approved.",
                requiresApproval = true,
                userID = newUser.UserID,
                email = newUser.Email,
                role = visitorRole.RoleName
            });
        }
        catch (DbUpdateException ex)
            when (ex.GetBaseException() is MySqlException mysqlException
                  && mysqlException.Number == 1062)
        {
            await transaction.RollbackAsync();

            return Conflict(new
            {
                message = "Unable to complete registration. Please check your information and try again."
            });
        }
        catch
        {
            await transaction.RollbackAsync();
            throw;
        }
    }

    // LOGIN
    [AllowAnonymous]
    [EnableRateLimiting("LoginPolicy")]
    [HttpPost("login")]
    public async Task<IActionResult> Login(LoginDto dto)
    {
        const int MaxFailedAttempts = 5;
        const int LockoutMinutes = 15;

        if (string.IsNullOrWhiteSpace(dto.Email) ||
            string.IsNullOrWhiteSpace(dto.Password))
        {
            return BadRequest(new
            {
                message = "Email and password are required."
            });
        }

        var email = dto.Email.Trim().ToLowerInvariant();

        // Find the account ID first.
        var userID = await _context.users
            .AsNoTracking()
            .Where(u => u.Email == email)
            .Select(u => (int?)u.UserID)
            .FirstOrDefaultAsync();

        if (userID == null)
        {
            return Unauthorized(new
            {
                message = "Invalid email or password, or account temporarily locked."
            });
        }

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        try
        {
            // Lock the account row to prevent concurrent counter updates.
            var lockedUsers = await _context.users
                .FromSqlInterpolated(
                    $"SELECT * FROM users WHERE UserID = {userID.Value} FOR UPDATE"
                )
                .AsNoTracking()
                .ToListAsync();

            var existingUser = lockedUsers.SingleOrDefault();

            if (existingUser == null)
            {
                await transaction.RollbackAsync();

                return Unauthorized(new
                {
                    message = "Invalid email or password, or account temporarily locked."
                });
            }

            if (existingUser.IsActive != true)
            {
                await transaction.RollbackAsync();

                // Only reveal the reason after the correct password is supplied,
                // so inactive accounts cannot be enumerated.
                var inactivePasswordCheck =
                    _passwordHasher.VerifyHashedPassword(
                        existingUser,
                        existingUser.PasswordHash,
                        dto.Password
                    );

                if (inactivePasswordCheck != PasswordVerificationResult.Failed)
                {
                    var visitorRow = await _context.visitors
                        .AsNoTracking()
                        .Where(v => v.UserID == existingUser.UserID)
                        .Select(v => new { v.VisitorID, v.VerificationStatus })
                        .FirstOrDefaultAsync();

                    var verificationStatus = visitorRow?.VerificationStatus;

                    if (string.Equals(verificationStatus, "Pending",
                            StringComparison.OrdinalIgnoreCase))
                    {
                        return StatusCode(403, new
                        {
                            code = "ACCOUNT_PENDING_APPROVAL",
                            message = "Your account is pending verification by an Administrator or Super Admin. You can sign in once it has been approved."
                        });
                    }

                    if (string.Equals(verificationStatus, "Rejected",
                            StringComparison.OrdinalIgnoreCase))
                    {
                        string? rejectionReason = null;
                        if (visitorRow != null)
                        {
                            var rejectLog = await _context.auditlogs
                                .AsNoTracking()
                                .Where(a => a.EntityName == "Visitor" &&
                                            a.EntityID == visitorRow.VisitorID &&
                                            (a.Action == "VERIFY_VISITOR" || a.Action == "REJECT_VISITOR"))
                                .OrderByDescending(a => a.CreatedAt)
                                .ThenByDescending(a => a.AuditLogID)
                                .Select(a => a.Description)
                                .FirstOrDefaultAsync();

                            rejectionReason = ExtractRejectionReason(rejectLog);
                        }

                        return StatusCode(403, new
                        {
                            code = "ACCOUNT_REJECTED",
                            reason = rejectionReason,
                            message = string.IsNullOrWhiteSpace(rejectionReason)
                                ? "Your account verification was not approved. Please contact facility staff."
                                : $"Your account verification was not approved. Reason: {rejectionReason}"
                        });
                    }
                }

                return Unauthorized(new
                {
                    message = "Invalid email or password, or account temporarily locked."
                });
            }

            // Check whether the account is currently locked.
            var now = DateTime.UtcNow;

            if (existingUser.LockoutEnd.HasValue)
            {
                if (existingUser.LockoutEnd.Value > now)
                {
                    await transaction.RollbackAsync();

                    return Unauthorized(new
                    {
                        message = "Invalid email or password, or account temporarily locked."
                    });
                }

                // Previous lockout has expired.
                existingUser.LockoutEnd = null;
                existingUser.FailedLoginAttempts = 0;
            }

            // Verify password.
            var verificationResult =
                _passwordHasher.VerifyHashedPassword(
                    existingUser,
                    existingUser.PasswordHash,
                    dto.Password
                );

            if (verificationResult == PasswordVerificationResult.Failed)
            {
                existingUser.FailedLoginAttempts++;

                if (existingUser.FailedLoginAttempts >= MaxFailedAttempts)
                {
                    existingUser.LockoutEnd =
                        now.AddMinutes(LockoutMinutes);
                }

                _context.users.Update(existingUser);
                await _context.SaveChangesAsync();

                await transaction.CommitAsync();

                return Unauthorized(new
                {
                    message = existingUser.LockoutEnd.HasValue
                        ? "Invalid email or password, or account temporarily locked."
                        : "Invalid email or password."
                });
            }

            // Successful login: reset failed attempts.
            existingUser.FailedLoginAttempts = 0;
            existingUser.LockoutEnd = null;

            // Rehash password when required.
            if (verificationResult ==
                PasswordVerificationResult.SuccessRehashNeeded)
            {
                existingUser.PasswordHash =
                    _passwordHasher.HashPassword(
                        existingUser,
                        dto.Password
                    );
            }

            _context.users.Update(existingUser);
            await _context.SaveChangesAsync();

            // Load the user's role.
            var role = await _context.roles
                .AsNoTracking()
                .FirstOrDefaultAsync(r =>
                    r.RoleID == existingUser.RoleID);

            if (role == null)
            {
                await transaction.RollbackAsync();

                return StatusCode(500, new
                {
                    message = "User role is not configured."
                });
            }

            await transaction.CommitAsync();

            var token = GenerateJwtToken(
                existingUser,
                role.RoleName
            );

            return Ok(new AuthResponseDto
            {
                Token = token,
                UserID = existingUser.UserID,
                FirstName = existingUser.FirstName,
                LastName = existingUser.LastName,
                Email = existingUser.Email,
                Role = role.RoleName
            });
        }
        catch
        {
            await transaction.RollbackAsync();
            throw;
        }
    }

    // FORGOT PASSWORD
    [AllowAnonymous]
    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword(ForgotPasswordDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Email))
        {
            return BadRequest(new { message = "Email is required." });
        }

        var email = dto.Email.Trim().ToLowerInvariant();
        var existingUser = await _context.users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Email == email && u.IsActive == true);

        if (existingUser == null)
        {
            return Ok(new
            {
                message = "If an active account matches that email, a password reset token has been generated."
            });
        }

        var rawToken = Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
        var cacheKey = $"pwd_reset:{email}";

        _cache.Set(
            cacheKey,
            new PasswordResetEntry(existingUser.UserID, rawToken),
            TimeSpan.FromMinutes(15)
        );

        return Ok(new
        {
            message = "Reset token generated. Valid for 15 minutes.",
            resetToken = rawToken,
            expiresInMinutes = 15
        });
    }

    // RESET PASSWORD
    [AllowAnonymous]
    [HttpPost("reset-password")]
    public async Task<IActionResult> ResetPassword(ResetPasswordDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Email) ||
            string.IsNullOrWhiteSpace(dto.Token) ||
            string.IsNullOrWhiteSpace(dto.NewPassword))
        {
            return BadRequest(new
            {
                message = "Email, reset token, and new password are required."
            });
        }

        if (dto.NewPassword.Length < 8)
        {
            return BadRequest(new
            {
                message = "New password must contain at least 8 characters."
            });
        }

        var email = dto.Email.Trim().ToLowerInvariant();
        var cacheKey = $"pwd_reset:{email}";

        if (!_cache.TryGetValue(cacheKey, out PasswordResetEntry? entry) ||
            entry is null ||
            !string.Equals(entry.Token, dto.Token.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            return BadRequest(new
            {
                message = "Invalid or expired password reset token."
            });
        }

        var targetUserId = entry.UserId;

        var account = await _context.users
            .FirstOrDefaultAsync(u => u.UserID == targetUserId && u.IsActive == true);

        if (account == null)
        {
            return NotFound(new { message = "Account not found." });
        }

        account.PasswordHash = _passwordHasher.HashPassword(account, dto.NewPassword);
        account.FailedLoginAttempts = 0;
        account.LockoutEnd = null;

        await _context.SaveChangesAsync();
        _cache.Remove(cacheKey);

        return Ok(new
        {
            message = "Password has been reset successfully. You can now sign in."
        });
    }

    // CURRENT USER PROFILE
    [Authorize]
    [HttpGet("me")]
    public async Task<ActionResult<UserResponseDto>> GetCurrentUser()
    {
        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdClaim, out var userId))
        {
            return Unauthorized();
        }

        var existingUser = await _context.users
            .AsNoTracking()
            .Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.UserID == userId);

        if (existingUser == null)
        {
            return NotFound(new { message = "User account not found." });
        }

        return Ok(new UserResponseDto
        {
            UserID = existingUser.UserID,
            RoleID = existingUser.RoleID,
            RoleName = existingUser.Role?.RoleName ?? string.Empty,
            FirstName = existingUser.FirstName,
            LastName = existingUser.LastName,
            Email = existingUser.Email,
            IsActive = existingUser.IsActive,
            FailedLoginAttempts = existingUser.FailedLoginAttempts,
            LockoutEnd = existingUser.LockoutEnd,
            CreatedAt = existingUser.CreatedAt
        });
    }

    // UPDATE CURRENT USER PROFILE (permitted personal info only; never alters RoleID or IsActive)
    [Authorize]
    [HttpPut("me")]
    public async Task<ActionResult<UserResponseDto>> UpdateCurrentUser(UpdateMyProfileDto dto)
    {
        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdClaim, out var userId))
        {
            return Unauthorized();
        }

        if (string.IsNullOrWhiteSpace(dto.FirstName) ||
            string.IsNullOrWhiteSpace(dto.LastName) ||
            string.IsNullOrWhiteSpace(dto.Email))
        {
            return BadRequest(new
            {
                message = "First name, last name, and email are required."
            });
        }

        var firstName = dto.FirstName.Trim();
        var lastName = dto.LastName.Trim();
        var email = dto.Email.Trim().ToLowerInvariant();

        if (firstName.Length < 2 || lastName.Length < 2)
        {
            return BadRequest(new
            {
                message = "First name and last name must each contain at least 2 characters."
            });
        }

        var existingUser = await _context.users
            .Include(u => u.Role)
            .Include(u => u.visitor)
            .FirstOrDefaultAsync(u => u.UserID == userId);

        if (existingUser == null)
        {
            return NotFound(new { message = "User account not found." });
        }

        if (existingUser.IsActive != true)
        {
            return Forbid();
        }

        // Visitors with verified accounts must use the profile update approval workflow.
        if (User.IsInRole("Visitor") &&
            existingUser.visitor != null &&
            string.Equals(existingUser.visitor.VerificationStatus, "Verified", StringComparison.OrdinalIgnoreCase))
        {
            return StatusCode(403, new
            {
                message = "Verified visitor profile changes must be submitted for staff approval."
            });
        }

        var emailInUse = await _context.users
            .AnyAsync(u => u.Email.ToLower() == email && u.UserID != userId);

        if (emailInUse)
        {
            return Conflict(new
            {
                message = "Email is already used by another account."
            });
        }

        var oldValues = new
        {
            existingUser.FirstName,
            existingUser.LastName,
            existingUser.Email
        };

        existingUser.FirstName = firstName;
        existingUser.LastName = lastName;
        existingUser.Email = email;

        if (existingUser.visitor != null)
        {
            existingUser.visitor.FirstName = firstName;
            existingUser.visitor.LastName = lastName;
        }

        await _context.SaveChangesAsync();

        await _auditLogService.LogAsync(
            userId,
            "UPDATE_PROFILE",
            "User",
            userId,
            JsonSerializer.Serialize(new
            {
                oldValues,
                newValues = new
                {
                    existingUser.FirstName,
                    existingUser.LastName,
                    existingUser.Email
                }
            })
        );

        return Ok(new UserResponseDto
        {
            UserID = existingUser.UserID,
            RoleID = existingUser.RoleID,
            RoleName = existingUser.Role?.RoleName ?? string.Empty,
            FirstName = existingUser.FirstName,
            LastName = existingUser.LastName,
            Email = existingUser.Email,
            IsActive = existingUser.IsActive,
            FailedLoginAttempts = existingUser.FailedLoginAttempts,
            LockoutEnd = existingUser.LockoutEnd,
            CreatedAt = existingUser.CreatedAt
        });
    }

    // CHANGE PASSWORD (authenticated user)
    [Authorize]
    [HttpPost("change-password")]
    public async Task<IActionResult> ChangePassword(ChangePasswordDto dto)
    {
        var userIdClaim = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdClaim, out var userId))
        {
            return Unauthorized();
        }

        if (string.IsNullOrWhiteSpace(dto.CurrentPassword) ||
            string.IsNullOrWhiteSpace(dto.NewPassword))
        {
            return BadRequest(new
            {
                message = "Current password and new password are required."
            });
        }

        if (dto.ConfirmPassword != null &&
            !string.Equals(dto.NewPassword, dto.ConfirmPassword, StringComparison.Ordinal))
        {
            return BadRequest(new
            {
                message = "New password and confirmation do not match."
            });
        }

        if (!IsStrongPassword(dto.NewPassword, out var passwordError))
        {
            return BadRequest(new { message = passwordError });
        }

        var existingUser = await _context.users
            .FirstOrDefaultAsync(u => u.UserID == userId);

        if (existingUser == null)
        {
            return NotFound(new { message = "User account not found." });
        }

        if (existingUser.IsActive != true)
        {
            return Forbid();
        }

        var verifyCurrent = _passwordHasher.VerifyHashedPassword(
            existingUser,
            existingUser.PasswordHash,
            dto.CurrentPassword
        );

        if (verifyCurrent == PasswordVerificationResult.Failed)
        {
            return BadRequest(new
            {
                message = "Current password is incorrect."
            });
        }

        if (string.Equals(dto.CurrentPassword, dto.NewPassword, StringComparison.Ordinal))
        {
            return BadRequest(new
            {
                message = "New password must be different from your current password."
            });
        }

        existingUser.PasswordHash = _passwordHasher.HashPassword(
            existingUser,
            dto.NewPassword
        );
        existingUser.FailedLoginAttempts = 0;
        existingUser.LockoutEnd = null;

        await _context.SaveChangesAsync();

        await _auditLogService.LogAsync(
            userId,
            "CHANGE_PASSWORD",
            "User",
            userId,
            $"User changed account password: {existingUser.Email}"
        );

        return Ok(new
        {
            message = "Password changed successfully."
        });
    }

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

    private static string? ExtractRejectionReason(string? description)
    {
        if (string.IsNullOrWhiteSpace(description)) return null;
        try
        {
            using var doc = JsonDocument.Parse(description);
            if (doc.RootElement.TryGetProperty("reason", out var el))
            {
                var r = el.GetString();
                if (!string.IsNullOrWhiteSpace(r)) return r.Trim();
            }
        }
        catch
        {
            // Ignore non-JSON audit entries
        }
        return null;
    }

    // GENERATE JWT
    private string GenerateJwtToken(user account, string role)
    {
        var securityKey = new SymmetricSecurityKey(
            Convert.FromBase64String(_configuration["Jwt:Key"]!)
        );

        var credentials = new SigningCredentials(
            securityKey,
            SecurityAlgorithms.HmacSha256
        );

        var claims = new[]
        {
            new Claim(
                ClaimTypes.NameIdentifier,
                account.UserID.ToString()
            ),
            new Claim(ClaimTypes.Name, account.FirstName),
            new Claim(ClaimTypes.Email, account.Email),
            new Claim(ClaimTypes.Role, role)
        };

        var token = new JwtSecurityToken(
            issuer: _configuration["Jwt:Issuer"],
            audience: _configuration["Jwt:Audience"],
            claims: claims,
            expires: DateTime.UtcNow.AddMinutes(60),
            signingCredentials: credentials
        );

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}