using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WBC.api.Data;
using WBC.api.Models.DTOs.Reports;
using WBC.api.Services.AI;

namespace WBC.api.Controllers;

[ApiController]
[Route("api/reports")]
[Authorize(Roles = "Super Admin,Administrator,Personnel")]
public class ReportsController : ControllerBase
{
    private readonly WbcDbContext _context;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _config;
    private readonly MongoAiRepository _mongoAi;

    public ReportsController(
        WbcDbContext context,
        IHttpClientFactory httpClientFactory,
        IConfiguration config,
        MongoAiRepository mongoAi)
    {
        _context = context;
        _httpClientFactory = httpClientFactory;
        _config = config;
        _mongoAi = mongoAi;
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

    private static string CleanJsonText(string raw)
    {
        var trimmed = raw.Trim();
        if (!trimmed.StartsWith("```", StringComparison.Ordinal))
            return trimmed;
        var newline = trimmed.IndexOf('\n');
        if (newline >= 0) trimmed = trimmed[(newline + 1)..];
        var endFence = trimmed.LastIndexOf("```", StringComparison.Ordinal);
        if (endFence >= 0) trimmed = trimmed[..endFence];
        return trimmed.Trim();
    }

    // 7. POST: api/reports/ai-summary
    [HttpPost("ai-summary")]
    public async Task<IActionResult> GenerateAiSummary(
        [FromBody] JsonElement aggregatePayload,
        CancellationToken ct)
    {
        var fallbackItems = new List<string>
        {
            "Fallback rule summary generated from current aggregate operational counts.",
            "Review active cell occupancy, prisoner custody status, and pending visitation approvals during shift handoff.",
            "Confirm security classification alignment and separation rules before new cell placements."
        };

        var apiKey = _config["Gemini:ApiKey"];
        var model = string.IsNullOrWhiteSpace(_config["Gemini:Model"])
            ? "gemini-3.5-flash-lite"
            : _config["Gemini:Model"]!.Trim();

        if (string.IsNullOrWhiteSpace(apiKey))
        {
            await _mongoAi.TrySaveBiInsightAsync(
                "bi_summary", "fallback_rule", "rule-based-bi-v1",
                "Gemini:ApiKey not configured", aggregatePayload, ct);

            return Ok(new
            {
                source = "fallback_rule",
                model = "rule-based-bi-v1",
                items = fallbackItems,
                note = "Fallback rule active: Gemini:ApiKey is not configured."
            });
        }

        try
        {
            var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(10);
            // Key goes in the x-goog-api-key header so it never appears in URLs or request logs.
            var url = $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(model)}:generateContent";
            client.DefaultRequestHeaders.Add("x-goog-api-key", apiKey.Trim());

            var body = new
            {
                system_instruction = new
                {
                    parts = new[]
                    {
                        new { text = "You are a correctional BI analyst. Summarize ONLY the provided non-PII aggregate metrics into 3 to 5 concise operational bullets. Never invent PII or names. Return strict JSON: {\"items\": [\"...\"]}." }
                    }
                },
                contents = new[]
                {
                    new { parts = new[] { new { text = aggregatePayload.GetRawText() } } }
                },
                generationConfig = new
                {
                    temperature = 0.2,
                    responseMimeType = "application/json"
                }
            };

            using var resp = await client.PostAsJsonAsync(url, body, ct);
            if (!resp.IsSuccessStatusCode)
            {
                var reason = $"Gemini HTTP {(int)resp.StatusCode}";
                await _mongoAi.TrySaveBiInsightAsync("bi_summary", "fallback_rule", model, reason, aggregatePayload, ct);
                return Ok(new
                {
                    source = "fallback_rule",
                    model = "rule-based-bi-v1",
                    items = fallbackItems,
                    note = $"Fallback rule active ({reason})."
                });
            }

            using var doc = await JsonDocument.ParseAsync(await resp.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            var text = doc.RootElement.GetProperty("candidates")[0].GetProperty("content").GetProperty("parts")[0].GetProperty("text").GetString();
            using var parsed = JsonDocument.Parse(CleanJsonText(text ?? "{}"));
            var aiItems = parsed.RootElement.TryGetProperty("items", out var arr) && arr.ValueKind == JsonValueKind.Array
                ? arr.EnumerateArray().Select(x => x.GetString()).Where(s => !string.IsNullOrWhiteSpace(s)).Cast<string>().Take(5).ToList()
                : new List<string>();

            if (aiItems.Count == 0)
            {
                await _mongoAi.TrySaveBiInsightAsync("bi_summary", "fallback_rule", model, "Empty AI items", aggregatePayload, ct);
                return Ok(new
                {
                    source = "fallback_rule",
                    model = "rule-based-bi-v1",
                    items = fallbackItems,
                    note = "Fallback rule active (AI returned empty items)."
                });
            }

            await _mongoAi.TrySaveBiInsightAsync("bi_summary", "ai", model, null, aggregatePayload, ct);
            return Ok(new
            {
                source = "ai",
                model,
                items = aiItems,
                note = (string?)null
            });
        }
        catch (Exception ex)
        {
            await _mongoAi.TrySaveBiInsightAsync("bi_summary", "fallback_rule", model, ex.Message, aggregatePayload, ct);
            return Ok(new
            {
                source = "fallback_rule",
                model = "rule-based-bi-v1",
                items = fallbackItems,
                note = "Fallback rule active (AI request timed out or failed)."
            });
        }
    }

    // 8. POST: api/reports/ai-prisoner-report
    [HttpPost("ai-prisoner-report")]
    public async Task<IActionResult> CreateAiPrisonerReport(
        [FromBody] JsonElement aggregatePayload,
        CancellationToken ct)
    {
        var fallbackSections = new[]
        {
            new { heading = "1. Custody & Population Status", body = "Generated via rule-based fallback using live prisoner custody counts." },
            new { heading = "2. Security Classification & Intake", body = "Review prisoner security classification distribution and recent monthly admission counts." },
            new { heading = "3. Cell Occupancy & Assignment Load", body = "Check active cell utilization, open slots, and active vs. released assignments." },
            new { heading = "4. Visitation & Operational Priorities", body = "Monitor pending visitation approvals and upcoming scheduled visits." }
        };

        var apiKey = _config["Gemini:ApiKey"];
        var model = string.IsNullOrWhiteSpace(_config["Gemini:Model"])
            ? "gemini-3.5-flash-lite"
            : _config["Gemini:Model"]!.Trim();

        if (string.IsNullOrWhiteSpace(apiKey))
        {
            await _mongoAi.TrySaveBiInsightAsync("bi_prisoner_report", "fallback_rule", "rule-based-bi-v1", "Gemini:ApiKey missing", aggregatePayload, ct);
            return Ok(new
            {
                source = "fallback_rule",
                model = "rule-based-bi-v1",
                title = "Prisoner Operational Report (Fallback Rule)",
                sections = fallbackSections
            });
        }

        try
        {
            var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(10);
            // Key goes in the x-goog-api-key header so it never appears in URLs or request logs.
            var url = $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(model)}:generateContent";
            client.DefaultRequestHeaders.Add("x-goog-api-key", apiKey.Trim());

            var body = new
            {
                system_instruction = new
                {
                    parts = new[]
                    {
                        new { text = "You are a correctional operations report writer. Create a concise 4-section operational report strictly from the provided non-PII aggregate JSON. Never include PII. Return strict JSON: {\"title\": \"...\", \"sections\": [{\"heading\": \"...\", \"body\": \"...\"}]}." }
                    }
                },
                contents = new[]
                {
                    new { parts = new[] { new { text = aggregatePayload.GetRawText() } } }
                },
                generationConfig = new
                {
                    temperature = 0.2,
                    responseMimeType = "application/json"
                }
            };

            using var resp = await client.PostAsJsonAsync(url, body, ct);
            if (!resp.IsSuccessStatusCode)
            {
                var reason = $"Gemini HTTP {(int)resp.StatusCode}";
                await _mongoAi.TrySaveBiInsightAsync("bi_prisoner_report", "fallback_rule", model, reason, aggregatePayload, ct);
                return Ok(new
                {
                    source = "fallback_rule",
                    model = "rule-based-bi-v1",
                    title = "Prisoner Operational Report (Fallback Rule)",
                    sections = fallbackSections
                });
            }

            using var doc = await JsonDocument.ParseAsync(await resp.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            var text = doc.RootElement.GetProperty("candidates")[0].GetProperty("content").GetProperty("parts")[0].GetProperty("text").GetString();
            using var parsed = JsonDocument.Parse(CleanJsonText(text ?? "{}"));

            var title = parsed.RootElement.TryGetProperty("title", out var tEl) && !string.IsNullOrWhiteSpace(tEl.GetString())
                ? tEl.GetString()!
                : "Prisoner Operational Report (AI)";

            var sections = new List<object>();
            if (parsed.RootElement.TryGetProperty("sections", out var sArr) && sArr.ValueKind == JsonValueKind.Array)
            {
                foreach (var sec in sArr.EnumerateArray())
                {
                    var h = sec.TryGetProperty("heading", out var hEl) ? hEl.GetString() : null;
                    var b = sec.TryGetProperty("body", out var bEl) ? bEl.GetString() : null;
                    if (!string.IsNullOrWhiteSpace(h) && !string.IsNullOrWhiteSpace(b))
                        sections.Add(new { heading = h, body = b });
                }
            }

            if (sections.Count == 0)
            {
                await _mongoAi.TrySaveBiInsightAsync("bi_prisoner_report", "fallback_rule", model, "Empty AI sections", aggregatePayload, ct);
                return Ok(new
                {
                    source = "fallback_rule",
                    model = "rule-based-bi-v1",
                    title = "Prisoner Operational Report (Fallback Rule)",
                    sections = fallbackSections
                });
            }

            await _mongoAi.TrySaveBiInsightAsync("bi_prisoner_report", "ai", model, null, aggregatePayload, ct);
            return Ok(new
            {
                source = "ai",
                model,
                title,
                sections
            });
        }
        catch (Exception ex)
        {
            await _mongoAi.TrySaveBiInsightAsync("bi_prisoner_report", "fallback_rule", model, ex.Message, aggregatePayload, ct);
            return Ok(new
            {
                source = "fallback_rule",
                model = "rule-based-bi-v1",
                title = "Prisoner Operational Report (Fallback Rule)",
                sections = fallbackSections
            });
        }
    }
}