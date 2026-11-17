using System.Security.Claims;
using AutoMapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WBC.api.Data;
using WBC.api.Models.DTOs;
using WBC.api.Models.Entities;

namespace WBC.api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class VisitAppointmentsController : ControllerBase
{
    private readonly WbcDbContext _context;
    private readonly IMapper _mapper;

    public VisitAppointmentsController(
        WbcDbContext context,
        IMapper mapper)
    {
        _context = context;
        _mapper = mapper;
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

    // Philippine local time (UTC+8)
    private DateTime GetPhilippineTime()
    {
        return DateTimeOffset.UtcNow
            .ToOffset(TimeSpan.FromHours(8))
            .DateTime;
    }

    // Validate appointment date and time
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

    // Check overlapping appointments for the same prisoner or visitor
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

    // GET: api/VisitAppointments
    // Staff only.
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
    // Staff can view any appointment.
    // Visitors can view their own appointments.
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
    // Visitors can request appointments for their own verified profile.
    [Authorize(Roles = "Visitor")]
    [HttpPost]
    public async Task<ActionResult<VisitAppointmentResponseDto>>
        CreateAppointment(CreateVisitAppointmentDto createDto)
    {
        var userID = GetCurrentUserID();

        if (userID == null)
            return Unauthorized();

        // Validate appointment date and time
        if (!ValidateAppointmentTime(
            createDto.AppointmentDate,
            createDto.StartTime,
            createDto.EndTime,
            out var timeError))
        {
            return BadRequest(new { message = timeError });
        }

        // Begin transaction
        await using var transaction =
            await _context.Database.BeginTransactionAsync();

        // Lock prisoner row to serialize bookings for this prisoner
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

        // Lock visitor row to serialize bookings by this visitor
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

        // Check schedule conflicts while both rows are locked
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

        // Create appointment using authenticated visitor identity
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

        await transaction.CommitAsync();

        var response =
            _mapper.Map<VisitAppointmentResponseDto>(appointment);

        return CreatedAtAction(
            nameof(GetAppointment),
            new { id = appointment.AppointmentID },
            response);
    }

    // PUT: api/VisitAppointments/{id}
    // Managers can update any pending appointment.
    // Visitors can update only their own pending appointment.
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
            .FirstOrDefaultAsync(a => a.AppointmentID == id);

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

        // Lock the relevant records before checking conflicts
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

        appointment.AppointmentDate = updateDto.AppointmentDate;
        appointment.StartTime = updateDto.StartTime;
        appointment.EndTime = updateDto.EndTime;
        appointment.Purpose = updateDto.Purpose;

        await _context.SaveChangesAsync();

        await transaction.CommitAsync();

        return Ok(new
        {
            message = "Appointment successfully updated."
        });
    }

    // DELETE: api/VisitAppointments/{id}
    // Staff can cancel any eligible appointment.
    // Visitors can cancel only their own eligible appointment.
    [Authorize]
    [HttpDelete("{id}")]
    public async Task<IActionResult> CancelAppointment(int id)
    {
        var appointment = await _context.visitappointments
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

        if (appointment.Status != "Pending" &&
            appointment.Status != "Approved")
        {
            return BadRequest(new
            {
                message = "This appointment cannot be cancelled."
            });
        }

        appointment.Status = "Cancelled";

        await _context.SaveChangesAsync();

        return Ok(new
        {
            message = "Appointment successfully cancelled."
        });
    }

    // PUT: api/VisitAppointments/{id}/decision?approve=true
    // Only Super Admin and Administrator can approve or reject.
    [Authorize(Roles = "Super Admin,Administrator")]
    [HttpPut("{id}/decision")]
    public async Task<IActionResult> DecideAppointment(
        int id,
        [FromQuery] bool approve)
    {
        var appointment = await _context.visitappointments
            .FirstOrDefaultAsync(a => a.AppointmentID == id);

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

        var userID = GetCurrentUserID();

        if (userID == null)
            return Unauthorized();

        appointment.Status = approve ? "Approved" : "Rejected";
        appointment.ApprovedByUserID = userID.Value;
        appointment.ApprovedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();

        return Ok(new
        {
            message = approve
                ? "Appointment successfully approved."
                : "Appointment successfully rejected."
        });
    }

    // PUT: api/VisitAppointments/{id}/check-in
    // Staff only.
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpPut("{id}/check-in")]
    public async Task<IActionResult> CheckInVisitor(int id)
    {
        var appointment = await _context.visitappointments
            .FirstOrDefaultAsync(a => a.AppointmentID == id);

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

        appointment.CheckInTime = DateTime.UtcNow;
        appointment.Status = "CheckedIn";

        await _context.SaveChangesAsync();

        return Ok(new
        {
            message = "Visitor successfully checked in."
        });
    }

    // PUT: api/VisitAppointments/{id}/check-out
    // Staff only.
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpPut("{id}/check-out")]
    public async Task<IActionResult> CheckOutVisitor(int id)
    {
        var appointment = await _context.visitappointments
            .FirstOrDefaultAsync(a => a.AppointmentID == id);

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

        appointment.CheckOutTime = DateTime.UtcNow;
        appointment.Status = "Completed";

        await _context.SaveChangesAsync();

        return Ok(new
        {
            message = "Visitor successfully checked out."
        });
    }
}
