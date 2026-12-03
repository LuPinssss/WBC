using System.Security.Claims;
using System.Text.Json;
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
        var visitors = await _context.visitors
            .AsNoTracking()
            .Include(v => v.User)
            .OrderByDescending(v => v.CreatedAt)
            .ToListAsync();

        var dtos = _mapper.Map<List<VisitorResponseDto>>(visitors);
        await AttachRejectionReasonsAsync(dtos);

        return Ok(dtos);
    }

    // GET: api/Visitors/me
    // Authenticated visitor's own profile and verification status.
    [Authorize(Roles = "Visitor")]
    [HttpGet("me")]
    public async Task<ActionResult<VisitorResponseDto>> GetMyProfile()
    {
        var currentUserID = GetCurrentUserID();

        if (currentUserID == null)
            return Unauthorized();

        var visitor = await _context.visitors
            .AsNoTracking()
            .Include(v => v.User)
            .FirstOrDefaultAsync(v => v.UserID == currentUserID.Value);

        if (visitor == null)
            return NotFound(new { message = "Visitor profile not found." });

        var dto = _mapper.Map<VisitorResponseDto>(visitor);
        await AttachRejectionReasonsAsync(new List<VisitorResponseDto> { dto });

        return Ok(dto);
    }

    // GET: api/Visitors/5
    // Staff can view any visitor; visitors can view only their own profile.
    [Authorize]
    [HttpGet("{id}")]
    public async Task<ActionResult<VisitorResponseDto>> GetVisitor(int id)
    {
        var visitor = await _context.visitors
            .AsNoTracking()
            .Include(v => v.User)
            .FirstOrDefaultAsync(v => v.VisitorID == id);

        if (visitor == null)
            return NotFound(new { message = "Visitor not found." });

        if (!IsStaff())
        {
            var currentUserID = GetCurrentUserID();

            if (currentUserID == null ||
                visitor.UserID != currentUserID.Value)
                return Forbid();
        }

        var dto = _mapper.Map<VisitorResponseDto>(visitor);
        await AttachRejectionReasonsAsync(new List<VisitorResponseDto> { dto });

        return Ok(dto);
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
            catch (Exception ex) when (ex is FormatException
                                    || ex is System.Security.Cryptography.CryptographicException)
            {
                return Conflict(new {
                    code = "VISITOR_ID_UNREADABLE",
                    message = "Stored ID can't be read. Re-enter it in the visitor's profile."
                });
            }
    }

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

    public sealed class UpdateVisitorVerificationDto
    {
        public string Status { get; set; } = string.Empty;
        public string? Reason { get; set; }
    }

    // PUT: api/Visitors/5/verification
    // Super Admin or Administrator updates a visitor's verification status (Pending, Verified, Rejected).
    [Authorize(Roles = "Super Admin,Administrator")]
    [HttpPut("{id}/verification")]
    public async Task<ActionResult<VisitorResponseDto>> UpdateVisitorVerification(
        int id,
        UpdateVisitorVerificationDto dto)
    {
        var normalized = (dto.Status ?? string.Empty).Trim();
        string? canonical = normalized.ToLowerInvariant() switch
        {
            "verified" => "Verified",
            "approved" => "Verified",
            "pending" => "Pending",
            "rejected" => "Rejected",
            _ => null
        };

        if (canonical == null)
        {
            return BadRequest(new
            {
                message = "Verification status must be Pending, Verified, or Rejected."
            });
        }

        var cleanReason = (dto.Reason ?? string.Empty).Trim();
        if (canonical == "Rejected" && string.IsNullOrWhiteSpace(cleanReason))
        {
            return BadRequest(new
            {
                message = "A rejection reason is required when rejecting a visitor account."
            });
        }

        var visitor = await _context.visitors
            .Include(v => v.User)
            .FirstOrDefaultAsync(v => v.VisitorID == id);

        if (visitor == null)
            return NotFound(new { message = "Visitor not found." });

        var oldStatus = visitor.VerificationStatus;
        visitor.VerificationStatus = canonical;

        // New registrations start inactive; verifying a Pending/Rejected visitor
        // approves the account so they can sign in and book appointments.
        var activatedAccount = false;
        if (canonical == "Verified" &&
            (string.Equals(oldStatus, "Pending", StringComparison.OrdinalIgnoreCase) ||
             string.Equals(oldStatus, "Rejected", StringComparison.OrdinalIgnoreCase)) &&
            visitor.User != null &&
            visitor.User.IsActive != true)
        {
            visitor.User.IsActive = true;
            visitor.User.FailedLoginAttempts = 0;
            visitor.User.LockoutEnd = null;
            activatedAccount = true;
        }

        await _context.SaveChangesAsync();

        var auditDescription = JsonSerializer.Serialize(new
        {
            oldStatus,
            newStatus = canonical,
            reason = canonical == "Rejected" ? cleanReason : null,
            activatedAccount
        });

        await _auditLogService.LogAsync(
            GetCurrentUserID(),
            "VERIFY_VISITOR",
            "Visitor",
            visitor.VisitorID,
            auditDescription
        );

        var response = _mapper.Map<VisitorResponseDto>(visitor);
        if (canonical == "Rejected")
        {
            response.RejectionReason = cleanReason;
        }

        return Ok(response);
    }

    private async Task AttachRejectionReasonsAsync(List<VisitorResponseDto> dtos)
    {
        var rejectedIds = dtos
            .Where(d => string.Equals(d.VerificationStatus, "Rejected", StringComparison.OrdinalIgnoreCase))
            .Select(d => d.VisitorID)
            .Distinct()
            .ToList();

        if (rejectedIds.Count == 0) return;

        var logs = await _context.auditlogs
            .AsNoTracking()
            .Where(a => a.EntityName == "Visitor" &&
                        a.EntityID != null &&
                        rejectedIds.Contains(a.EntityID.Value) &&
                        (a.Action == "VERIFY_VISITOR" || a.Action == "REJECT_VISITOR"))
            .OrderByDescending(a => a.CreatedAt)
            .ThenByDescending(a => a.AuditLogID)
            .Select(a => new { EntityID = a.EntityID!.Value, a.Description })
            .ToListAsync();

        var reasonByVisitor = new Dictionary<int, string>();
        foreach (var log in logs)
        {
            if (reasonByVisitor.ContainsKey(log.EntityID)) continue;
            var reason = ExtractRejectionReason(log.Description);
            if (!string.IsNullOrWhiteSpace(reason))
            {
                reasonByVisitor[log.EntityID] = reason;
            }
        }

        foreach (var dto in dtos)
        {
            if (string.Equals(dto.VerificationStatus, "Rejected", StringComparison.OrdinalIgnoreCase) &&
                reasonByVisitor.TryGetValue(dto.VisitorID, out var reason))
            {
                dto.RejectionReason = reason;
            }
        }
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
            // Ignore non-JSON audit descriptions
        }
        return null;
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
