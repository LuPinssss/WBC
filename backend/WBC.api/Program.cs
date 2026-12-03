using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using System.Text;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;

using WBC.api.Data;
using WBC.api.Mapping;
using WBC.api.Models.Entities;
using WBC.api.Services;
using WBC.api.Services.AI;

var builder = WebApplication.CreateBuilder(args);

// Allow any origin/port/device during development
builder.Services.AddCors(options =>
{
    options.AddPolicy("DevCorsPolicy", policy =>
    {
        policy.AllowAnyOrigin()
              .AllowAnyHeader()
              .AllowAnyMethod()
              .WithExposedHeaders("X-Total-Count");
    });
});

// Register services
builder.Services.AddEndpointsApiExplorer();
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

// Audit logging
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<AuditLogService>();

// Encryption service
builder.Services.AddScoped<IEncryptionService, AesEncryptionService>();

// Password hashing
builder.Services.AddScoped<IPasswordHasher<user>, PasswordHasher<user>>();

// JWT configuration
var jwtKey = builder.Configuration["Jwt:Key"]
    ?? throw new InvalidOperationException("JWT Key is missing.");

var jwtIssuer = builder.Configuration["Jwt:Issuer"]
    ?? throw new InvalidOperationException("JWT Issuer is missing.");

var jwtAudience = builder.Configuration["Jwt:Audience"]
    ?? throw new InvalidOperationException("JWT Audience is missing.");

var signingKey = new SymmetricSecurityKey(
    Convert.FromBase64String(jwtKey)
);

builder.Services
    .AddAuthentication(options =>
    {
        options.DefaultAuthenticateScheme =
            JwtBearerDefaults.AuthenticationScheme;

        options.DefaultChallengeScheme =
            JwtBearerDefaults.AuthenticationScheme;
    })
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = signingKey,

            ValidateIssuer = true,
            ValidIssuer = jwtIssuer,

            ValidateAudience = true,
            ValidAudience = jwtAudience,

            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromMinutes(1)
        };

        // Centralized active-account validation
        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = async context =>
            {
                var userIDClaim = context.Principal?
                    .FindFirst(ClaimTypes.NameIdentifier)?.Value;

                if (!int.TryParse(userIDClaim, out var userID))
                {
                    context.Fail("Invalid user identity.");
                    return;
                }

                var db = context.HttpContext.RequestServices
                    .GetRequiredService<WbcDbContext>();

                var accountIsActive = await db.users
                    .AsNoTracking()
                    .AnyAsync(u =>
                        u.UserID == userID &&
                        u.IsActive == true,
                        context.HttpContext.RequestAborted);

                if (!accountIsActive)
                {
                    context.Fail(
                        "Your account is inactive or no longer exists."
                    );
                }
            }
        };
    });

// Authorization
builder.Services.AddAuthorization();

// Login rate limiting
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode =
        StatusCodes.Status429TooManyRequests;

    options.AddPolicy("LoginPolicy", context =>
    {
        var ipAddress = context.Connection.RemoteIpAddress?
            .ToString() ?? "unknown";

        return RateLimitPartition.GetFixedWindowLimiter(
            ipAddress,
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 5,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true
            }
        );
    });
});

// Swagger Bearer Authentication
builder.Services.AddSwaggerGen(options =>
{
    options.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.Http,
        Scheme = "Bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header,
        Description = "Enter your JWT token."
    });

    options.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference
                {
                    Type = ReferenceType.SecurityScheme,
                    Id = "Bearer"
                }
            },
            Array.Empty<string>()
        }
    });
});

builder.Services.AddScoped<CellEligibilityAndFallbackService>();
builder.Services.AddHttpClient<GeminiCellRankerService>();
builder.Services.AddSingleton<MongoAiRepository>();

// In-memory cache for password reset tokens
builder.Services.AddMemoryCache();

var app = builder.Build();

// The Warehouse BI / Analytics pages need their own read-only connection string.
if (string.IsNullOrWhiteSpace(
        app.Configuration.GetConnectionString("WbcWarehouse")))
{
    app.Logger.LogWarning(
        "ConnectionStrings:WbcWarehouse is not configured. " +
        "Warehouse BI, Analytics and ETL status will report the warehouse as unavailable. " +
        "See the 'Data Warehouse Connection' section of the backend README.");
}

// Configure HTTP request pipeline
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseRouting();
app.UseCors("DevCorsPolicy");
app.UseRateLimiter();

// Authentication must come before Authorization
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

// Database health-check endpoints
var checkDatabaseHealth = async (WbcDbContext db) =>
{
    var canConnect = await db.Database.CanConnectAsync();

    return canConnect
        ? Results.Ok(new
        {
            status = "Healthy",
            message = "Successfully connected to wbc_db!"
        })
        : Results.Problem(
            "Could not connect to the database.",
            statusCode: 503
        );
};

app.MapGet("/api/health/database", checkDatabaseHealth);
app.MapGet("/api/health", checkDatabaseHealth);
app.MapGet("/health", checkDatabaseHealth);

app.Run();