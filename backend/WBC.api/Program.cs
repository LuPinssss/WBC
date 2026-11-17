using WBC.api.Mapping;
using Microsoft.EntityFrameworkCore;
using WBC.api.Data;
using WBC.api.Services;

var builder = WebApplication.CreateBuilder(args);

// Register services
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddControllers();

builder.Services.AddAutoMapper(
    cfg => { },
    typeof(PrisonerMappingProfile)
);

// Database connection
var connectionString = builder.Configuration
    .GetConnectionString("WbcDatabase")
    ?? throw new InvalidOperationException(
        "WbcDatabase connection string not found."
    );

builder.Services.AddDbContext<WbcDbContext>(options =>
    options.UseMySql(
        connectionString,
        new MariaDbServerVersion(new Version(10, 4, 32))
    )
);

builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<AuditLogService>();
var app = builder.Build();

// Configure HTTP request pipeline
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseHttpsRedirection();

app.MapControllers();
app.MapGet("/api/health/database", async (WbcDbContext db) =>
{
    var canConnect = await db.Database.CanConnectAsync();

    return canConnect
        ? Results.Ok(new { message = "Successfully connected to wbc_db!" })
        : Results.Problem("Could not connect to the database.");
});

app.Run();
