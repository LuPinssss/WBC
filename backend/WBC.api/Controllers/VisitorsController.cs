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
            .Include(v => v.User)
            .FirstOrDefaultAsync(v => v.VisitorID == id);

        if (visitor == null)
            return NotFound(new { message = "Visitor not found." });

        var isStaffCaller = IsStaff();

        if (!isStaffCaller)
        {
            var currentUserID = GetCurrentUserID();

            if (currentUserID == null ||
                visitor.UserID != currentUserID.Value)
                return Forbid();

            if (string.Equals(visitor.VerificationStatus, "Verified", StringComparison.OrdinalIgnoreCase))
            {
                return StatusCode(403, new
                {
                    message = "Approved visitor profiles require staff approval for updates. Please submit a profile update request."
                });
            }

            var hasPendingProfileUpdate = await _context.visitorprofileupdaterequests
                .AnyAsync(r => r.VisitorID == visitor.VisitorID && r.Status == "Pending");
            if (hasPendingProfileUpdate)
            {
                return Conflict(new
                {
                    code = "PENDING_PROFILE_UPDATE",
                    message = "You already have a pending profile/ID update awaiting staff review. You can make changes again next week."
                });
            }

            var lastSubmittedUtc = await GetLatestVisitorChangeAtUtcAsync(visitor.VisitorID, visitor.UserID);
            if (lastSubmittedUtc.HasValue)
            {
                var nextAllowedAtUtc = lastSubmittedUtc.Value.Add(VisitorChangeCooldown);
                if (DateTime.UtcNow < nextAllowedAtUtc)
                {
                    return StatusCode(429, new
                    {
                        code = "WEEKLY_CHANGE_LIMIT",
                        message = $"You can only make account changes once per week. You can change again next week (starting {nextAllowedAtUtc:MMM dd, yyyy}).",
                        lastSubmittedAt = lastSubmittedUtc.Value,
                        nextAllowedAt = nextAllowedAtUtc
                    });
                }
            }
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

        var oldValues = new
        {
            visitor.FirstName,
            visitor.LastName,
            visitor.ContactNumber,
            visitor.RelationshipToPrisoner
        };

        visitor.FirstName = updateVisitorDto.FirstName.Trim();
        visitor.LastName = updateVisitorDto.LastName.Trim();
        visitor.ContactNumber = updateVisitorDto.ContactNumber.Trim();

        visitor.RelationshipToPrisoner =
            updateVisitorDto.RelationshipToPrisoner?.Trim();

        if (visitor.User != null)
        {
            visitor.User.FirstName = visitor.FirstName;
            visitor.User.LastName = visitor.LastName;
        }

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

        await _auditLogService.LogAsync(
            GetCurrentUserID(),
            "UPDATE",
            "Visitor",
            visitor.VisitorID,
            JsonSerializer.Serialize(new
            {
                oldValues,
                newValues = new
                {
                    visitor.FirstName,
                    visitor.LastName,
                    visitor.ContactNumber,
                    visitor.RelationshipToPrisoner
                }
            })
        );

        return Ok(new
        {
            message = "Visitor information successfully updated.",
            visitor = _mapper.Map<VisitorResponseDto>(visitor),
            cooldown = !isStaffCaller ? BuildCooldownInfo(DateTime.UtcNow) : null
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

        await _auditLogService.LogAsync(
            GetCurrentUserID(),
            "DEACTIVATE",
            "Visitor",
            visitor.VisitorID,
            JsonSerializer.Serialize(new
            {
                oldValues = new { isActive = true },
                newValues = new { isActive = false }
            })
        );

        return Ok(new
        {
            message = "Visitor account successfully deactivated."
        });
    }

    public sealed class SubmitProfileUpdateRequestDto
    {
        public string FirstName { get; set; } = string.Empty;
        public string LastName { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public string ContactNumber { get; set; } = string.Empty;
        public string? RelationshipToPrisoner { get; set; }
        public string? ValidIDType { get; set; }
        public string? ValidIDNumber { get; set; }
    }

    public sealed class DecideProfileUpdateRequestDto
    {
        public string? Reason { get; set; }
        public string? Remarks { get; set; }
    }

    private sealed record ProfileSnapshot(
        string FirstName,
        string LastName,
        string Email,
        string ContactNumber,
        string RelationshipToPrisoner,
        string ValidIDType = "",
        string ValidIDNumberMasked = "");

    private sealed record ProfileFieldDiff(
        string Field,
        string Label,
        string OldValue,
        string NewValue);

    private static readonly TimeSpan VisitorChangeCooldown = TimeSpan.FromDays(7);

    private static string MaskIdNumber(string? plainId)
    {
        var trimmed = plainId?.Trim() ?? string.Empty;
        if (string.IsNullOrEmpty(trimmed)) return string.Empty;
        if (trimmed.Length <= 4) return new string('*', trimmed.Length);
        return $"****{trimmed[^4..]}";
    }

    private string TryDecryptIdSafe(string? encryptedId)
    {
        if (string.IsNullOrWhiteSpace(encryptedId)) return string.Empty;
        try
        {
            return _encryptionService.Decrypt(encryptedId)?.Trim() ?? string.Empty;
        }
        catch
        {
            return string.Empty;
        }
    }

    private async Task<DateTime?> GetLatestVisitorChangeAtUtcAsync(int visitorId, int? visitorUserId)
    {
        var latestRequest = await _context.visitorprofileupdaterequests
            .AsNoTracking()
            .Where(r => r.VisitorID == visitorId)
            .OrderByDescending(r => r.SubmittedAt)
            .Select(r => (DateTime?)r.SubmittedAt)
            .FirstOrDefaultAsync();

        // Direct self-edits (allowed while the visitor is still unverified) also count toward the weekly limit.
        DateTime? latestSelfEdit = null;
        if (visitorUserId != null)
        {
            latestSelfEdit = await _context.auditlogs
                .AsNoTracking()
                .Where(a => a.EntityName == "Visitor" &&
                            a.EntityID == visitorId &&
                            a.Action == "UPDATE" &&
                            a.UserID == visitorUserId.Value)
                .OrderByDescending(a => a.CreatedAt)
                .Select(a => (DateTime?)a.CreatedAt)
                .FirstOrDefaultAsync();
        }

        var latest = latestRequest > latestSelfEdit || latestSelfEdit == null ? latestRequest : latestSelfEdit;

        return latest.HasValue
            ? DateTime.SpecifyKind(latest.Value, DateTimeKind.Utc)
            : null;
    }

    private static object BuildCooldownInfo(DateTime? lastSubmittedUtc)
    {
        if (!lastSubmittedUtc.HasValue)
        {
            return new
            {
                active = false,
                lastSubmittedAt = (DateTime?)null,
                nextAllowedAt = (DateTime?)null,
                daysRemaining = 0
            };
        }

        var nextAllowedAt = lastSubmittedUtc.Value.Add(VisitorChangeCooldown);
        var active = DateTime.UtcNow < nextAllowedAt;
        var daysRemaining = active
            ? Math.Max(1, (int)Math.Ceiling((nextAllowedAt - DateTime.UtcNow).TotalDays))
            : 0;

        return new
        {
            active,
            lastSubmittedAt = (DateTime?)lastSubmittedUtc.Value,
            nextAllowedAt = (DateTime?)nextAllowedAt,
            daysRemaining
        };
    }

    private static List<ProfileFieldDiff> ComputeProfileDiffs(ProfileSnapshot oldVal, ProfileSnapshot newVal)
    {
        var diffs = new List<ProfileFieldDiff>();

        var oldFull = $"{oldVal.FirstName} {oldVal.LastName}".Trim();
        var newFull = $"{newVal.FirstName} {newVal.LastName}".Trim();
        if (!string.Equals(oldFull, newFull, StringComparison.Ordinal))
        {
            diffs.Add(new ProfileFieldDiff("fullName", "Full Name", oldFull, newFull));
        }

        if (!string.Equals(oldVal.Email, newVal.Email, StringComparison.OrdinalIgnoreCase))
        {
            diffs.Add(new ProfileFieldDiff("email", "Email", oldVal.Email, newVal.Email));
        }

        if (!string.Equals(oldVal.ContactNumber, newVal.ContactNumber, StringComparison.Ordinal))
        {
            diffs.Add(new ProfileFieldDiff("contactNumber", "Contact Number", oldVal.ContactNumber, newVal.ContactNumber));
        }

        if (!string.Equals(oldVal.RelationshipToPrisoner, newVal.RelationshipToPrisoner, StringComparison.Ordinal))
        {
            diffs.Add(new ProfileFieldDiff(
                "relationshipToPrisoner",
                "Relationship to Prisoner",
                string.IsNullOrWhiteSpace(oldVal.RelationshipToPrisoner) ? "—" : oldVal.RelationshipToPrisoner,
                string.IsNullOrWhiteSpace(newVal.RelationshipToPrisoner) ? "—" : newVal.RelationshipToPrisoner));
        }

        if ((!string.IsNullOrWhiteSpace(oldVal.ValidIDType) || !string.IsNullOrWhiteSpace(newVal.ValidIDType)) &&
            !string.Equals(oldVal.ValidIDType, newVal.ValidIDType, StringComparison.Ordinal))
        {
            diffs.Add(new ProfileFieldDiff(
                "validIDType",
                "ID Type",
                string.IsNullOrWhiteSpace(oldVal.ValidIDType) ? "—" : oldVal.ValidIDType,
                string.IsNullOrWhiteSpace(newVal.ValidIDType) ? "—" : newVal.ValidIDType));
        }

        if ((!string.IsNullOrWhiteSpace(oldVal.ValidIDNumberMasked) || !string.IsNullOrWhiteSpace(newVal.ValidIDNumberMasked)) &&
            !string.Equals(oldVal.ValidIDNumberMasked, newVal.ValidIDNumberMasked, StringComparison.Ordinal))
        {
            diffs.Add(new ProfileFieldDiff(
                "validIDNumberMasked",
                "ID Number",
                string.IsNullOrWhiteSpace(oldVal.ValidIDNumberMasked) ? "—" : oldVal.ValidIDNumberMasked,
                string.IsNullOrWhiteSpace(newVal.ValidIDNumberMasked) ? "—" : newVal.ValidIDNumberMasked));
        }

        return diffs;
    }

    // Snapshots are stored as JSON objects (camelCase) in visitorprofileupdaterequests.
    private static ProfileSnapshot? ParseProfileSnapshot(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try
        {
            using var doc = JsonDocument.Parse(json);
            var el = doc.RootElement;
            if (el.ValueKind != JsonValueKind.Object) return null;

            string ReadStr(string prop)
            {
                if (el.TryGetProperty(prop, out var v) && v.ValueKind == JsonValueKind.String)
                    return v.GetString()?.Trim() ?? string.Empty;
                // Support PascalCase fallback
                var pascal = char.ToUpperInvariant(prop[0]) + prop[1..];
                if (el.TryGetProperty(pascal, out var pv) && pv.ValueKind == JsonValueKind.String)
                    return pv.GetString()?.Trim() ?? string.Empty;
                return string.Empty;
            }

            return new ProfileSnapshot(
                ReadStr("firstName"),
                ReadStr("lastName"),
                ReadStr("email"),
                ReadStr("contactNumber"),
                ReadStr("relationshipToPrisoner"),
                ReadStr("validIDType"),
                ReadStr("validIDNumberMasked")
            );
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static string SerializeSnapshot(ProfileSnapshot snap) =>
        JsonSerializer.Serialize(new
        {
            firstName = snap.FirstName,
            lastName = snap.LastName,
            email = snap.Email,
            contactNumber = snap.ContactNumber,
            relationshipToPrisoner = snap.RelationshipToPrisoner,
            validIDType = snap.ValidIDType,
            validIDNumberMasked = snap.ValidIDNumberMasked
        });

    private static string NormalizeRequestStatus(string? status)
    {
        var v = (status ?? string.Empty).Trim();
        if (v.Equals("Approved", StringComparison.OrdinalIgnoreCase)) return "Approved";
        if (v.Equals("Rejected", StringComparison.OrdinalIgnoreCase)) return "Rejected";
        if (v.Equals("Pending", StringComparison.OrdinalIgnoreCase)) return "Pending";
        return string.Empty; // "All" or anything else: no filter
    }

    private async Task<List<object>> BuildProfileUpdateRequestListAsync(int? filterVisitorId = null, string? filterStatus = null)
    {
        var query = _context.visitorprofileupdaterequests
            .AsNoTracking()
            .Include(r => r.Visitor).ThenInclude(v => v.User)
            .Include(r => r.ReviewedByUser)
            .AsQueryable();

        if (filterVisitorId.HasValue)
        {
            query = query.Where(r => r.VisitorID == filterVisitorId.Value);
        }

        var status = NormalizeRequestStatus(filterStatus);
        if (status.Length > 0)
        {
            query = query.Where(r => r.Status == status);
        }

        var rows = await query
            .OrderByDescending(r => r.SubmittedAt)
            .ThenByDescending(r => r.RequestID)
            .ToListAsync();

        var items = new List<object>();
        foreach (var r in rows)
        {
            var oldSnap = ParseProfileSnapshot(r.OldValuesJson);
            var newSnap = ParseProfileSnapshot(r.NewValuesJson);
            if (oldSnap == null || newSnap == null)
                continue;

            var visitorRow = r.Visitor;
            var visitorName = visitorRow != null
                ? $"{visitorRow.FirstName} {visitorRow.LastName}".Trim()
                : $"{oldSnap.FirstName} {oldSnap.LastName}".Trim();
            var reviewer = r.ReviewedByUser != null
                ? $"{r.ReviewedByUser.FirstName} {r.ReviewedByUser.LastName}".Trim()
                : (r.ReviewedByUserID.HasValue ? $"Staff #{r.ReviewedByUserID}" : null);

            items.Add(new
            {
                requestId = r.RequestID,
                visitorID = r.VisitorID,
                userID = visitorRow?.UserID ?? r.RequestedByUserID,
                visitorName,
                currentEmail = visitorRow?.User?.Email ?? oldSnap.Email,
                verificationStatus = visitorRow?.VerificationStatus ?? "Verified",
                isActive = visitorRow?.User?.IsActive ?? true,
                status = r.Status,
                idChanged = r.IdChanged,
                submittedAt = DateTime.SpecifyKind(r.SubmittedAt, DateTimeKind.Utc),
                reviewedAt = r.ReviewedAt.HasValue ? DateTime.SpecifyKind(r.ReviewedAt.Value, DateTimeKind.Utc) : (DateTime?)null,
                reviewedByName = r.Status == "Pending" ? null : reviewer,
                rejectionReason = r.Status == "Rejected" ? r.ReviewReason : null,
                oldValues = oldSnap,
                newValues = newSnap,
                changedFields = ComputeProfileDiffs(oldSnap, newSnap)
            });
        }

        return items;
    }

    // POST: api/Visitors/me/profile-update-request
    [Authorize(Roles = "Visitor")]
    [HttpPost("me/profile-update-request")]
    public async Task<IActionResult> SubmitProfileUpdateRequest(SubmitProfileUpdateRequestDto dto)
    {
        var currentUserID = GetCurrentUserID();
        if (currentUserID == null)
            return Unauthorized();

        if (string.IsNullOrWhiteSpace(dto.FirstName) ||
            string.IsNullOrWhiteSpace(dto.LastName) ||
            string.IsNullOrWhiteSpace(dto.Email) ||
            string.IsNullOrWhiteSpace(dto.ContactNumber))
        {
            return BadRequest(new
            {
                message = "First name, last name, email, and contact number are required."
            });
        }

        var firstName = dto.FirstName.Trim();
        var lastName = dto.LastName.Trim();
        var email = dto.Email.Trim().ToLowerInvariant();
        var contactNumber = dto.ContactNumber.Trim();
        var relationship = dto.RelationshipToPrisoner?.Trim() ?? string.Empty;

        if (firstName.Length < 2 || lastName.Length < 2)
        {
            return BadRequest(new
            {
                message = "First name and last name must each contain at least 2 characters."
            });
        }

        // Same limits as the database columns, so an approval can never fail on save.
        if (firstName.Length > 100 || lastName.Length > 100 || email.Length > 150 || relationship.Length > 50)
        {
            return BadRequest(new
            {
                message = "Names are limited to 100 characters, email to 150 and relationship to 50."
            });
        }

        if (contactNumber.Length < 7 || contactNumber.Length > 20)
        {
            return BadRequest(new
            {
                message = "Contact number must be between 7 and 20 characters."
            });
        }

        if (!new System.ComponentModel.DataAnnotations.EmailAddressAttribute().IsValid(email) || !email.Contains('.'))
        {
            return BadRequest(new { message = "Please enter a valid email address." });
        }

        await using var transaction = await _context.Database.BeginTransactionAsync();

        var visitor = await _context.visitors
            .FromSqlInterpolated($"SELECT * FROM visitors WHERE UserID = {currentUserID.Value} FOR UPDATE")
            .FirstOrDefaultAsync();

        if (visitor == null)
            return NotFound(new { message = "Visitor profile not found." });

        var linkedUser = await _context.users
            .FirstOrDefaultAsync(u => u.UserID == currentUserID.Value);

        if (linkedUser == null || linkedUser.IsActive != true)
            return Forbid();

        var hasPending = await _context.visitorprofileupdaterequests
            .AnyAsync(r => r.VisitorID == visitor.VisitorID && r.Status == "Pending");
        if (hasPending)
        {
            var lastSubmittedAt = await GetLatestVisitorChangeAtUtcAsync(visitor.VisitorID, linkedUser.UserID);
            var nextAllowed = (lastSubmittedAt ?? DateTime.UtcNow).Add(VisitorChangeCooldown);
            return Conflict(new
            {
                code = "PENDING_PROFILE_UPDATE",
                message = $"You already have a pending profile update request awaiting staff review. You can make changes again next week (after {nextAllowed:MMM dd, yyyy}).",
                lastSubmittedAt,
                nextAllowedAt = nextAllowed
            });
        }

        var previousSubmissionUtc = await GetLatestVisitorChangeAtUtcAsync(visitor.VisitorID, linkedUser.UserID);
        if (previousSubmissionUtc.HasValue)
        {
            var nextAllowedAtUtc = previousSubmissionUtc.Value.Add(VisitorChangeCooldown);
            if (DateTime.UtcNow < nextAllowedAtUtc)
            {
                return StatusCode(429, new
                {
                    code = "WEEKLY_CHANGE_LIMIT",
                    message = $"You can only make changes once per week. You can change again next week (starting {nextAllowedAtUtc:MMM dd, yyyy}).",
                    lastSubmittedAt = previousSubmissionUtc.Value,
                    nextAllowedAt = nextAllowedAtUtc
                });
            }
        }

        var currentIdType = visitor.ValidIDType?.Trim() ?? string.Empty;
        var newIdTypeInput = dto.ValidIDType?.Trim() ?? string.Empty;
        var newIdNumberInput = dto.ValidIDNumber?.Trim() ?? string.Empty;
        var hasNewIdNumber = !string.IsNullOrWhiteSpace(newIdNumberInput);
        var idTypeDiffers = !string.IsNullOrWhiteSpace(newIdTypeInput) &&
                            !string.Equals(newIdTypeInput, currentIdType, StringComparison.Ordinal);

        if (hasNewIdNumber && string.IsNullOrWhiteSpace(newIdTypeInput))
        {
            return BadRequest(new
            {
                message = "Both ID type and ID number must be provided together."
            });
        }

        if (idTypeDiffers && !hasNewIdNumber)
        {
            return BadRequest(new
            {
                message = "Please enter your new ID number when changing your ID type."
            });
        }

        if (newIdTypeInput.Length > 50 || newIdNumberInput.Length > 100)
        {
            return BadRequest(new
            {
                message = "ID type or ID number exceeds the allowed length."
            });
        }

        var oldIdPlain = TryDecryptIdSafe(visitor.ValidIDNumber);
        var oldIdMasked = MaskIdNumber(oldIdPlain);
        var idNumDiffers = hasNewIdNumber &&
                           !string.Equals(newIdNumberInput, oldIdPlain, StringComparison.Ordinal);
        var idChanged = hasNewIdNumber && (idTypeDiffers || idNumDiffers);

        var oldValidIdTypeSnap = idChanged ? currentIdType : string.Empty;
        var newValidIdTypeSnap = idChanged ? newIdTypeInput : string.Empty;
        var oldValidIdMaskedSnap = idChanged ? (string.IsNullOrEmpty(oldIdMasked) ? "On file" : oldIdMasked) : string.Empty;
        var newValidIdMaskedSnap = idChanged ? MaskIdNumber(newIdNumberInput) : string.Empty;
        if (idChanged && string.Equals(oldValidIdMaskedSnap, newValidIdMaskedSnap, StringComparison.Ordinal))
        {
            newValidIdMaskedSnap = $"{newValidIdMaskedSnap} (Updated)";
        }

        var encryptedNewId = idChanged ? _encryptionService.Encrypt(newIdNumberInput) : null;
        var previousVerificationStatus = visitor.VerificationStatus;

        var oldSnap = new ProfileSnapshot(
            visitor.FirstName.Trim(),
            visitor.LastName.Trim(),
            linkedUser.Email.Trim().ToLowerInvariant(),
            visitor.ContactNumber.Trim(),
            visitor.RelationshipToPrisoner?.Trim() ?? string.Empty,
            oldValidIdTypeSnap,
            oldValidIdMaskedSnap
        );

        var newSnap = new ProfileSnapshot(
            firstName,
            lastName,
            email,
            contactNumber,
            relationship,
            newValidIdTypeSnap,
            newValidIdMaskedSnap
        );

        var diffs = ComputeProfileDiffs(oldSnap, newSnap);
        if (diffs.Count == 0)
        {
            return BadRequest(new
            {
                message = "No changes were detected compared to your current profile."
            });
        }

        if (!string.Equals(oldSnap.Email, newSnap.Email, StringComparison.OrdinalIgnoreCase))
        {
            var emailExists = await _context.users
                .AnyAsync(u => u.Email.ToLower() == email && u.UserID != currentUserID.Value);
            if (emailExists)
            {
                return Conflict(new
                {
                    message = "That email address is already registered to another account."
                });
            }
        }

        if (idChanged)
        {
            // Changing ID type/number requires re-verification, so status becomes Pending right away.
            visitor.VerificationStatus = "Pending";
        }

        var request = new visitorprofileupdaterequest
        {
            VisitorID = visitor.VisitorID,
            RequestedByUserID = linkedUser.UserID,
            Status = "Pending",
            OldValuesJson = SerializeSnapshot(oldSnap),
            NewValuesJson = SerializeSnapshot(newSnap),
            IdChanged = idChanged,
            EncryptedValidIDNumber = encryptedNewId,
            PreviousVerificationStatus = previousVerificationStatus,
            SubmittedAt = DateTime.UtcNow
        };
        _context.visitorprofileupdaterequests.Add(request);
        await _context.SaveChangesAsync();

        // The audit log records that a request was made and what changed (no encrypted ID).
        await _auditLogService.LogAsync(
            currentUserID.Value,
            "PROFILE_UPDATE_REQUEST",
            "Visitor",
            visitor.VisitorID,
            JsonSerializer.Serialize(new
            {
                requestId = request.RequestID,
                idChanged,
                changedFields = diffs.Select(d => d.Label)
            })
        );

        await transaction.CommitAsync();

        var updatedList = await BuildProfileUpdateRequestListAsync(visitor.VisitorID, "Pending");
        return Ok(new
        {
            message = idChanged
                ? "Profile and ID update submitted for staff review. Your verification status is now Pending, and you can make changes again next week."
                : "Profile update submitted for staff approval. Your approved profile remains unchanged until reviewed, and you can make changes again next week.",
            verificationStatus = visitor.VerificationStatus,
            cooldown = BuildCooldownInfo(request.SubmittedAt),
            request = updatedList.FirstOrDefault()
        });
    }

    // GET: api/Visitors/me/profile-update-status
    [Authorize(Roles = "Visitor")]
    [HttpGet("me/profile-update-status")]
    public async Task<IActionResult> GetMyProfileUpdateStatus()
    {
        var currentUserID = GetCurrentUserID();
        if (currentUserID == null)
            return Unauthorized();

        var visitor = await _context.visitors
            .AsNoTracking()
            .FirstOrDefaultAsync(v => v.UserID == currentUserID.Value);

        if (visitor == null)
            return NotFound(new { message = "Visitor profile not found." });

        var list = await BuildProfileUpdateRequestListAsync(visitor.VisitorID);
        var lastSubmittedUtc = await GetLatestVisitorChangeAtUtcAsync(visitor.VisitorID, visitor.UserID);
        return Ok(new
        {
            latest = list.FirstOrDefault(),
            history = list,
            cooldown = BuildCooldownInfo(lastSubmittedUtc)
        });
    }

    // GET: api/Visitors/profile-update-requests?status=Pending
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpGet("profile-update-requests")]
    public async Task<IActionResult> GetProfileUpdateRequests([FromQuery] string? status = null)
    {
        var list = await BuildProfileUpdateRequestListAsync(null, status);
        return Ok(list);
    }

    // PUT: api/Visitors/profile-update-requests/{requestId}/decision?approve=true
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpPut("profile-update-requests/{requestId}/decision")]
    public async Task<IActionResult> DecideProfileUpdateRequest(
        int requestId,
        [FromQuery] bool approve,
        [FromBody] DecideProfileUpdateRequestDto? dto = null)
    {
        var reviewerUserId = GetCurrentUserID();
        if (reviewerUserId == null)
            return Unauthorized();

        var cleanReason = (dto?.Reason ?? dto?.Remarks ?? string.Empty).Trim();
        if (!approve && string.IsNullOrWhiteSpace(cleanReason))
        {
            return BadRequest(new
            {
                message = "A rejection reason is required when rejecting profile changes."
            });
        }

        if (cleanReason.Length > 500)
        {
            return BadRequest(new { message = "The reason cannot exceed 500 characters." });
        }

        await using var transaction = await _context.Database.BeginTransactionAsync();

        var request = await _context.visitorprofileupdaterequests
            .FromSqlInterpolated($"SELECT * FROM visitorprofileupdaterequests WHERE RequestID = {requestId} FOR UPDATE")
            .FirstOrDefaultAsync();

        if (request == null)
        {
            return NotFound(new { message = "Profile update request not found." });
        }

        if (!string.Equals(request.Status, "Pending", StringComparison.OrdinalIgnoreCase))
        {
            return Conflict(new
            {
                message = "This profile update request has already been reviewed."
            });
        }

        // A new ID number means re-verifying identity, which only Administrators and
        // Super Admins may do (the same rule as PUT api/Visitors/{id}/verification).
        if (approve && request.IdChanged &&
            !(User.IsInRole("Super Admin") || User.IsInRole("Administrator")))
        {
            return StatusCode(403, new
            {
                message = "This request changes the visitor's ID. Only an Administrator or Super Admin can approve it."
            });
        }

        var visitor = await _context.visitors
            .FromSqlInterpolated($"SELECT * FROM visitors WHERE VisitorID = {request.VisitorID} FOR UPDATE")
            .FirstOrDefaultAsync();

        if (visitor == null)
            return NotFound(new { message = "Associated visitor record not found." });

        var linkedUser = await _context.users
            .FirstOrDefaultAsync(u => u.UserID == visitor.UserID);

        if (linkedUser == null)
            return NotFound(new { message = "Associated user account not found." });

        // Prevent visitors from approving their own changes even if they somehow held another check.
        if (linkedUser.UserID == reviewerUserId.Value)
        {
            return StatusCode(403, new
            {
                message = "You cannot review or approve your own profile update request."
            });
        }

        var oldSnap = ParseProfileSnapshot(request.OldValuesJson);
        var newSnap = ParseProfileSnapshot(request.NewValuesJson);

        if (oldSnap == null || newSnap == null)
        {
            return BadRequest(new { message = "Stored profile update request data is incomplete." });
        }

        if (approve)
        {
            if (!string.Equals(linkedUser.Email, newSnap.Email, StringComparison.OrdinalIgnoreCase))
            {
                var emailTaken = await _context.users
                    .AnyAsync(u => u.Email.ToLower() == newSnap.Email.ToLower() && u.UserID != linkedUser.UserID);

                if (emailTaken)
                {
                    return Conflict(new
                    {
                        message = "Cannot approve: the proposed email address is now used by another account."
                    });
                }
            }

            visitor.FirstName = newSnap.FirstName;
            visitor.LastName = newSnap.LastName;
            visitor.ContactNumber = newSnap.ContactNumber;
            visitor.RelationshipToPrisoner = string.IsNullOrWhiteSpace(newSnap.RelationshipToPrisoner)
                ? null
                : newSnap.RelationshipToPrisoner;

            if (request.IdChanged && !string.IsNullOrWhiteSpace(request.EncryptedValidIDNumber))
            {
                if (!string.IsNullOrWhiteSpace(newSnap.ValidIDType))
                {
                    visitor.ValidIDType = newSnap.ValidIDType;
                }
                visitor.ValidIDNumber = request.EncryptedValidIDNumber;
                visitor.VerificationStatus = "Verified";
            }

            linkedUser.FirstName = newSnap.FirstName;
            linkedUser.LastName = newSnap.LastName;
            linkedUser.Email = newSnap.Email.ToLowerInvariant();
        }
        else if (request.IdChanged &&
                 !string.IsNullOrWhiteSpace(request.PreviousVerificationStatus) &&
                 string.Equals(visitor.VerificationStatus, "Pending", StringComparison.OrdinalIgnoreCase))
        {
            // Restore prior verification status when rejecting an ID update without overwriting the existing approved ID.
            visitor.VerificationStatus = request.PreviousVerificationStatus;
        }

        request.Status = approve ? "Approved" : "Rejected";
        request.ReviewedByUserID = reviewerUserId.Value;
        request.ReviewedAt = DateTime.UtcNow;
        request.ReviewReason = string.IsNullOrWhiteSpace(cleanReason) ? null : cleanReason;
        // The new encrypted ID is no longer needed once the request is closed.
        request.EncryptedValidIDNumber = null;

        await _context.SaveChangesAsync();

        await _auditLogService.LogAsync(
            reviewerUserId.Value,
            approve ? "PROFILE_UPDATE_APPROVED" : "PROFILE_UPDATE_REJECTED",
            "Visitor",
            visitor.VisitorID,
            JsonSerializer.Serialize(new
            {
                requestId,
                status = request.Status,
                reason = request.ReviewReason,
                changedFields = ComputeProfileDiffs(oldSnap, newSnap).Select(d => d.Label)
            })
        );

        await transaction.CommitAsync();

        return Ok(new
        {
            message = approve
                ? "Visitor profile update approved and applied."
                : "Visitor profile update rejected. Existing approved profile preserved.",
            requestId,
            status = request.Status,
            rejectionReason = approve ? null : cleanReason
        });
    }
}
