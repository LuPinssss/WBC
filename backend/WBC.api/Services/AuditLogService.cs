using Microsoft.AspNetCore.Http;
using WBC.api.Data;
using WBC.api.Models.Entities;

namespace WBC.api.Services;

public class AuditLogService
{
    private readonly WbcDbContext _context;
    private readonly IHttpContextAccessor _httpContextAccessor;

    public AuditLogService(
        WbcDbContext context,
        IHttpContextAccessor httpContextAccessor)
    {
        _context = context;
        _httpContextAccessor = httpContextAccessor;
    }

    public async Task LogAsync(
        int? userID,
        string action,
        string entityName,
        int? entityID = null,
        string? description = null)
    {
        var ipAddress = _httpContextAccessor
            .HttpContext?
            .Connection
            .RemoteIpAddress?
            .ToString();

        var auditLog = new auditlog
        {
            UserID = userID,
            Action = action,
            EntityName = entityName,
            EntityID = entityID,
            Description = description,
            IPAddress = ipAddress,
            CreatedAt = DateTime.UtcNow
        };

        _context.auditlogs.Add(auditLog);

        await _context.SaveChangesAsync();
    }
}
