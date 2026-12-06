# WBC Backend API

## Overview

The WBC Prisoner Separation and Visitation Management System backend is a RESTful Web API developed using ASP.NET Core 8. It handles application logic, database operations, authentication, authorization, prisoner and cell management, visitation management, reporting, and audit logging.

## Technology Stack

| Component | Technology |
|---|---|
| Backend Framework | ASP.NET Core Web API (.NET 8) |
| Programming Language | C# |
| Database | MariaDB 10.4 |
| ORM | Entity Framework Core 8 |
| Database Provider | Pomelo.EntityFrameworkCore.MySql |
| Authentication | JSON Web Tokens (JWT) |
| Password Security | ASP.NET Core PasswordHasher |
| Sensitive Data Encryption | AES-256-GCM |
| API Documentation | Swagger / OpenAPI |
| Object Mapping | AutoMapper |

## Prerequisites

Install the following before running the backend:

- .NET 8 SDK
- XAMPP with MariaDB
- Visual Studio 2022 or a compatible IDE
- Git

## Project Structure

```text
WBC.api/
├── Controllers/
├── Data/
├── Mapping/
├── Models/
│   ├── DTOs/
│   └── Entities/
├── Properties/
├── Services/
├── Program.cs
├── WBC.api.csproj
├── appsettings.json
└── README.md
```

### Main Components

- **Controllers:** Handle HTTP requests and API endpoints.
- **Data:** Contains the Entity Framework database context.
- **Mapping:** Contains AutoMapper profiles.
- **Models/DTOs:** Define request and response objects.
- **Models/Entities:** Represent database entities.
- **Services:** Contain reusable application services, including encryption and audit logging.

## Database Setup

1. Start Apache and MySQL from XAMPP.
2. Open phpMyAdmin.
3. Create a database named `wbc_db` and import `wbc_db.sql`.
4. Create a database named `db_warehouse` and import `db_warehouse.sql` (the reporting warehouse).
5. Run `database/migrations/2026-12-06_v2_security_and_profile_requests.sql` against `wbc_db`. It adds the `passwordresettokens` and `visitorprofileupdaterequests` tables and moves any old profile-change requests out of the audit log. It is safe to run more than once.
6. Confirm that the tables and relationships exist.

The backend uses MariaDB through the Pomelo Entity Framework Core provider.

## Configuration and User Secrets

Sensitive configuration must not be stored in committed configuration files.

The project uses .NET User Secrets for local development configuration.

Open a terminal inside the `WBC.api` directory.

Initialize User Secrets if they have not already been initialized:

```powershell
dotnet user-secrets init
```

Configure the database connection string using the configuration key expected by `Program.cs`:

```powershell
dotnet user-secrets set "ConnectionStrings:WbcDatabase" "Server=127.0.0.1;Port=3306;Database=wbc_db;User=root;Password=;"
```

Configure the warehouse connection string (used by the BI and warehouse endpoints):

```powershell
dotnet user-secrets set "ConnectionStrings:WbcWarehouse" "Server=127.0.0.1;Port=3306;Database=db_warehouse;User=root;Password=;"
```

Configure the JWT signing key:

```powershell
dotnet user-secrets set "Jwt:Key" "YOUR_BASE64_ENCODED_JWT_KEY"
```

Configure the AES encryption key:

```powershell
dotnet user-secrets set "Encryption:Key" "YOUR_BASE64_ENCODED_AES_KEY"
```

Optional settings:

```powershell
# Browser origins allowed to call the API (CORS). Required outside Development.
dotnet user-secrets set "Cors:AllowedOrigins:0" "http://localhost:5173"

# SMTP for password-reset codes. Without a host, Development logs the code to the console instead.
dotnet user-secrets set "Email:From" "no-reply@your-domain"
dotnet user-secrets set "Email:Smtp:Host" "smtp.your-provider.com"
dotnet user-secrets set "Email:Smtp:Port" "587"
dotnet user-secrets set "Email:Smtp:Username" "SMTP_USER"
dotnet user-secrets set "Email:Smtp:Password" "SMTP_PASSWORD"

# Gemini for AI cell recommendations. Without it the rule-based ranking is used.
dotnet user-secrets set "Gemini:ApiKey" "YOUR_GEMINI_KEY"
```

**Important:**

- Generate independent, cryptographically random keys for JWT signing and AES encryption.
- The AES encryption key must decode to exactly 32 bytes.
- Do not reuse the same key for JWT signing and AES encryption.
- Never commit actual credentials or encryption keys to Git.
- Never share production secrets through source code, screenshots, or public repositories.
- The connection string key must match the one configured in `Program.cs`.

## Restore Dependencies

Run:

```powershell
dotnet restore
```

## Build the Project

Run:

```powershell
dotnet build
```

## Run the API

Run:

```powershell
dotnet run
```

The application uses the launch profiles defined in `Properties/launchSettings.json` during local development.

## Run the Tests

From the `backend` folder:

```powershell
dotnet test WBC.api.Tests
```

The tests cover the password policy, reset-code hashing, CORS origin parsing and the cell rules. They need no database.

## Swagger Documentation

When running in the Development environment, Swagger is available at:

```text
https://localhost:7080/swagger
```

Alternatively, use the HTTP development address:

```text
http://localhost:5214/swagger
```

## Authentication and Authorization

The API uses JWT Bearer authentication.

Users must authenticate to obtain a JWT access token. Protected endpoints require a valid token and, where applicable, the appropriate user role.

Supported roles:

- Super Admin
- Administrator
- Personnel
- Visitor

The API also checks whether the associated user account is active during JWT validation.

## Security Features

The backend implements several security controls:

- JWT-based authentication.
- Role-based authorization.
- Active-account validation.
- Login, password-reset and prisoner-lookup rate limiting.
- Password-reset codes sent by email, stored only as SHA-256 hashes, single use, 15-minute expiry, 5 tries.
- CORS limited to the origins in `Cors:AllowedOrigins`.
- Failed-login account lockout.
- Password hashing.
- AES-256-GCM encryption for visitor identification numbers.
- Audit logging for sensitive operations.
- Input validation and duplicate-record handling.
- Transaction-based database operations.
- Separation restriction conflict checks.

See the project's separate Backend Security Documentation for implementation details and security limitations.

## Development Notes

- Do not commit `appsettings.Development.json`.
- Do not commit local secrets or environment-specific credentials.
- Keep database backups in a secure location.
- Use meaningful Git commit messages.
- Run `dotnet build` after making backend changes.
- Coordinate database schema changes with the rest of the development team.