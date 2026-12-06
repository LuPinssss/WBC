# WBC - Prisoner Cell Separation and Visitation Management System

**White Blood Cell (W.B.C)** is a web system for a detention facility. It assigns prisoners to cells
while enforcing separation and gender rules, manages visitor sign-ups and visit appointments, and gives
administrators reports, a data warehouse for analytics, and AI-assisted cell recommendations.

## Features

- **Prisoner and cell management**: prisoner records, sentences, cells, capacity and security levels.
- **Cell assignment with safety rules**: separation restrictions between prisoners, one active cell per
  prisoner, and a database trigger that stops male and female prisoners sharing a cell.
- **AI cell recommendations**: Gemini ranks eligible cells, with a rule-based fallback when AI is off.
  Results and caches are stored in MongoDB. Available to Personnel (New Assignment) and to the Super Admin
  (**D. Cell Management > AI Cell Recommendations**, with engine status and recommendation history).
- **Visitation**: visitors sign up, a Super Admin or Administrator verifies them, and visitors book visit
  slots that personnel approve, check in and check out.
- **Reports and BI**: occupancy and activity reports, and warehouse analytics loaded by a Python ETL.
- **Security**: JWT login, role-based access, login rate limiting and lockout, hashed passwords,
  emailed one-time password reset codes (stored hashed, 15-minute expiry), configurable CORS,
  AES-256-GCM encryption of visitor ID numbers, and audit logs.

## Roles

| Role | Portal | What they do |
|---|---|---|
| Super Admin | `#/superadmin` | Manages accounts, verifies visitors, system settings, AI cell recommendations |
| Administrator | `#/admin` | Facility operations: prisoners, cells, assignments, reports |
| Personnel | `/employee/*` | Daily operations: visit check-in and check-out, assignments |
| Visitor | `/` | Signs up and books visits |

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite 8, React Router 7 |
| Backend | ASP.NET Core 8 Web API, C#, Entity Framework Core 8 (Pomelo MySQL), AutoMapper, Swagger |
| Main database | MariaDB 10.4 (XAMPP): `wbc_db` |
| Data warehouse | MariaDB: `db_warehouse` (star schema) |
| NoSQL | MongoDB 7: `wbc_ai_db` |
| AI | Google Gemini API |
| ETL / BI | Python 3, SQLAlchemy, pandas |

## Repository structure

```text
WBC/
├── frontend/                       React + Vite website
│   └── src/
│       ├── App.jsx                 Picks the portal by role
│       ├── visitor/                Visitor portal
│       ├── employee/               Personnel portal
│       ├── pages/superadmin/       Super Admin pages
│       ├── AdminApp.jsx            Administrator portal
│       ├── api/, services/         API clients
│       └── components/, layouts/, hooks/, utils/, styles/
├── backend/
│   └── WBC.api/                    ASP.NET Core 8 Web API
│       ├── Controllers/            Auth, Prisoners, Cells, CellAssignments, Visitors,
│       │                           VisitAppointments, Reports, Warehouse, Users, Roles, AuditLogs ...
│       ├── Data/                   WbcDbContext, setup_wbc_ai_db.js (MongoDB setup)
│       ├── Models/                 Entities and DTOs
│       ├── Mapping/                AutoMapper profiles
│       ├── Services/               Encryption, audit logging, AI (Gemini, MongoDB, fallback)
│       └── Program.cs
├── bi-dashboard/                   Python ETL into the data warehouse
│   ├── etl.py, etl_database.py     ETL run and its connection
│   ├── reconciliation.py           Checks source vs warehouse after a run
│   ├── generate_synthetic_data.py  Synthetic test data
│   ├── separate_by_gender.py       One-time fix for mixed-gender cells
│   └── requirements.txt
├── gender_cell_constraint.sql      Gender rule triggers for wbc_db
├── wbc_db.sql                      Full dump of wbc_db (not in Git, see below)
├── db_warehouse.sql                Full dump of the warehouse (not in Git, see below)
└── database/migrations/            Schema changes to run once on wbc_db, in date order
```

> **Database dumps are not committed.** `.gitignore` excludes `wbc_db*.sql`, `db_warehouse*.sql` and `*restored*.sql`
> because they hold prisoner and visitor data. Get them from the group's shared Drive
> (`03_Database`) and put them in the repository root.

## Prerequisites

- .NET 8 SDK
- Node.js 22 LTS (includes npm)
- XAMPP with MariaDB/MySQL
- Optional: MongoDB 7 and mongosh (AI logs and cache)
- Optional: a Gemini API key (AI cell recommendations)
- Optional: Python 3.11+ (ETL)

## Getting started

### 1. Database

Start **MySQL** in the XAMPP Control Panel, then from the repository root:

```powershell
$mysql = "C:\xampp\mysql\bin\mysql.exe"
& $mysql -u root -e "CREATE DATABASE wbc_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; CREATE DATABASE db_warehouse CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
cmd /c "C:\xampp\mysql\bin\mysql.exe -u root wbc_db < wbc_db.sql"
cmd /c "C:\xampp\mysql\bin\mysql.exe -u root db_warehouse < db_warehouse.sql"
cmd /c "C:\xampp\mysql\bin\mysql.exe -u root wbc_db < gender_cell_constraint.sql"
cmd /c "C:\xampp\mysql\bin\mysql.exe -u root wbc_db < database\migrations\2026-12-06_v2_security_and_profile_requests.sql"
```

The last line adds the `passwordresettokens` and `visitorprofileupdaterequests` tables. **Existing
databases need it too**: run it once on your current `wbc_db` (back it up first). It is safe to run twice.

If your warehouse is still called `wbc_warehouse_restored`, either rename it (create `db_warehouse`,
import a dump of the old one into it) or point `ConnectionStrings:WbcWarehouse` and
`WAREHOUSE_DB_NAME` (ETL) at the old name.

You can also use phpMyAdmin: create both databases, then import each file into its database.
For `gender_cell_constraint.sql`, set the Delimiter box to `$$` and remove the `DELIMITER` lines.

### 2. Backend configuration

The API reads its settings from .NET User Secrets (or an uncommitted `appsettings.Development.json`).
In `backend/WBC.api`:

```powershell
dotnet user-secrets set "ConnectionStrings:WbcDatabase"  "Server=127.0.0.1;Port=3306;Database=wbc_db;User=root;Password=;"
dotnet user-secrets set "ConnectionStrings:WbcWarehouse" "Server=127.0.0.1;Port=3306;Database=db_warehouse;User=root;Password=;"
dotnet user-secrets set "Jwt:Key"        "<Base64 of 64 random bytes>"
dotnet user-secrets set "Jwt:Issuer"     "WBC.api"
dotnet user-secrets set "Jwt:Audience"   "WBC.frontend"
dotnet user-secrets set "Encryption:Key" "<the team's Base64 AES key, 32 bytes>"
# Optional
dotnet user-secrets set "MongoDb:ConnectionString" "mongodb://localhost:27017"
dotnet user-secrets set "MongoDb:DatabaseName"     "wbc_ai_db"
dotnet user-secrets set "Gemini:ApiKey"            "<your Gemini key>"
# Password reset emails (without these, Development prints the code in the API console)
dotnet user-secrets set "Email:Smtp:Host"     "smtp.gmail.com"
dotnet user-secrets set "Email:Smtp:Port"     "587"
dotnet user-secrets set "Email:Smtp:Username" "<mailbox>"
dotnet user-secrets set "Email:Smtp:Password" "<app password>"
dotnet user-secrets set "Email:From"          "<mailbox>"
# Production: the website address(es) allowed to call the API
dotnet user-secrets set "Cors:AllowedOrigins:0" "https://wbc.example.gov"
```

To make a random key in PowerShell:

```powershell
$b = New-Object byte[] 64; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
```

| Setting | Required | Notes |
|---|---|---|
| `ConnectionStrings:WbcDatabase` | Yes | Main database |
| `ConnectionStrings:WbcWarehouse` | For BI | Without it the Warehouse and Analytics pages report the warehouse as unavailable |
| `Jwt:Key`, `Jwt:Issuer`, `Jwt:Audience` | Yes | Key is Base64 |
| `Encryption:Key` | Yes | Base64, exactly 32 bytes. Use the team's key, or visitor ID numbers already in the database cannot be decrypted |
| `MongoDb:*` | No | AI logs and cache. The API keeps working without MongoDB |
| `Gemini:ApiKey`, `Gemini:Model` | No | Without a key, cell recommendations use the rule-based fallback |
| `Email:Smtp:*`, `Email:From` | For password reset | Sends the reset code. Without it, Development writes the code to the API console and other environments send nothing |
| `Cors:AllowedOrigins` | In production | Websites allowed to call the API. Empty in Development = any origin. Empty elsewhere = same-origin only |

Never commit keys, passwords or `appsettings.Development.json`.

### 3. Run the API

```powershell
cd backend/WBC.api
dotnet restore
dotnet run --launch-profile http
```

- API: http://localhost:5214
- Swagger: http://localhost:5214/swagger
- Health check: http://localhost:5214/health

### 4. Run the website

In a second terminal:

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Open http://localhost:5173. The website calls `/api` on its own address and Vite forwards it to
`http://localhost:5214`, so keep the API running. To host the website somewhere else, build it with
`VITE_API_URL=https://your-api-address` and add the website's address to `Cors:AllowedOrigins`.

### 5. Optional: MongoDB for AI

```powershell
mongosh "mongodb://localhost:27017" backend/WBC.api/Data/setup_wbc_ai_db.js
```

This creates `wbc_ai_db` with the collections `ai_cell_recommendations`, `ai_cache` (auto-expiring),
`ai_bi_insights` and `ai_audit_logs`.

### 6. Optional: ETL and data warehouse

```powershell
cd bi-dashboard
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
```

Create `bi-dashboard/.env`:

```text
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=db_warehouse
SOURCE_DB_NAME=wbc_db
WAREHOUSE_DB_NAME=db_warehouse
DB_USER=root
DB_PASSWORD=
ETL_DB_USER=<a MySQL user with a password>
ETL_DB_PASSWORD=<its password>
```

Then run `python etl.py` to load the warehouse and `python reconciliation.py` to check it.
All scripts take the database names from `SOURCE_DB_NAME` and `WAREHOUSE_DB_NAME` (see `db_names.py`).
`generate_synthetic_data.py` writes into `wbc_db` unless `SYNTHETIC_TARGET_DB` names a copy; use a copy.

The BI charts are on the Super Admin **Warehouse BI** page (served by the API). There is no Streamlit
dashboard, so Streamlit and Plotly are no longer in `requirements.txt`.

## Logging in

Use your team's existing accounts. New visitors can sign up on the website. A Super Admin or
Administrator must verify them before they can sign in.

## Useful commands

| Task | Command |
|---|---|
| Build the API | `dotnet build` in `backend/WBC.api` |
| Production build of the website | `npm.cmd run build` in `frontend` |
| Lint the website | `npm.cmd run lint` in `frontend` |
| API unit tests | `dotnet test backend/WBC.api.Tests` |
| Website unit tests | `npm.cmd test` in `frontend` |

## Troubleshooting

- **"WbcDatabase connection string not found" or "JWT Key is missing"**: the user secrets are not set.
  Run the commands in step 2 inside `backend/WBC.api`.
- **"Encryption key must be valid Base64"**: `Encryption:Key` must be Base64 that decodes to 32 bytes.
- **Health check fails**: MySQL is not running in XAMPP, or the connection string is wrong.
- **Warehouse pages say a table is missing**: import the warehouse dump into `db_warehouse` and set
  `ConnectionStrings:WbcWarehouse`. On Linux, MariaDB also needs `lower_case_table_names=1`.
- **Port 5214 or 5173 in use**: close the other copy of the API or Vite.
- **"Table 'wbc_db.passwordresettokens' doesn't exist"**: run `database/migrations/2026-12-06_v2_security_and_profile_requests.sql` on `wbc_db`.
- **Forgot password sends no email**: set `Email:Smtp:*`. In Development the code is printed in the API console.
- **Browser says CORS blocked**: add the website address to `Cors:AllowedOrigins`, or serve the website from the same address as the API.

## Contributing

- Work on a feature branch and open a pull request. Do not push directly to `main`.
- Keep the CRLF line endings used in the source files.
- Run `dotnet build` and `npm.cmd run build` before pushing.
- Coordinate database schema changes with the team.
