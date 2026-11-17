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
        var userID = User.FindFirstValue(ClaimTypes.NameIdentifier);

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

    // GET: api/VisitAppointments
    // Staff only.
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpGet]
    public async Task<ActionResult<IEnumerable<VisitAppointmentResponseDto>>>
        GetAppointments()
    {
        var appointments = await _context.visitappointments
            .ToListAsync();

        return Ok(
            _mapper.Map<IEnumerable<VisitAppointmentResponseDto>>(
                appointments));
    }

    // GET: api/VisitAppointments/5
    // Staff can view any appointment; Visitors can view their own.
    [Authorize]
    [HttpGet("{id}")]
    public async Task<ActionResult<VisitAppointmentResponseDto>>
        GetAppointment(int id)
    {
        var appointment = await _context.visitappointments
            .FindAsync(id);

        if (appointment == null)
            return NotFound(new { message = "Appointment not found." });

        if (!IsStaff())
        {
            var userID = GetCurrentUserID();

            if (userID == null ||
                !await OwnsAppointment(id, userID.Value))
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

        var visitor = await _context.visitors
            .FirstOrDefaultAsync(v =>
                v.UserID == userID.Value &&
                v.VerificationStatus == "Verified");

        if (visitor == null)
            return BadRequest(new
            {
                message = "A verified visitor profile is required."
            });

        var accountIsActive = await _context.users
            .AnyAsync(u => u.UserID == userID.Value &&
                           u.IsActive == true);

        if (!accountIsActive)
            return Forbid();

        if (createDto.EndTime <= createDto.StartTime)
            return BadRequest(new
            {
                message = "End time must be later than start time."
            });

        if (createDto.AppointmentDate <
            DateOnly.FromDateTime(DateTime.Today))
            return BadRequest(new
            {
                message = "Appointment date cannot be in the past."
            });

        var prisonerExists = await _context.prisoners
            .AnyAsync(p =>
                p.PrisonerID == createDto.PrisonerID &&
                p.Status == "Active");

        if (!prisonerExists)
            return BadRequest(new
            {
                message = "Prisoner does not exist or is inactive."
            });

        // Create manually. Never trust the VisitorID from the request.
        var appointment = new visitappointment
        {
            VisitorID = visitor.VisitorID,
            PrisonerID = createDto.PrisonerID,
            AppointmentDate = createDto.AppointmentDate,
            StartTime = createDto.StartTime,
            EndTime = createDto.EndTime,
            Purpose = createDto.Purpose,
            Status = "Pending",
            CreatedAt = DateTime.UtcNow
        };

        _context.visitappointments.Add(appointment);
        await _context.SaveChangesAsync();

        var response =
            _mapper.Map<VisitAppointmentResponseDto>(appointment);

        return CreatedAtAction(
            nameof(GetAppointment),
            new { id = appointment.AppointmentID },
            response);
    }

    // PUT: api/VisitAppointments/5
    // Managers can update any pending appointment.
    // Visitors can update only their own pending appointment.
    [Authorize]
    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateAppointment(
        int id,
        UpdateVisitAppointmentDto updateDto)
    {
        var appointment = await _context.visitappointments
            .FirstOrDefaultAsync(a => a.AppointmentID == id);

        if (appointment == null)
            return NotFound(new { message = "Appointment not found." });

        if (!IsManager())
        {
            var userID = GetCurrentUserID();

            if (userID == null ||
                !await OwnsAppointment(id, userID.Value))
                return Forbid();

            if (!User.IsInRole("Visitor"))
                return Forbid();
        }

        if (appointment.Status != "Pending")
            return BadRequest(new
            {
                message = "Only pending appointments can be updated."
            });

        if (updateDto.EndTime <= updateDto.StartTime)
            return BadRequest(new
            {
                message = "End time must be later than start time."
            });

        if (updateDto.AppointmentDate <
            DateOnly.FromDateTime(DateTime.Today))
            return BadRequest(new
            {
                message = "Appointment date cannot be in the past."
            });

        appointment.AppointmentDate = updateDto.AppointmentDate;
        appointment.StartTime = updateDto.StartTime;
        appointment.EndTime = updateDto.EndTime;
        appointment.Purpose = updateDto.Purpose;

        await _context.SaveChangesAsync();

        return Ok(new
        {
            message = "Appointment successfully updated."
        });
    }

    // DELETE: api/VisitAppointments/5
    // Staff can cancel any eligible appointment.
    // Visitors can cancel only their own eligible appointment.
    [Authorize]
    [HttpDelete("{id}")]
    public async Task<IActionResult> CancelAppointment(int id)
    {
        var appointment = await _context.visitappointments
            .FirstOrDefaultAsync(a => a.AppointmentID == id);

        if (appointment == null)
            return NotFound(new { message = "Appointment not found." });

        if (!IsStaff())
        {
            var userID = GetCurrentUserID();

            if (userID == null ||
                !User.IsInRole("Visitor") ||
                !await OwnsAppointment(id, userID.Value))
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

    // PUT: api/VisitAppointments/5/decision?approve=true
    // Staff only. Approver identity comes from the JWT.
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpPut("{id}/decision")]
    public async Task<IActionResult> DecideAppointment(
        int id,
        [FromQuery] bool approve)
    {
        var appointment = await _context.visitappointments
            .FirstOrDefaultAsync(a => a.AppointmentID == id);

        if (appointment == null)
            return NotFound(new { message = "Appointment not found." });

        if (appointment.Status != "Pending")
            return BadRequest(new
            {
                message = "Only pending appointments can be approved or rejected."
            });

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

    // PUT: api/VisitAppointments/5/check-in
    // Staff only.
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpPut("{id}/check-in")]
    public async Task<IActionResult> CheckInVisitor(int id)
    {
        var appointment = await _context.visitappointments
            .FirstOrDefaultAsync(a => a.AppointmentID == id);

        if (appointment == null)
            return NotFound(new { message = "Appointment not found." });

        if (appointment.Status != "Approved")
            return BadRequest(new
            {
                message = "Only approved appointments can check in."
            });

        if (appointment.CheckInTime != null)
            return BadRequest(new
            {
                message = "Visitor has already checked in."
            });

        appointment.CheckInTime = DateTime.UtcNow;
        appointment.Status = "CheckedIn";

        await _context.SaveChangesAsync();

        return Ok(new
        {
            message = "Visitor successfully checked in."
        });
    }

    // PUT: api/VisitAppointments/5/check-out
    // Staff only.
    [Authorize(Roles = "Super Admin,Administrator,Personnel")]
    [HttpPut("{id}/check-out")]
    public async Task<IActionResult> CheckOutVisitor(int id)
    {
        var appointment = await _context.visitappointments
            .FirstOrDefaultAsync(a => a.AppointmentID == id);

        if (appointment == null)
            return NotFound(new { message = "Appointment not found." });

        if (appointment.Status != "CheckedIn")
            return BadRequest(new
            {
                message = "Visitor must check in before checking out."
            });

        appointment.CheckOutTime = DateTime.UtcNow;
        appointment.Status = "Completed";

        await _context.SaveChangesAsync();

        return Ok(new
        {
            message = "Visitor successfully checked out."
        });
    }
}
