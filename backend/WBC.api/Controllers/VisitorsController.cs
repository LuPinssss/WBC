using System.Security.Claims;
using AutoMapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WBC.api.Data;
using WBC.api.Models.DTOs;
using WBC.api.Models.Entities;
using WBC.api.Services;

namespace WBC.api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class VisitorsController : ControllerBase
{
    private readonly WbcDbContext _context;
    private readonly IMapper _mapper;
    private readonly IEncryptionService _encryptionService;
    private readonly AuditLogService _auditLogService;

    public VisitorsController(
        WbcDbContext context,
        IMapper mapper,
        IEncryptionService encryptionService,
        AuditLogService auditLogService)
    {
        _context = context;
        _mapper = mapper;
        _encryptionService = encryptionService;
        _auditLogService = auditLogService;
    }

    private int? GetCurrentUserID()
    {
        var userID = User.FindFirstValue(ClaimTypes.NameIdentifier);

        return int.TryParse(userID, out var id) ? id : null;
    }

    private bool IsStaff()
    {
        return User.IsInRole("Super Admin") ||
               User.IsInRole("Administrator") ||
               User.IsInRole("Personnel");
    }

    // GET: api/Visitors
    // Staff only
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpGet]
    public async Task<ActionResult<IEnumerable<VisitorResponseDto>>> GetVisitors()
    {
        var visitors = await _context.visitors.ToListAsync();

        return Ok(_mapper.Map<IEnumerable<VisitorResponseDto>>(visitors));
    }

    // GET: api/Visitors/5
    // Staff can view any visitor; visitors can view only their own profile.
    [Authorize]
    [HttpGet("{id}")]
    public async Task<ActionResult<VisitorResponseDto>> GetVisitor(int id)
    {
        var visitor = await _context.visitors.FindAsync(id);

        if (visitor == null)
            return NotFound(new { message = "Visitor not found." });

        if (!IsStaff())
        {
            var currentUserID = GetCurrentUserID();

            if (currentUserID == null ||
                visitor.UserID != currentUserID.Value)
                return Forbid();
        }

        return Ok(_mapper.Map<VisitorResponseDto>(visitor));
    }

    // GET: api/Visitors/5/verification-id
    // Staff only: retrieve decrypted visitor ID for identity verification.
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpGet("{id}/verification-id")]
    public async Task<IActionResult> GetVisitorVerificationID(int id)
    {
        var visitor = await _context.visitors
            .AsNoTracking()
            .FirstOrDefaultAsync(v => v.VisitorID == id);

        if (visitor == null)
        {
            return NotFound(new
            {
                message = "Visitor not found."
            });
        }

        if (string.IsNullOrWhiteSpace(visitor.ValidIDNumber))
        {
            return NotFound(new
            {
                message = "Visitor ID information is not available."
            });
        }

        try
        {
            var decryptedID = _encryptionService.Decrypt(
                visitor.ValidIDNumber
            );

            var currentUserID = GetCurrentUserID();
            
            await _auditLogService.LogAsync(
                currentUserID,
                "VIEW_VERIFICATION_ID",
                "Visitor",
                visitor.VisitorID,
                "Staff member viewed the visitor's decrypted identification number."
            );

            return Ok(new
            {
                visitor.VisitorID,
                visitor.FirstName,
                visitor.LastName,
                visitor.ValidIDType,
                ValidIDNumber = decryptedID,
                visitor.VerificationStatus
            });
        }
        catch (FormatException)
        {
            return StatusCode(500, new
            {
                message = "Visitor ID data is not stored in the expected encrypted format."
            });
        }
        catch (System.Security.Cryptography.CryptographicException)
        {
            return StatusCode(500, new
            {
                message = "Visitor ID could not be decrypted. Check the encryption key or stored data."
            });
        }
    }
    // Visitor profiles are created during AuthController.Register().
    // No separate public creation endpoint is provided.

    // PUT: api/Visitors/5
    // Super Admin and Administrator can update any profile.
    // Visitors can update only their own profile.
    [Authorize]
    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateVisitor(
        int id,
        UpdateVisitorDto updateVisitorDto)
    {
        var visitor = await _context.visitors
            .FirstOrDefaultAsync(v => v.VisitorID == id);

        if (visitor == null)
            return NotFound(new { message = "Visitor not found." });

        var isManager =
            User.IsInRole("Super Admin") ||
            User.IsInRole("Administrator");

        if (!isManager)
        {
            var currentUserID = GetCurrentUserID();

            if (currentUserID == null ||
                visitor.UserID != currentUserID.Value)
                return Forbid();
        }

        if (string.IsNullOrWhiteSpace(updateVisitorDto.FirstName) ||
            string.IsNullOrWhiteSpace(updateVisitorDto.LastName) ||
            string.IsNullOrWhiteSpace(updateVisitorDto.ContactNumber))
        {
            return BadRequest(new
            {
                message = "First name, last name, and contact number are required."
            });
        }

        // ID type and ID number must be provided together.
        bool hasIDType =
            !string.IsNullOrWhiteSpace(updateVisitorDto.ValidIDType);

        bool hasIDNumber =
            !string.IsNullOrWhiteSpace(updateVisitorDto.ValidIDNumber);

        if (hasIDType != hasIDNumber)
        {
            return BadRequest(new
            {
                message = "Both ID type and ID number must be provided together."
            });
        }

        visitor.FirstName = updateVisitorDto.FirstName.Trim();
        visitor.LastName = updateVisitorDto.LastName.Trim();
        visitor.ContactNumber = updateVisitorDto.ContactNumber.Trim();

        visitor.RelationshipToPrisoner =
            updateVisitorDto.RelationshipToPrisoner?.Trim();

        // Only replace ID information when both fields are provided.
        if (hasIDType && hasIDNumber)
        {
            var idType = updateVisitorDto.ValidIDType!.Trim();
            var idNumber = updateVisitorDto.ValidIDNumber!.Trim();

            if (idType.Length > 50 || idNumber.Length > 100)
            {
                return BadRequest(new
                {
                    message = "ID type or ID number exceeds the allowed length."
                });
            }

            visitor.ValidIDType = idType;

            visitor.ValidIDNumber =
                _encryptionService.Encrypt(idNumber);

            // Changed identification requires re-verification.
            visitor.VerificationStatus = "Pending";
        }

        await _context.SaveChangesAsync();

        return Ok(new
        {
            message = "Visitor information successfully updated."
        });
    }

    // DELETE: api/Visitors/5
    // Super Admin and Administrator only.
    // Deactivates the associated user account.
    [Authorize(Roles = "Super Admin,Administrator")]
    [HttpDelete("{id}")]
    public async Task<IActionResult> DeleteVisitor(int id)
    {
        var visitor = await _context.visitors
            .Include(v => v.User)
            .FirstOrDefaultAsync(v => v.VisitorID == id);

        if (visitor == null)
            return NotFound(new { message = "Visitor not found." });

        if (visitor.User == null)
            return BadRequest(new
            {
                message = "Visitor has no associated user account."
            });

        if (visitor.User.IsActive != true)
            return BadRequest(new
            {
                message = "Visitor account is already inactive."
            });

        visitor.User.IsActive = false;

        await _context.SaveChangesAsync();

        return Ok(new
        {
            message = "Visitor account successfully deactivated."
        });
    }
}
