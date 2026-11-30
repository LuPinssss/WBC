using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WBC.api.Data;
using WBC.api.Models.DTOs.Reports;
using Microsoft.AspNetCore.Authorization;

namespace WBC.api.Controllers;

[ApiController]
[Route("api/reports")]
[Authorize(Roles = "Super Admin,Administrator")]
public class ReportsController : ControllerBase
{
    private readonly WbcDbContext _context;

    public ReportsController(WbcDbContext context)
    {
        _context = context;
    }

    // 1. GET: api/reports/prisoner-overview
    [HttpGet("prisoner-overview")]
    public async Task<ActionResult<PrisonerOverviewDto>>
        GetPrisonerOverview()
    {
        var prisoners = _context.prisoners.AsNoTracking();

        var report = new PrisonerOverviewDto
        {
            TotalPrisoners = await prisoners.CountAsync(),

            ActivePrisoners = await prisoners.CountAsync(
                p => p.Status.ToLower() == "active"),

            InactivePrisoners = await prisoners.CountAsync(
                p => p.Status.ToLower() == "inactive"),

            OtherStatusPrisoners = await prisoners.CountAsync(
                p => p.Status.ToLower() != "active" &&
                     p.Status.ToLower() != "inactive")
        };

        return Ok(report);
    }

    // 2. GET: api/reports/cell-occupancy
    [HttpGet("cell-occupancy")]
    public async Task<ActionResult<CellOccupancyDto>>
        GetCellOccupancy()
    {
        var cells = await _context.cells
            .AsNoTracking()
            .Where(c => c.Status.ToLower() != "inactive")
            .OrderBy(c => c.CellNumber)
            .ToListAsync();

        var occupancyCounts = await _context.cellassignments
            .AsNoTracking()
            .Where(a => a.ReleasedAt == null)
            .GroupBy(a => a.CellID)
            .Select(g => new
            {
                CellID = g.Key,
                Occupied = g.Count()
            })
            .ToDictionaryAsync(x => x.CellID, x => x.Occupied);

        var cellItems = cells.Select(cell =>
        {
            int occupied = occupancyCounts.TryGetValue(
                cell.CellID, out int count) ? count : 0;

            int available = Math.Max(0, cell.Capacity - occupied);

            decimal rate = cell.Capacity > 0
                ? Math.Round((decimal)occupied / cell.Capacity * 100, 2)
                : 0;

            return new CellOccupancyItemDto
            {
                CellID = cell.CellID,
                CellNumber = cell.CellNumber,
                SecurityLevel = cell.SecurityLevel,
                Capacity = cell.Capacity,
                OccupiedSlots = occupied,
                AvailableSlots = available,
                OccupancyRate = rate,
                Status = cell.Status
            };
        }).ToList();

        int totalCapacity = cellItems.Sum(c => c.Capacity);
        int totalOccupied = cellItems.Sum(c => c.OccupiedSlots);

        var report = new CellOccupancyDto
        {
            TotalCells = cells.Count,
            TotalCapacity = totalCapacity,
            OccupiedSlots = totalOccupied,
            AvailableSlots = Math.Max(0, totalCapacity - totalOccupied),

            OccupancyRate = totalCapacity > 0
                ? Math.Round(
                    (decimal)totalOccupied / totalCapacity * 100, 2)
                : 0,

            Cells = cellItems
        };

        return Ok(report);
    }

    // 3. GET: api/reports/prisoner-classification
    [HttpGet("prisoner-classification")]
    public async Task<ActionResult<List<PrisonerClassificationDto>>>
        GetPrisonerClassification()
    {
        var report = await _context.prisoners
            .AsNoTracking()
            .GroupBy(p => p.SecurityClassification ?? "Unclassified")
            .Select(g => new PrisonerClassificationDto
            {
                Classification = g.Key,
                Count = g.Count()
            })
            .OrderByDescending(x => x.Count)
            .ToListAsync();

        return Ok(report);
    }

    // 4. GET: api/reports/admission-trends?months=12
    [HttpGet("admission-trends")]
    public async Task<ActionResult<List<AdmissionTrendDto>>>
        GetAdmissionTrends([FromQuery] int months = 12)
    {
        if (months < 1 || months > 60)
        {
            return BadRequest(new
            {
                message = "Months must be between 1 and 60."
            });
        }

        var today = DateOnly.FromDateTime(DateTime.Today);

        var currentMonth = new DateOnly(
            today.Year, today.Month, 1);

        var startMonth = currentMonth.AddMonths(-(months - 1));

        var startDate = startMonth;
        var endDate = currentMonth.AddMonths(1);

        var groupedAdmissions = await _context.prisoners
            .AsNoTracking()
            .Where(p => p.AdmissionDate >= startDate &&
                        p.AdmissionDate < endDate)
            .GroupBy(p => new
            {
                p.AdmissionDate.Year,
                p.AdmissionDate.Month
            })
            .Select(g => new
            {
                g.Key.Year,
                g.Key.Month,
                Count = g.Count()
            })
            .ToListAsync();

        var report = Enumerable.Range(0, months)
            .Select(i =>
            {
                var month = startMonth.AddMonths(i);

                var match = groupedAdmissions.FirstOrDefault(x =>
                    x.Year == month.Year &&
                    x.Month == month.Month);

                return new AdmissionTrendDto
                {
                    Year = month.Year,
                    Month = month.Month,
                    MonthName = month.ToString("MMMM"),
                    Admissions = match?.Count ?? 0
                };
            })
            .ToList();

        return Ok(report);
    }

    // 5. GET: api/reports/visitation-summary
    [HttpGet("visitation-summary")]
    public async Task<ActionResult<VisitationSummaryDto>>
        GetVisitationSummary()
    {
        var appointments = _context.visitappointments.AsNoTracking();

        var today = DateOnly.FromDateTime(DateTime.Today);

        var report = new VisitationSummaryDto
        {
            TotalAppointments = await appointments.CountAsync(),

            Pending = await appointments.CountAsync(
                a => a.Status.ToLower() == "pending"),

            Approved = await appointments.CountAsync(
                a => a.Status.ToLower() == "approved"),

            Rejected = await appointments.CountAsync(
                a => a.Status.ToLower() == "rejected"),

            Cancelled = await appointments.CountAsync(
                a => a.Status.ToLower() == "cancelled"),

            CheckedIn = await appointments.CountAsync(
                a => a.Status.ToLower() == "checkedin" ||
                     a.Status.ToLower() == "checked in"),

            Completed = await appointments.CountAsync(
                a => a.Status.ToLower() == "completed"),

            UpcomingAppointments = await appointments.CountAsync(
                a => a.AppointmentDate >= today &&
                     a.Status.ToLower() == "approved")
        };

        report.OtherStatuses = report.TotalAppointments -
            report.Pending -
            report.Approved -
            report.Rejected -
            report.Cancelled -
            report.CheckedIn -
            report.Completed;

        return Ok(report);
    }

    // 6. GET: api/reports/assignment-summary
    [HttpGet("assignment-summary")]
    public async Task<ActionResult<AssignmentSummaryDto>>
        GetAssignmentSummary()
    {
        var assignments = _context.cellassignments.AsNoTracking();

        var report = new AssignmentSummaryDto
        {
            TotalAssignments = await assignments.CountAsync(),

            ActiveAssignments = await assignments.CountAsync(
                a => a.ReleasedAt == null),

            ReleasedAssignments = await assignments.CountAsync(
                a => a.ReleasedAt != null)
        };

        return Ok(report);
    }
}
