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
public class VisitAppointmentsController : ControllerBase
{
    private readonly WbcDbContext _context;
    private readonly IMapper _mapper;
    private readonly AuditLogService _auditLogService;

    public VisitAppointmentsController(
        WbcDbContext context,
        IMapper mapper,
        AuditLogService auditLogService)
    {
        _context = context;
        _mapper = mapper;
        _auditLogService = auditLogService;
    }

    private int? GetCurrentUserID()
    {
        var userID = User.FindFirstValue(
            ClaimTypes.NameIdentifier);

        return int.TryParse(userID, out var id) ? id : null;
    }

    private bool IsStaff()
    {
        return User.IsInRole("Super Admin") ||
               User.IsInRole("Administrator") ||
               User.IsInRole("Personnel");
    }

    private bool IsManager()
    {
        return User.IsInRole("Super Admin") ||
               User.IsInRole("Administrator");
    }

    private async Task<bool> OwnsAppointment(
        int appointmentID,
        int userID)
    {
        return await _context.visitappointments
            .AnyAsync(a =>
                a.AppointmentID == appointmentID &&
                _context.visitors.Any(v =>
                    v.VisitorID == a.VisitorID &&
                    v.UserID == userID));
    }

    private DateTime GetPhilippineTime()
    {
        return DateTimeOffset.UtcNow
            .ToOffset(TimeSpan.FromHours(8))
            .DateTime;
    }

    private bool ValidateAppointmentTime(
        DateOnly appointmentDate,
        TimeOnly startTime,
        TimeOnly endTime,
        out string errorMessage)
    {
        errorMessage = string.Empty;

        if (endTime <= startTime)
        {
            errorMessage =
                "End time must be later than start time.";

            return false;
        }

        var now = GetPhilippineTime();

        var today = DateOnly.FromDateTime(now);
        var currentTime = TimeOnly.FromDateTime(now);

        if (appointmentDate < today)
        {
            errorMessage =
                "Appointment date cannot be in the past.";

            return false;
        }

        if (appointmentDate == today &&
            startTime <= currentTime)
        {
            errorMessage =
                "Appointment start time must be in the future.";

            return false;
        }

        return true;
    }

    private async Task<bool> HasScheduleConflict(
        int prisonerID,
        int visitorID,
        DateOnly appointmentDate,
        TimeOnly startTime,
        TimeOnly endTime,
        int? excludeAppointmentID = null)
    {
        var query = _context.visitappointments
            .Where(a =>
                a.AppointmentDate == appointmentDate &&
                a.Status != "Cancelled" &&
                a.Status != "Rejected" &&
                (
                    a.PrisonerID == prisonerID ||
                    a.VisitorID == visitorID
                ) &&
                a.StartTime < endTime &&
                a.EndTime > startTime);

        if (excludeAppointmentID.HasValue)
        {
            query = query.Where(a =>
                a.AppointmentID != excludeAppointmentID.Value);
        }

        return await query.AnyAsync();
    }

    private const int MaxPurposeLength = 255;

    // Canonical slot window rules shared across Visitor Portal and Visitation Management.
    private static readonly (string Id, TimeOnly Start, TimeOnly End, int MaxSlots)[] SlotWindows =
    {
        ("MORNING_1", new TimeOnly(8, 0), new TimeOnly(9, 30), 10),
        ("MORNING_2", new TimeOnly(9, 45), new TimeOnly(11, 15), 10),
        ("AFTERNOON_1", new TimeOnly(13, 0), new TimeOnly(14, 30), 6),
        ("EVENING_1", new TimeOnly(15, 0), new TimeOnly(16, 30), 4),
        ("NIGHT_1", new TimeOnly(17, 0), new TimeOnly(18, 30), 3),
    };

    // A booking must sit inside one published visiting window (e.g. 08:00-09:30).
    // Without this check the API accepted any time, such as 02:00, and counted it
    // against the nearest window.
    private static bool IsWithinSlotWindow(TimeOnly startTime, TimeOnly endTime, out string errorMessage)
    {
        var fits = SlotWindows.Any(w => startTime >= w.Start && endTime <= w.End && endTime > startTime);
        errorMessage = fits
            ? string.Empty
            : "Visits must be booked inside one visiting window: " +
              string.Join(", ", SlotWindows.Select(w => $"{w.Start:HH\\:mm}-{w.End:HH\\:mm}")) + ".";
        return fits;
    }

    private async Task<bool> IsSlotWindowFullAsync(DateOnly date, TimeOnly startTime, int? excludeAppointmentID = null)
    {
        var (windowId, windowCap) = ResolveSlotWindow(startTime);
        var starts = await _context.visitappointments
            .Where(a =>
                a.AppointmentDate == date &&
                a.Status != "Cancelled" &&
                a.Status != "Rejected" &&
                (!excludeAppointmentID.HasValue || a.AppointmentID != excludeAppointmentID.Value))
            .Select(a => a.StartTime)
            .ToListAsync();
        return starts.Count(st => ResolveSlotWindow(st).Id == windowId) >= windowCap;
    }

    private static (string Id, int MaxSlots) ResolveSlotWindow(TimeOnly startTime)
    {
        if (startTime < new TimeOnly(9, 30)) return ("MORNING_1", 10);
        if (startTime < new TimeOnly(12, 0)) return ("MORNING_2", 10);
        if (startTime < new TimeOnly(15, 0)) return ("AFTERNOON_1", 6);
        if (startTime < new TimeOnly(17, 0)) return ("EVENING_1", 4);
        return ("NIGHT_1", 3);
    }

    // Generates the audit log JSON.
    private string CreateAuditDescription(
        object? oldValues,
        object? newValues)
    {
        return JsonSerializer.Serialize(new
        {
            oldValues,
            newValues
        });
    }

    public sealed class DecideAppointmentDto
    {
        public string? Reason { get; set; }
        public string? Remarks { get; set; }
    }

    // GET: api/VisitAppointments
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpGet]
    public async Task<ActionResult<IEnumerable<VisitAppointmentResponseDto>>>
        GetAppointments()
    {
        var appointments = await _context.visitappointments
            .AsNoTracking()
            .Include(a => a.ApprovedByUser)
            .OrderByDescending(a => a.AppointmentDate)
            .ThenByDescending(a => a.AppointmentID)
            .ToListAsync();

        var dtos = _mapper.Map<List<VisitAppointmentResponseDto>>(appointments);
        await AttachAppointmentAuditDetailsAsync(dtos);

        return Ok(dtos);
    }

    // GET: api/VisitAppointments/my
    // Returns the logged-in visitor's own appointments with prisoner display info.
    [Authorize(Roles = "Visitor")]
    [HttpGet("my")]
    public async Task<IActionResult> GetMyAppointments()
    {
        var userID = GetCurrentUserID();
        if (userID == null)
            return Unauthorized();

        var visitor = await _context.visitors
            .AsNoTracking()
            .FirstOrDefaultAsync(v => v.UserID == userID.Value);

        if (visitor == null)
            return NotFound(new { message = "Visitor profile not found." });

        var rows = await _context.visitappointments
            .AsNoTracking()
            .Where(a => a.VisitorID == visitor.VisitorID)
            .Include(a => a.Prisoner)
            .Include(a => a.ApprovedByUser)
            .OrderByDescending(a => a.AppointmentDate)
            .ThenByDescending(a => a.AppointmentID)
            .ToListAsync();

        var mappedDtos = _mapper.Map<List<VisitAppointmentResponseDto>>(rows);
        await AttachAppointmentAuditDetailsAsync(mappedDtos);
        var auditById = mappedDtos.ToDictionary(d => d.AppointmentID);

        var result = rows.Select(a =>
        {
            var idDigits = a.PrisonerID.ToString().PadLeft(2, '0');
            var maskedSuffix = idDigits[^2..];
            var admissionYear = a.Prisoner?.AdmissionDate.Year ?? DateTime.UtcNow.Year;
            var prisonerName = a.Prisoner != null
                ? $"{a.Prisoner.FirstName} {a.Prisoner.LastName}".Trim()
                : $"Prisoner #{a.PrisonerID}";
            auditById.TryGetValue(a.AppointmentID, out var auditInfo);

            return new
            {
                a.AppointmentID,
                a.VisitorID,
                a.PrisonerID,
                PrisonerName = prisonerName,
                MaskedPrisonerId = $"P-{admissionYear}-••••{maskedSuffix}",
                a.AppointmentDate,
                a.StartTime,
                a.EndTime,
                a.Purpose,
                a.Status,
                a.ApprovedByUserID,
                ApprovedByName = auditInfo?.ApprovedByName,
                a.ApprovedAt,
                a.CheckInTime,
                CheckedInByName = auditInfo?.CheckedInByName,
                a.CheckOutTime,
                CheckedOutByName = auditInfo?.CheckedOutByName,
                RejectionReason = auditInfo?.RejectionReason,
                a.CreatedAt
            };
        });

        return Ok(result);
    }

    // GET: api/VisitAppointments/availability?date=2026-12-05
    // Returns privacy-safe slot booking counts (no PII) for a given date or month.
    [Authorize]
    [HttpGet("availability")]
    public async Task<IActionResult> GetSlotAvailability(
        [FromQuery] string? date = null,
        [FromQuery] string? month = null)
    {
        if (!string.IsNullOrWhiteSpace(date))
        {
            if (!DateOnly.TryParse(date.Trim(), out var parsedDate))
            {
                return BadRequest(new { message = "Invalid date format. Use YYYY-MM-DD." });
            }

            var dayAppointments = await _context.visitappointments
                .AsNoTracking()
                .Where(a =>
                    a.AppointmentDate == parsedDate &&
                    a.Status != "Cancelled" &&
                    a.Status != "Rejected")
                .Select(a => a.StartTime)
                .ToListAsync();

            var counts = dayAppointments
                .GroupBy(st => ResolveSlotWindow(st).Id)
                .ToDictionary(g => g.Key, g => g.Count());

            var slots = SlotWindows.Select(w =>
            {
                var used = counts.GetValueOrDefault(w.Id, 0);
                return new
                {
                    slotId = w.Id,
                    startTime = w.Start.ToString("HH:mm:ss"),
                    endTime = w.End.ToString("HH:mm:ss"),
                    maxSlots = w.MaxSlots,
                    used,
                    remaining = Math.Max(0, w.MaxSlots - used)
                };
            });

            return Ok(new
            {
                date = parsedDate.ToString("yyyy-MM-dd"),
                slots
            });
        }

        var nowPh = GetPhilippineTime();
        var targetYear = nowPh.Year;
        var targetMonth = nowPh.Month;

        if (!string.IsNullOrWhiteSpace(month))
        {
            var parts = month.Trim().Split('-');
            if (parts.Length != 2 ||
                !int.TryParse(parts[0], out targetYear) ||
                !int.TryParse(parts[1], out targetMonth) ||
                targetMonth < 1 || targetMonth > 12)
            {
                return BadRequest(new { message = "Invalid month format. Use YYYY-MM." });
            }
        }

        var firstDay = new DateOnly(targetYear, targetMonth, 1);
        var lastDay = firstDay.AddMonths(1).AddDays(-1);

        var monthRows = await _context.visitappointments
            .AsNoTracking()
            .Where(a =>
                a.AppointmentDate >= firstDay &&
                a.AppointmentDate <= lastDay &&
                a.Status != "Cancelled" &&
                a.Status != "Rejected")
            .Select(a => new { a.AppointmentDate, a.StartTime })
            .ToListAsync();

        var totalDailyCap = SlotWindows.Sum(w => w.MaxSlots);
        var days = monthRows
            .GroupBy(r => r.AppointmentDate)
            .Select(g =>
            {
                var byWindow = g
                    .GroupBy(x => ResolveSlotWindow(x.StartTime).Id)
                    .ToDictionary(wg => wg.Key, wg => wg.Count());
                var isFull = SlotWindows.All(w => byWindow.GetValueOrDefault(w.Id, 0) >= w.MaxSlots);
                return new
                {
                    date = g.Key.ToString("yyyy-MM-dd"),
                    booked = g.Count(),
                    totalCapacity = totalDailyCap,
                    isFull
                };
            });

        return Ok(new
        {
            month = $"{targetYear:D4}-{targetMonth:D2}",
            days
        });
    }

    // GET: api/VisitAppointments/{id}
    [Authorize]
    [HttpGet("{id}")]
    public async Task<ActionResult<VisitAppointmentResponseDto>>
        GetAppointment(int id)
    {
        var appointment = await _context.visitappointments
            .AsNoTracking()
            .Include(a => a.ApprovedByUser)
            .FirstOrDefaultAsync(a => a.AppointmentID == id);

        if (appointment == null)
            return NotFound(new
            {
                message = "Appointment not found."
            });

        if (!IsStaff())
        {
            var userID = GetCurrentUserID();

            if (userID == null ||
                !User.IsInRole("Visitor") ||
                !await OwnsAppointment(id, userID.Value))
            {
                return Forbid();
            }

            var accountIsActive = await _context.users
                .AnyAsync(u =>
                    u.UserID == userID.Value &&
                    u.IsActive == true);

            if (!accountIsActive)
                return Forbid();
        }

        var dto = _mapper.Map<VisitAppointmentResponseDto>(appointment);
        await AttachAppointmentAuditDetailsAsync(new List<VisitAppointmentResponseDto> { dto });

        return Ok(dto);
    }

    // POST: api/VisitAppointments
    [Authorize(Roles = "Visitor")]
    [HttpPost]
    public async Task<ActionResult<VisitAppointmentResponseDto>>
        CreateAppointment(CreateVisitAppointmentDto createDto)
    {
        var userID = GetCurrentUserID();

        if (userID == null)
            return Unauthorized();

        if (!ValidateAppointmentTime(
            createDto.AppointmentDate,
            createDto.StartTime,
            createDto.EndTime,
            out var timeError))
        {
            return BadRequest(new { message = timeError });
        }

        if (!IsWithinSlotWindow(createDto.StartTime, createDto.EndTime, out var windowError))
        {
            return BadRequest(new { message = windowError });
        }

        if (createDto.Purpose != null && createDto.Purpose.Trim().Length > MaxPurposeLength)
        {
            return BadRequest(new { message = $"Purpose cannot exceed {MaxPurposeLength} characters." });
        }

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        var prisoner = await _context.prisoners
            .FromSqlInterpolated(
                $"SELECT * FROM prisoners WHERE PrisonerID = {createDto.PrisonerID} FOR UPDATE")
            .FirstOrDefaultAsync();

        if (prisoner == null || prisoner.Status != "Active")
        {
            return BadRequest(new
            {
                message = "Prisoner does not exist or is inactive."
            });
        }

        var accountIsActive = await _context.users
            .AnyAsync(u =>
                u.UserID == userID.Value &&
                u.IsActive == true);

        if (!accountIsActive)
        {
            return StatusCode(403, new
            {
                message = "Inactive visitor accounts cannot book visitation appointments."
            });
        }

        var visitor = await _context.visitors
            .FromSqlInterpolated(
                $"SELECT * FROM visitors WHERE UserID = {userID.Value} FOR UPDATE")
            .FirstOrDefaultAsync();

        if (visitor == null ||
            !string.Equals(visitor.VerificationStatus, "Verified", StringComparison.OrdinalIgnoreCase))
        {
            return StatusCode(403, new
            {
                message = "Only verified visitor accounts can book appointments. Pending, rejected, or unverified visitors cannot book."
            });
        }

        var hasConflict = await HasScheduleConflict(
            prisoner.PrisonerID,
            visitor.VisitorID,
            createDto.AppointmentDate,
            createDto.StartTime,
            createDto.EndTime);

        if (hasConflict)
        {
            return Conflict(new
            {
                message =
                    "The visitor or prisoner already has an overlapping appointment."
            });
        }

        var (windowId, windowCap) = ResolveSlotWindow(createDto.StartTime);
        var activeStartsOnDate = await _context.visitappointments
            .Where(a =>
                a.AppointmentDate == createDto.AppointmentDate &&
                a.Status != "Cancelled" &&
                a.Status != "Rejected")
            .Select(a => a.StartTime)
            .ToListAsync();

        var bookedInWindow = activeStartsOnDate.Count(st => ResolveSlotWindow(st).Id == windowId);
        if (bookedInWindow >= windowCap)
        {
            return Conflict(new
            {
                message = "This time slot has reached its maximum booking capacity."
            });
        }

        var appointment = new visitappointment
        {
            VisitorID = visitor.VisitorID,
            PrisonerID = prisoner.PrisonerID,
            AppointmentDate = createDto.AppointmentDate,
            StartTime = createDto.StartTime,
            EndTime = createDto.EndTime,
            Purpose = createDto.Purpose,
            Status = "Pending",
            CreatedAt = DateTime.UtcNow
        };

        _context.visitappointments.Add(appointment);

        await _context.SaveChangesAsync();

        var newValues = new
        {
            appointment.AppointmentID,
            appointment.VisitorID,
            appointment.PrisonerID,
            appointment.AppointmentDate,
            appointment.StartTime,
            appointment.EndTime,
            appointment.Purpose,
            appointment.Status
        };

        await _auditLogService.LogAsync(
            userID,
            "CREATE",
            "VisitAppointment",
            appointment.AppointmentID,
            CreateAuditDescription(null, newValues));

        await transaction.CommitAsync();

        var response =
            _mapper.Map<VisitAppointmentResponseDto>(appointment);

        return CreatedAtAction(
            nameof(GetAppointment),
            new { id = appointment.AppointmentID },
            response);
    }

    // PUT: api/VisitAppointments/{id}
    [Authorize]
    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateAppointment(
        int id,
        UpdateVisitAppointmentDto updateDto)
    {
        var userID = GetCurrentUserID();

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        var appointment = await _context.visitappointments
            .FromSqlInterpolated(
                $"SELECT * FROM visitappointments WHERE AppointmentID = {id} FOR UPDATE")
            .FirstOrDefaultAsync();

        if (appointment == null)
            return NotFound(new
            {
                message = "Appointment not found."
            });

        if (!IsManager())
        {
            if (userID == null ||
                !User.IsInRole("Visitor") ||
                !await OwnsAppointment(id, userID.Value))
            {
                return Forbid();
            }

            var accountIsActive = await _context.users
                .AnyAsync(u =>
                    u.UserID == userID.Value &&
                    u.IsActive == true);

            if (!accountIsActive)
                return Forbid();
        }

        if (appointment.Status != "Pending")
        {
            return BadRequest(new
            {
                message =
                    "Only pending appointments can be updated."
            });
        }

        if (!ValidateAppointmentTime(
            updateDto.AppointmentDate,
            updateDto.StartTime,
            updateDto.EndTime,
            out var timeError))
        {
            return BadRequest(new { message = timeError });
        }

        if (!IsWithinSlotWindow(updateDto.StartTime, updateDto.EndTime, out var windowError))
        {
            return BadRequest(new { message = windowError });
        }

        if (updateDto.Purpose != null && updateDto.Purpose.Trim().Length > MaxPurposeLength)
        {
            return BadRequest(new { message = $"Purpose cannot exceed {MaxPurposeLength} characters." });
        }

        // Rescheduling must respect the window's capacity just like a new booking.
        if (await IsSlotWindowFullAsync(updateDto.AppointmentDate, updateDto.StartTime, appointment.AppointmentID))
        {
            return Conflict(new
            {
                message = "This time slot has reached its maximum booking capacity."
            });
        }

        var prisoner = await _context.prisoners
            .FromSqlInterpolated(
                $"SELECT * FROM prisoners WHERE PrisonerID = {appointment.PrisonerID} FOR UPDATE")
            .FirstOrDefaultAsync();

        if (prisoner == null || prisoner.Status != "Active")
        {
            return BadRequest(new
            {
                message = "The assigned prisoner is inactive or unavailable."
            });
        }

        var visitor = await _context.visitors
            .FromSqlInterpolated(
                $"SELECT * FROM visitors WHERE VisitorID = {appointment.VisitorID} FOR UPDATE")
            .FirstOrDefaultAsync();

        if (visitor == null ||
            visitor.VerificationStatus != "Verified")
        {
            return BadRequest(new
            {
                message = "The visitor profile is not verified."
            });
        }

        var hasConflict = await HasScheduleConflict(
            appointment.PrisonerID,
            appointment.VisitorID,
            updateDto.AppointmentDate,
            updateDto.StartTime,
            updateDto.EndTime,
            appointment.AppointmentID);

        if (hasConflict)
        {
            return Conflict(new
            {
                message =
                    "The visitor or prisoner already has an overlapping appointment."
            });
        }

        var oldValues = new
        {
            appointment.AppointmentDate,
            appointment.StartTime,
            appointment.EndTime,
            appointment.Purpose
        };

        appointment.AppointmentDate = updateDto.AppointmentDate;
        appointment.StartTime = updateDto.StartTime;
        appointment.EndTime = updateDto.EndTime;
        appointment.Purpose = updateDto.Purpose;

        await _context.SaveChangesAsync();

        var newValues = new
        {
            appointment.AppointmentDate,
            appointment.StartTime,
            appointment.EndTime,
            appointment.Purpose
        };

        await _auditLogService.LogAsync(
            userID,
            "UPDATE",
            "VisitAppointment",
            appointment.AppointmentID,
            CreateAuditDescription(oldValues, newValues));

        await transaction.CommitAsync();

        return Ok(new
        {
            message = "Appointment successfully updated."
        });
    }

    // DELETE: api/VisitAppointments/{id}
    [Authorize]
    [HttpDelete("{id}")]
    public async Task<IActionResult> CancelAppointment(int id)
    {
        var userID = GetCurrentUserID();

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        var appointment = await _context.visitappointments
            .FromSqlInterpolated(
                $"SELECT * FROM visitappointments WHERE AppointmentID = {id} FOR UPDATE")
            .FirstOrDefaultAsync();

        if (appointment == null)
            return NotFound(new
            {
                message = "Appointment not found."
            });

        if (!IsStaff())
        {
            if (userID == null ||
                !User.IsInRole("Visitor") ||
                !await OwnsAppointment(id, userID.Value))
            {
                return Forbid();
            }

            var accountIsActive = await _context.users
                .AnyAsync(u =>
                    u.UserID == userID.Value &&
                    u.IsActive == true);

            if (!accountIsActive)
                return Forbid();
        }

        if (appointment.Status != "Pending" &&
            appointment.Status != "Approved")
        {
            return BadRequest(new
            {
                message = "This appointment cannot be cancelled."
            });
        }

        var oldValues = new
        {
            appointment.Status
        };

        appointment.Status = "Cancelled";

        await _context.SaveChangesAsync();

        var newValues = new
        {
            appointment.Status
        };

        await _auditLogService.LogAsync(
            userID,
            "CANCEL",
            "VisitAppointment",
            appointment.AppointmentID,
            CreateAuditDescription(oldValues, newValues));

        await transaction.CommitAsync();

        return Ok(new
        {
            message = "Appointment successfully cancelled."
        });
    }

    // PUT: api/VisitAppointments/{id}/decision?approve=true
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpPut("{id}/decision")]
    public async Task<IActionResult> DecideAppointment(
        int id,
        [FromQuery] bool approve,
        [FromBody] DecideAppointmentDto? dto = null)
    {
        var userID = GetCurrentUserID();

        if (userID == null)
            return Unauthorized();

        var reason = (dto?.Reason ?? dto?.Remarks ?? string.Empty).Trim();
        if (!approve && string.IsNullOrWhiteSpace(reason))
        {
            return BadRequest(new
            {
                message = "A rejection reason is required when rejecting an appointment."
            });
        }

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        var appointment = await _context.visitappointments
            .FromSqlInterpolated(
                $"SELECT * FROM visitappointments WHERE AppointmentID = {id} FOR UPDATE")
            .FirstOrDefaultAsync();

        if (appointment == null)
            return NotFound(new
            {
                message = "Appointment not found."
            });

        if (appointment.Status != "Pending")
        {
            return BadRequest(new
            {
                message =
                    "Only pending appointments can be approved or rejected."
            });
        }

        if (approve)
        {
            // Do not approve a visit whose time has already passed.
            var nowPh = GetPhilippineTime();
            var startPh = appointment.AppointmentDate.ToDateTime(appointment.StartTime);
            if (startPh <= nowPh)
            {
                return BadRequest(new
                {
                    message = "This appointment's start time has already passed. Reject it or ask the visitor to rebook."
                });
            }

            // The visitor or prisoner may have changed since the booking was made.
            var visitorStillEligible = await _context.visitors
                .AnyAsync(v =>
                    v.VisitorID == appointment.VisitorID &&
                    v.VerificationStatus == "Verified" &&
                    v.User.IsActive == true);
            if (!visitorStillEligible)
            {
                return BadRequest(new
                {
                    message = "The visitor is no longer verified or active, so this visit cannot be approved."
                });
            }

            var prisonerStillActive = await _context.prisoners
                .AnyAsync(p => p.PrisonerID == appointment.PrisonerID && p.Status == "Active");
            if (!prisonerStillActive)
            {
                return BadRequest(new
                {
                    message = "The prisoner is no longer active, so this visit cannot be approved."
                });
            }

            var hasConflict = await HasScheduleConflict(
                appointment.PrisonerID,
                appointment.VisitorID,
                appointment.AppointmentDate,
                appointment.StartTime,
                appointment.EndTime,
                appointment.AppointmentID);

            if (hasConflict)
            {
                return Conflict(new
                {
                    message =
                        "This appointment conflicts with another scheduled appointment."
                });
            }
        }

        var oldValues = new
        {
            appointment.Status,
            appointment.ApprovedByUserID,
            appointment.ApprovedAt
        };

        appointment.Status = approve ? "Approved" : "Rejected";
        appointment.ApprovedByUserID = userID.Value;
        appointment.ApprovedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();

        var newValues = new
        {
            appointment.Status,
            appointment.ApprovedByUserID,
            appointment.ApprovedAt,
            reason = !approve ? reason : (!string.IsNullOrWhiteSpace(reason) ? reason : null)
        };

        await _auditLogService.LogAsync(
            userID,
            approve ? "APPROVE" : "REJECT",
            "VisitAppointment",
            appointment.AppointmentID,
            CreateAuditDescription(oldValues, newValues));

        await transaction.CommitAsync();

        return Ok(new
        {
            message = approve
                ? "Appointment successfully approved."
                : "Appointment successfully rejected.",
            status = appointment.Status,
            rejectionReason = !approve ? reason : null
        });
    }

    // PUT: api/VisitAppointments/{id}/check-in
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpPut("{id}/check-in")]
    public async Task<IActionResult> CheckInVisitor(int id)
    {
        var userID = GetCurrentUserID();
        if (userID == null)
            return Unauthorized();

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        var appointment = await _context.visitappointments
            .FromSqlInterpolated(
                $"SELECT * FROM visitappointments WHERE AppointmentID = {id} FOR UPDATE")
            .FirstOrDefaultAsync();

        if (appointment == null)
            return NotFound(new
            {
                message = "Appointment not found."
            });

        if (appointment.Status != "Approved")
        {
            return BadRequest(new
            {
                message = "Only approved appointments can check in."
            });
        }

        if (appointment.CheckInTime != null)
        {
            return BadRequest(new
            {
                message = "Visitor has already checked in."
            });
        }

        // Check-in is only possible on the day of the visit (facility time, UTC+8).
        var todayPh = DateOnly.FromDateTime(GetPhilippineTime());
        if (appointment.AppointmentDate != todayPh)
        {
            return BadRequest(new
            {
                message = $"This visit is scheduled for {appointment.AppointmentDate:MMM dd, yyyy}. Visitors can only check in on the day of their visit."
            });
        }

        var oldValues = new
        {
            appointment.Status,
            appointment.CheckInTime
        };

        appointment.CheckInTime = DateTime.UtcNow;
        appointment.Status = "CheckedIn";

        await _context.SaveChangesAsync();

        var newValues = new
        {
            appointment.Status,
            appointment.CheckInTime
        };

        await _auditLogService.LogAsync(
            userID,
            "CHECK_IN",
            "VisitAppointment",
            appointment.AppointmentID,
            CreateAuditDescription(oldValues, newValues));

        await transaction.CommitAsync();

        return Ok(new
        {
            message = "Visitor successfully checked in.",
            status = appointment.Status,
            checkInTime = appointment.CheckInTime
        });
    }

    // PUT: api/VisitAppointments/{id}/check-out
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpPut("{id}/check-out")]
    public async Task<IActionResult> CheckOutVisitor(int id)
    {
        var userID = GetCurrentUserID();
        if (userID == null)
            return Unauthorized();

        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        var appointment = await _context.visitappointments
            .FromSqlInterpolated(
                $"SELECT * FROM visitappointments WHERE AppointmentID = {id} FOR UPDATE")
            .FirstOrDefaultAsync();

        if (appointment == null)
            return NotFound(new
            {
                message = "Appointment not found."
            });

        if (appointment.Status != "CheckedIn" || appointment.CheckInTime == null)
        {
            return BadRequest(new
            {
                message =
                    "Visitor must check in before checking out."
            });
        }

        if (appointment.CheckOutTime != null)
        {
            return Conflict(new
            {
                message = "Visitor has already checked out."
            });
        }

        var nowUtc = DateTime.UtcNow;
        if (nowUtc < appointment.CheckInTime.Value)
        {
            return BadRequest(new
            {
                message = "Check-out time cannot be earlier than check-in time."
            });
        }

        var oldValues = new
        {
            appointment.Status,
            appointment.CheckOutTime
        };

        appointment.CheckOutTime = nowUtc;
        appointment.Status = "Completed";

        await _context.SaveChangesAsync();

        var newValues = new
        {
            appointment.Status,
            appointment.CheckOutTime
        };

        await _auditLogService.LogAsync(
            userID,
            "CHECK_OUT",
            "VisitAppointment",
            appointment.AppointmentID,
            CreateAuditDescription(oldValues, newValues));

        await transaction.CommitAsync();

        return Ok(new
        {
            message = "Visitor successfully checked out.",
            status = appointment.Status,
            checkOutTime = appointment.CheckOutTime
        });
    }

    private async Task AttachAppointmentAuditDetailsAsync(List<VisitAppointmentResponseDto> dtos)
    {
        if (dtos.Count == 0) return;

        var appointmentIds = dtos.Select(d => d.AppointmentID).Distinct().ToList();
        var logs = await _context.auditlogs
            .AsNoTracking()
            .Include(a => a.User)
            .Where(a => a.EntityName == "VisitAppointment" &&
                        a.EntityID != null &&
                        appointmentIds.Contains(a.EntityID.Value) &&
                        (a.Action == "REJECT" || a.Action == "CHECK_IN" || a.Action == "CHECK_OUT"))
            .OrderByDescending(a => a.CreatedAt)
            .ThenByDescending(a => a.AuditLogID)
            .ToListAsync();

        var rejectReasons = new Dictionary<int, string>();
        var checkedInBy = new Dictionary<int, string>();
        var checkedOutBy = new Dictionary<int, string>();

        foreach (var log in logs)
        {
            var id = log.EntityID!.Value;
            var actorName = log.User != null
                ? $"{log.User.FirstName} {log.User.LastName}".Trim()
                : null;

            if (log.Action == "REJECT" && !rejectReasons.ContainsKey(id))
            {
                var reason = ExtractReasonFromAuditDescription(log.Description);
                if (!string.IsNullOrWhiteSpace(reason))
                    rejectReasons[id] = reason;
            }
            else if (log.Action == "CHECK_IN" && !checkedInBy.ContainsKey(id) && !string.IsNullOrWhiteSpace(actorName))
            {
                checkedInBy[id] = actorName;
            }
            else if (log.Action == "CHECK_OUT" && !checkedOutBy.ContainsKey(id) && !string.IsNullOrWhiteSpace(actorName))
            {
                checkedOutBy[id] = actorName;
            }
        }

        foreach (var dto in dtos)
        {
            if (rejectReasons.TryGetValue(dto.AppointmentID, out var reason))
                dto.RejectionReason = reason;
            if (checkedInBy.TryGetValue(dto.AppointmentID, out var inBy))
                dto.CheckedInByName = inBy;
            if (checkedOutBy.TryGetValue(dto.AppointmentID, out var outBy))
                dto.CheckedOutByName = outBy;
        }
    }

    private static string? ExtractReasonFromAuditDescription(string? description)
    {
        if (string.IsNullOrWhiteSpace(description)) return null;
        try
        {
            using var doc = JsonDocument.Parse(description);
            if (doc.RootElement.TryGetProperty("newValues", out var newVals) &&
                newVals.ValueKind == JsonValueKind.Object &&
                newVals.TryGetProperty("reason", out var reasonEl))
            {
                var val = reasonEl.GetString();
                if (!string.IsNullOrWhiteSpace(val)) return val.Trim();
            }
        }
        catch
        {
            // Ignore non-JSON audit logs
        }
        return null;
    }
}
