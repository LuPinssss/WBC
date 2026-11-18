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

    // GET: api/VisitAppointments
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpGet]
    public async Task<ActionResult<IEnumerable<VisitAppointmentResponseDto>>>
        GetAppointments()
    {
        var appointments = await _context.visitappointments
            .AsNoTracking()
            .ToListAsync();

        return Ok(
            _mapper.Map<IEnumerable<VisitAppointmentResponseDto>>(
                appointments));
    }

    // GET: api/VisitAppointments/{id}
    [Authorize]
    [HttpGet("{id}")]
    public async Task<ActionResult<VisitAppointmentResponseDto>>
        GetAppointment(int id)
    {
        var appointment = await _context.visitappointments
            .AsNoTracking()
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

        return Ok(
            _mapper.Map<VisitAppointmentResponseDto>(appointment));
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

        var visitor = await _context.visitors
            .FromSqlInterpolated(
                $"SELECT * FROM visitors WHERE UserID = {userID.Value} FOR UPDATE")
            .FirstOrDefaultAsync();

        if (visitor == null ||
            visitor.VerificationStatus != "Verified")
        {
            return BadRequest(new
            {
                message = "A verified visitor profile is required."
            });
        }

        var accountIsActive = await _context.users
            .AnyAsync(u =>
                u.UserID == userID.Value &&
                u.IsActive == true);

        if (!accountIsActive)
            return Forbid();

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
    [Authorize(Roles = "Super Admin,Administrator")]
    [HttpPut("{id}/decision")]
    public async Task<IActionResult> DecideAppointment(
        int id,
        [FromQuery] bool approve)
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
            appointment.ApprovedAt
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
                : "Appointment successfully rejected."
        });
    }

    // PUT: api/VisitAppointments/{id}/check-in
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpPut("{id}/check-in")]
    public async Task<IActionResult> CheckInVisitor(int id)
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
            message = "Visitor successfully checked in."
        });
    }

    // PUT: api/VisitAppointments/{id}/check-out
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpPut("{id}/check-out")]
    public async Task<IActionResult> CheckOutVisitor(int id)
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

        if (appointment.Status != "CheckedIn")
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

        var oldValues = new
        {
            appointment.Status,
            appointment.CheckOutTime
        };

        appointment.CheckOutTime = DateTime.UtcNow;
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
            message = "Visitor successfully checked out."
        });
    }
}
