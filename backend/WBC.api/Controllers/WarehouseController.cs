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

    // GET: api/warehouse/analytics?from=2026-01-01&to=2026-06-30
    // from/to (optional, inclusive) filter FactCellAssignment.AssignedAt for the
    // monthly / classification / cell-activity sections. KPIs, gender and ETL are never filtered.
    [HttpGet("analytics")]
    public async Task<IActionResult> GetAnalytics(
        [FromQuery] DateTime? from,
        [FromQuery] DateTime? to,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(_connectionString))
        {
            return StatusCode(503, new
            {
                message = "The data warehouse connection (ConnectionStrings:WbcWarehouse) is not configured."
            });
        }

        if (from.HasValue && to.HasValue && from.Value.Date > to.Value.Date)
        {
            return BadRequest(new { message = "'from' must be on or before 'to'." });
        }

        // Inclusive date range -> [from, to + 1 day) so the whole 'to' day is included.
        // A NULL parameter disables that side of the filter.
        var fromParam = from?.Date;
        var toExclusiveParam = to?.Date.AddDays(1);
        const string dateFilter = "(@from IS NULL OR f.AssignedAt >= @from) AND (@toExclusive IS NULL OR f.AssignedAt < @toExclusive)";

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
                ", null, cancellationToken)).FirstOrDefault();

            var filterParams = new Dictionary<string, object?>
            {
                ["@from"] = fromParam,
                ["@toExclusive"] = toExclusiveParam
            };

            var monthly = await QueryAsync(connection, $@"
                SELECT DATE_FORMAT(f.AssignedAt, '%Y-%m') AS yearMonth,
                       COUNT(*) AS total,
                       COALESCE(SUM(f.ReleasedAt IS NULL), 0) AS active,
                       COALESCE(SUM(f.ReleasedAt IS NOT NULL), 0) AS released
                FROM FactCellAssignment f
                WHERE {dateFilter}
                GROUP BY DATE_FORMAT(f.AssignedAt, '%Y-%m')
                ORDER BY yearMonth
                ", filterParams, cancellationToken);

            var classification = await QueryAsync(connection, $@"
                SELECT COALESCE(p.SecurityClassification, 'Unknown') AS classification,
                       COUNT(*) AS total,
                       COALESCE(SUM(f.ReleasedAt IS NULL), 0) AS active,
                       COALESCE(SUM(f.ReleasedAt IS NOT NULL), 0) AS released
                FROM FactCellAssignment f
                JOIN DimPrisoner p ON p.PrisonerKey = f.PrisonerKey
                WHERE {dateFilter}
                GROUP BY COALESCE(p.SecurityClassification, 'Unknown')
                ORDER BY total DESC
                ", filterParams, cancellationToken);

            var gender = await QueryAsync(connection, @"
                SELECT COALESCE(Gender, 'Unknown') AS gender, COUNT(*) AS total
                FROM DimPrisoner
                GROUP BY COALESCE(Gender, 'Unknown')
                ORDER BY total DESC
                ", null, cancellationToken);

            var cellActivity = await QueryAsync(connection, $@"
                SELECT c.CellNumber AS cellNumber,
                       c.SecurityLevel AS securityLevel,
                       c.Capacity AS capacity,
                       COUNT(*) AS assignments,
                       COALESCE(SUM(f.ReleasedAt IS NULL), 0) AS active,
                       COALESCE(SUM(f.ReleasedAt IS NOT NULL), 0) AS released,
                       ROUND(AVG(f.DurationMinutes) / 1440, 1) AS avgDaysHeld
                FROM FactCellAssignment f
                JOIN DimCell c ON c.CellKey = f.CellKey
                WHERE {dateFilter}
                GROUP BY c.CellKey, c.CellNumber, c.SecurityLevel, c.Capacity
                ORDER BY assignments DESC, c.CellNumber
                LIMIT 20
                ", filterParams, cancellationToken);

            var etl = await GetEtlAsync(connection, cancellationToken);

            return Ok(new
            {
                source = connection.Database,
                generatedAtUtc = DateTime.UtcNow,
                filter = new { from = fromParam, to = to?.Date },
                kpis,
                monthly,
                classification,
                gender,
                cellActivity,
                etl
            });
        }
        catch (Exception ex) when (ex is MySqlException || ex is ArgumentException || ex is InvalidOperationException || ex is TimeoutException)
        {
            _logger.LogError(ex, "Warehouse query failed.");
            return StatusCode(503, new { message = DescribeFailure(ex) });
        }
    }

    // GET: api/warehouse/etl-status
    // Lightweight connectivity + freshness check for the System Monitoring page.
    [HttpGet("etl-status")]
    public async Task<IActionResult> GetEtlStatus(CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(_connectionString))
        {
            return Ok(new
            {
                connected = false,
                message = "The data warehouse connection (ConnectionStrings:WbcWarehouse) is not configured.",
                checkedAtUtc = DateTime.UtcNow,
                etl = Array.Empty<object>()
            });
        }

        try
        {
            await using var connection = new MySqlConnection(_connectionString);
            await connection.OpenAsync(cancellationToken);
            var etl = await GetEtlAsync(connection, cancellationToken);

            return Ok(new
            {
                connected = true,
                source = connection.Database,
                checkedAtUtc = DateTime.UtcNow,
                etl
            });
        }
        catch (Exception ex) when (ex is MySqlException || ex is ArgumentException || ex is InvalidOperationException || ex is TimeoutException)
        {
            _logger.LogError(ex, "Warehouse ETL status check failed.");
            return Ok(new
            {
                connected = false,
                message = DescribeFailure(ex),
                checkedAtUtc = DateTime.UtcNow,
                etl = Array.Empty<object>()
            });
        }
    }

    // Turns a connection/query failure into a message that tells the operator what to fix,
    // without echoing the server's raw error text (it can contain host/user details).
    private static string DescribeFailure(Exception ex) => ex switch
    {
        MySqlException { Number: 1045 } =>
            "The data warehouse rejected the BI account's username or password. Check ConnectionStrings:WbcWarehouse.",
        MySqlException { Number: 1044 or 1142 or 1143 } =>
            "The BI account is not allowed to read the data warehouse. Grant it SELECT on the warehouse database.",
        MySqlException { Number: 1049 } =>
            "The warehouse database named in ConnectionStrings:WbcWarehouse does not exist (expected wbc_warehouse_restored).",
        MySqlException { Number: 1146 } =>
            "A warehouse table is missing (DimPrisoner, DimCell, FactCellAssignment or ETLControl). Run the ETL or restore the warehouse database.",
        MySqlException =>
            "Could not reach the data warehouse server. Check that MariaDB is running and the host and port in ConnectionStrings:WbcWarehouse are correct.",
        ArgumentException =>
            "ConnectionStrings:WbcWarehouse is not a valid connection string.",
        _ =>
            "The data warehouse is unavailable."
    };

    private static Task<List<Dictionary<string, object?>>> GetEtlAsync(
        MySqlConnection connection, CancellationToken cancellationToken) =>
        QueryAsync(connection, @"
            SELECT SourceTable AS sourceTable, LastSuccessfulLoad AS lastSuccessfulLoad
            FROM ETLControl
            ORDER BY SourceTable
            ", null, cancellationToken);

    // Runs a fixed (non-user-supplied) query; user input only ever travels as bound parameters.
    // Returns each row as column -> value.
    private static async Task<List<Dictionary<string, object?>>> QueryAsync(
        MySqlConnection connection,
        string sql,
        IDictionary<string, object?>? parameters,
        CancellationToken cancellationToken)
    {
        await using var command = new MySqlCommand(sql, connection) { CommandTimeout = 30 };
        if (parameters != null)
        {
            foreach (var (name, value) in parameters)
            {
                command.Parameters.AddWithValue(name, value ?? DBNull.Value);
            }
        }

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