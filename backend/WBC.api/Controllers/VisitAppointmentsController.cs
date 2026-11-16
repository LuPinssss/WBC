using AutoMapper;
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

    // GET: api/VisitAppointments
    [HttpGet]
    public async Task<ActionResult<IEnumerable<VisitAppointmentResponseDto>>>
        GetAppointments()
    {
        var appointments = await _context.visitappointments
            .ToListAsync();

        return Ok(
            _mapper.Map<IEnumerable<VisitAppointmentResponseDto>>(
                appointments
            )
        );
    }

    // GET: api/VisitAppointments/5
    [HttpGet("{id}")]
    public async Task<ActionResult<VisitAppointmentResponseDto>>
        GetAppointment(int id)
    {
        var appointment = await _context.visitappointments
            .FindAsync(id);

        if (appointment == null)
            return NotFound("Appointment not found.");

        return Ok(
            _mapper.Map<VisitAppointmentResponseDto>(appointment)
        );
    }

    // POST: api/VisitAppointments
    [HttpPost]
    public async Task<ActionResult<VisitAppointmentResponseDto>>
        CreateAppointment(CreateVisitAppointmentDto createDto)
    {
        if (createDto.EndTime <= createDto.StartTime)
            return BadRequest("End time must be later than start time.");

        if (createDto.AppointmentDate <
            DateOnly.FromDateTime(DateTime.Today))
            return BadRequest("Appointment date cannot be in the past.");

        var visitor = await _context.visitors
            .FirstOrDefaultAsync(v =>
                v.VisitorID == createDto.VisitorID &&
                v.VerificationStatus == "Verified");

        if (visitor == null)
            return BadRequest("Visitor does not exist or is not verified.");

        var prisonerExists = await _context.prisoners
            .AnyAsync(p =>
                p.PrisonerID == createDto.PrisonerID &&
                p.Status == "Active");

        if (!prisonerExists)
            return BadRequest("Prisoner does not exist or is inactive.");

        var appointment = _mapper.Map<visitappointment>(createDto);

        appointment.Status = "Pending";
        appointment.CreatedAt = DateTime.UtcNow;

        _context.visitappointments.Add(appointment);
        await _context.SaveChangesAsync();

        var response =
            _mapper.Map<VisitAppointmentResponseDto>(appointment);

        return CreatedAtAction(
            nameof(GetAppointment),
            new { id = appointment.AppointmentID },
            response
        );
    }

    // PUT: api/VisitAppointments/5
    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateAppointment(
        int id,
        UpdateVisitAppointmentDto updateDto)
    {
        var appointment = await _context.visitappointments
            .FindAsync(id);

        if (appointment == null)
            return NotFound("Appointment not found.");

        if (appointment.Status != "Pending")
            return BadRequest(
                "Only pending appointments can be updated.");

        if (updateDto.EndTime <= updateDto.StartTime)
            return BadRequest("End time must be later than start time.");

        if (updateDto.AppointmentDate <
            DateOnly.FromDateTime(DateTime.Today))
            return BadRequest("Appointment date cannot be in the past.");

        _mapper.Map(updateDto, appointment);

        await _context.SaveChangesAsync();

        return Ok("Appointment successfully updated.");
    }

    // DELETE: api/VisitAppointments/5
    [HttpDelete("{id}")]
    public async Task<IActionResult> CancelAppointment(int id)
    {
        var appointment = await _context.visitappointments
            .FindAsync(id);

        if (appointment == null)
            return NotFound("Appointment not found.");

        if (appointment.Status != "Pending" &&
            appointment.Status != "Approved")
        {
            return BadRequest(
                "This appointment cannot be cancelled.");
        }

        appointment.Status = "Cancelled";

        await _context.SaveChangesAsync();

        return Ok("Appointment successfully cancelled.");
    }

    // PUT: api/VisitAppointments/5/decision
    [HttpPut("{id}/decision")]
    public async Task<IActionResult> DecideAppointment(
        int id,
        [FromQuery] bool approve,
        [FromQuery] int approvedByUserID)
    {
        var appointment = await _context.visitappointments
            .FindAsync(id);

        if (appointment == null)
            return NotFound("Appointment not found.");

        if (appointment.Status != "Pending")
            return BadRequest(
                "Only pending appointments can be approved or rejected.");

        var userExists = await _context.users
            .AnyAsync(u =>
                u.UserID == approvedByUserID &&
                u.IsActive == true);

        if (!userExists)
            return BadRequest("Approving user does not exist or is inactive.");

        appointment.Status = approve ? "Approved" : "Rejected";
        appointment.ApprovedByUserID = approvedByUserID;
        appointment.ApprovedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();

        return Ok(approve
            ? "Appointment successfully approved."
            : "Appointment successfully rejected.");
    }

    // PUT: api/VisitAppointments/5/check-in
    [HttpPut("{id}/check-in")]
    public async Task<IActionResult> CheckInVisitor(int id)
    {
        var appointment = await _context.visitappointments
            .FindAsync(id);

        if (appointment == null)
            return NotFound("Appointment not found.");

        if (appointment.Status != "Approved")
            return BadRequest(
                "Only approved appointments can check in.");

        if (appointment.CheckInTime != null)
            return BadRequest("Visitor has already checked in.");

        appointment.CheckInTime = DateTime.UtcNow;
        appointment.Status = "CheckedIn";

        await _context.SaveChangesAsync();

        return Ok("Visitor successfully checked in.");
    }

    // PUT: api/VisitAppointments/5/check-out
    [HttpPut("{id}/check-out")]
    public async Task<IActionResult> CheckOutVisitor(int id)
    {
        var appointment = await _context.visitappointments
            .FindAsync(id);

        if (appointment == null)
            return NotFound("Appointment not found.");

        if (appointment.Status != "CheckedIn")
            return BadRequest(
                "Visitor must check in before checking out.");

        appointment.CheckOutTime = DateTime.UtcNow;
        appointment.Status = "Completed";

        await _context.SaveChangesAsync();

        return Ok("Visitor successfully checked out.");
    }
}
