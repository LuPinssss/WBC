using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MySqlConnector;

namespace WBC.api.Controllers;

/// Read-only BI data from the data warehouse (wbc_warehouse_restored).
/// Uses its own connection string (ConnectionStrings:WbcWarehouse) so the API never
/// needs write access to the warehouse. Super Admin only; the browser never talks to the DB.
[ApiController]
[Route("api/warehouse")]
[Authorize(Roles = "Super Admin")]
public class WarehouseController : ControllerBase
{
    private readonly string? _connectionString;
    private readonly ILogger<WarehouseController> _logger;

    public WarehouseController(IConfiguration configuration, ILogger<WarehouseController> logger)
    {
        _connectionString = configuration.GetConnectionString("WbcWarehouse");
        _logger = logger;
    }

    // GET: api/warehouse/analytics
    [HttpGet("analytics")]
    public async Task<IActionResult> GetAnalytics(CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(_connectionString))
        {
            return StatusCode(503, new
            {
                message = "The data warehouse connection (ConnectionStrings:WbcWarehouse) is not configured."
            });
        }

        try
        {
            await using var connection = new MySqlConnection(_connectionString);
            await connection.OpenAsync(cancellationToken);

            var kpis = (await QueryAsync(connection, @"
                SELECT
                    (SELECT COUNT(*) FROM DimPrisoner) AS prisoners,
                    (SELECT COUNT(*) FROM DimCell) AS cells,
                    (SELECT COALESCE(SUM(Capacity), 0) FROM DimCell) AS capacity,
                    (SELECT COUNT(*) FROM FactCellAssignment WHERE ReleasedAt IS NULL) AS activeAssignments,
                    (SELECT COUNT(*) FROM FactCellAssignment WHERE ReleasedAt IS NOT NULL) AS releasedAssignments
                ", cancellationToken)).FirstOrDefault();

            var monthly = await QueryAsync(connection, @"
                SELECT DATE_FORMAT(AssignedAt, '%Y-%m') AS yearMonth,
                       COUNT(*) AS total,
                       SUM(ReleasedAt IS NULL) AS active,
                       SUM(ReleasedAt IS NOT NULL) AS released
                FROM FactCellAssignment
                GROUP BY DATE_FORMAT(AssignedAt, '%Y-%m')
                ORDER BY yearMonth
                ", cancellationToken);

            var classification = await QueryAsync(connection, @"
                SELECT COALESCE(p.SecurityClassification, 'Unknown') AS classification,
                       COUNT(*) AS total,
                       SUM(f.ReleasedAt IS NULL) AS active
                FROM FactCellAssignment f
                JOIN DimPrisoner p ON p.PrisonerKey = f.PrisonerKey
                GROUP BY COALESCE(p.SecurityClassification, 'Unknown')
                ORDER BY total DESC
                ", cancellationToken);

            var gender = await QueryAsync(connection, @"
                SELECT COALESCE(Gender, 'Unknown') AS gender, COUNT(*) AS total
                FROM DimPrisoner
                GROUP BY COALESCE(Gender, 'Unknown')
                ORDER BY total DESC
                ", cancellationToken);

            var cellActivity = await QueryAsync(connection, @"
                SELECT c.CellNumber AS cellNumber,
                       c.SecurityLevel AS securityLevel,
                       c.Capacity AS capacity,
                       COUNT(*) AS assignments,
                       ROUND(AVG(f.DurationMinutes) / 1440, 1) AS avgDaysHeld
                FROM FactCellAssignment f
                JOIN DimCell c ON c.CellKey = f.CellKey
                GROUP BY c.CellKey, c.CellNumber, c.SecurityLevel, c.Capacity
                ORDER BY assignments DESC, c.CellNumber
                LIMIT 20
                ", cancellationToken);

            var etl = await QueryAsync(connection, @"
                SELECT SourceTable AS sourceTable, LastSuccessfulLoad AS lastSuccessfulLoad
                FROM ETLControl
                ORDER BY SourceTable
                ", cancellationToken);

            return Ok(new
            {
                source = connection.Database,
                generatedAtUtc = DateTime.UtcNow,
                kpis,
                monthly,
                classification,
                gender,
                cellActivity,
                etl
            });
        }
        catch (MySqlException ex)
        {
            _logger.LogError(ex, "Warehouse query failed.");
            return StatusCode(503, new { message = "The data warehouse is unavailable or the BI account lacks permission." });
        }
    }

    // Runs a fixed (non-user-supplied) query and returns each row as column -> value.
    private static async Task<List<Dictionary<string, object?>>> QueryAsync(
        MySqlConnection connection, string sql, CancellationToken cancellationToken)
    {
        await using var command = new MySqlCommand(sql, connection) { CommandTimeout = 30 };
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);

        var rows = new List<Dictionary<string, object?>>();
        while (await reader.ReadAsync(cancellationToken))
        {
            var row = new Dictionary<string, object?>();
            for (var i = 0; i < reader.FieldCount; i++)
            {
                row[reader.GetName(i)] = reader.IsDBNull(i) ? null : reader.GetValue(i);
            }
            rows.Add(row);
        }
        return rows;
    }
}