using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using MySqlConnector;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.RateLimiting;
using WBC.api.Services;
using WBC.api.Data;
using WBC.api.Models.DTOs.Auth;
using WBC.api.Models.Entities;

namespace WBC.api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly WbcDbContext _context;
    private readonly IPasswordHasher<user> _passwordHasher;
    private readonly IConfiguration _configuration;
    private readonly IEncryptionService _encryptionService;

    public AuthController(
        WbcDbContext context,
        IPasswordHasher<user> passwordHasher,
        IConfiguration configuration,
        IEncryptionService encryptionService)
    {
        _context = context;
        _passwordHasher = passwordHasher;
        _configuration = configuration;
        _encryptionService = encryptionService;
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
                IsActive = true,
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

            var token = GenerateJwtToken(newUser, visitorRole.RoleName);

            return Ok(new AuthResponseDto
            {
                Token = token,
                UserID = newUser.UserID,
                FirstName = newUser.FirstName,
                LastName = newUser.LastName,
                Email = newUser.Email,
                Role = visitorRole.RoleName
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

            if (existingUser == null || existingUser.IsActive != true)
            {
                await transaction.RollbackAsync();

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
