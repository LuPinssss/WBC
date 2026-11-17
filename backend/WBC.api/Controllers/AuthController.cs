using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;

using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

using WBC.api.Data;
using WBC.api.Models.DTOs.Auth;
using WBC.api.Models.Entities;
using Microsoft.AspNetCore.Authorization;

namespace WBC.api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly WbcDbContext _context;
    private readonly IPasswordHasher<user> _passwordHasher;
    private readonly IConfiguration _configuration;

    public AuthController(
        WbcDbContext context,
        IPasswordHasher<user> passwordHasher,
        IConfiguration configuration)
    {
        _context = context;
        _passwordHasher = passwordHasher;
        _configuration = configuration;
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
                RelationshipToPrisoner = dto.RelationshipToPrisoner,
                ValidIDType = dto.ValidIDType,
                ValidIDNumber = dto.ValidIDNumber,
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
        catch
        {
            await transaction.RollbackAsync();
            throw;
        }
    }

    // LOGIN
    [AllowAnonymous]
    [HttpPost("login")]
    public async Task<IActionResult> Login(LoginDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Email) ||
            string.IsNullOrWhiteSpace(dto.Password))
        {
            return BadRequest(new
            {
                message = "Email and password are required."
            });
        }

        var email = dto.Email.Trim().ToLowerInvariant();

        var existingUser = await _context.users
            .Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.Email == email);

        if (existingUser == null || existingUser.IsActive != true)
        {
            return Unauthorized(new
            {
                message = "Invalid email or password."
            });
        }

        var verificationResult = _passwordHasher.VerifyHashedPassword(
            existingUser,
            existingUser.PasswordHash,
            dto.Password
        );

        if (verificationResult == PasswordVerificationResult.Failed)
        {
            return Unauthorized(new
            {
                message = "Invalid email or password."
            });
        }

        if (verificationResult ==
            PasswordVerificationResult.SuccessRehashNeeded)
        {
            existingUser.PasswordHash = _passwordHasher.HashPassword(
                existingUser,
                dto.Password
            );

            await _context.SaveChangesAsync();
        }

        var token = GenerateJwtToken(
            existingUser,
            existingUser.Role.RoleName
        );

        return Ok(new AuthResponseDto
        {
            Token = token,
            UserID = existingUser.UserID,
            FirstName = existingUser.FirstName,
            LastName = existingUser.LastName,
            Email = existingUser.Email,
            Role = existingUser.Role.RoleName
        });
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
