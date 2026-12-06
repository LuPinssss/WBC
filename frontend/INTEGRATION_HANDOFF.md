# W.B.C Frontend Integration Handoff

Last updated: 2026-12-06. This replaces the earlier handoff, which described a SQL Server backend and
hard-coded data. None of that applies any more: every page now talks to the ASP.NET Core API, which
stores everything in MariaDB.

## How the pieces fit

| Part | Where | Notes |
|---|---|---|
| Website | `frontend/` (React 19 + Vite) | One app, four portals chosen by role in `src/App.jsx` |
| API | `backend/WBC.api` (ASP.NET Core 8) | JWT auth, role checks on every controller |
| Main database | MariaDB `wbc_db` | Entity Framework Core (Pomelo) |
| Data warehouse | MariaDB `db_warehouse` | Read-only from the API (`ConnectionStrings:WbcWarehouse`), loaded by `bi-dashboard/etl.py` |
| AI store | MongoDB `wbc_ai_db` | Recommendation logs, 3-minute cache, BI insights. Optional |
| AI model | Google Gemini | Optional. Without a key the rule-based ranking is used |

## Portals

| Role | Address | Entry file | API client it uses |
|---|---|---|---|
| Visitor | `/` | `src/visitor/VisitorApp.jsx` | `src/api/client.js` |
| Personnel | `/employee/*` | `src/employee/EmployeeApp.jsx` | `src/employee/data/apiClient.js` |
| Administrator | `/#/admin` | `src/AdminApp.jsx` | `src/services/adminApi.js` (on top of `api/client.js`) |
| Super Admin | `/#/superadmin` | `src/SuperAdminApp.jsx` | `src/services/wbcApi.js` |

## One HTTP layer

All four clients now call `src/api/http.js`, which owns:

- the API address: `VITE_API_URL` (or `VITE_API_BASE_URL`) if set, otherwise the website's own origin.
  Vite (`npm run dev` / `npm run preview`) and the Docker nginx forward `/api` and `/health` to the API,
  so no CORS setup is needed for those;
- adding `Authorization: Bearer <token>`;
- turning error answers into an `ApiError` with the API's `message` (or flattened validation errors);
- reading `X-Total-Count` for paged lists;
- firing the `wbc:unauthorized` browser event on a 401.

The older files keep their function names (`apiRequest`, `wbcApi.*`, `adminApi.*`) so pages did not change.
New code should use `wbcApi`/`adminApi`, or `httpRequest` directly.

Sessions: the main login stores `{ token, role, ... }` in `localStorage["wbc_auth"]`. The Super Admin
console's own sign-in stores `wbc_jwt_token` (session or local storage). A new main sign-in clears the
console token.

## Paged endpoints

`GET /api/CellAssignments` and `GET /api/SeparationRestrictions` return 50 rows unless you pass
`page` and `pageSize` (max 200). The total is in the `X-Total-Count` header. `wbcApi.*.getAll()` and
`adminApi` fetch every page for you; pass `{ active: true }` when only current rows are needed.

## Endpoints (what exists today)

Roles: SA = Super Admin, AD = Administrator, PE = Personnel, VI = Visitor. "Any" = any signed-in user.

| Area | Method and route | Roles |
|---|---|---|
| Auth | `POST /api/Auth/register`, `/login`, `/forgot-password`, `/reset-password` | Anonymous (rate limited) |
| Auth | `GET/PUT /api/Auth/me`, `POST /api/Auth/change-password` | Any |
| Users | `GET/POST /api/Users`, `GET/PUT/DELETE /api/Users/{id}`, `PATCH /api/Users/{id}/activate`, `/deactivate`, `GET /api/Users/assignable-roles` | SA, AD (AD only for Personnel and Visitor accounts) |
| Users | `POST /api/Users/{id}/reset-password` | SA |
| Roles, Audit logs | `GET /api/Roles`, `GET /api/AuditLogs?page&pageSize&sort` | SA |
| Prisoners | `GET/POST /api/Prisoners`, `GET/PUT/DELETE /api/Prisoners/{id}` (DELETE = mark Inactive) | SA, AD, PE |
| Prisoners | `POST /api/Prisoners/verify` (name + inmate number or birth date) | VI and staff (20 per minute) |
| Sentences | `GET/POST /api/PrisonerSentences`, `GET/PUT /api/PrisonerSentences/{id}`, `GET /api/PrisonerSentences/prisoner/{prisonerId}` | SA, AD, PE |
| Cells | `GET/POST /api/Cells`, `GET/PUT/DELETE /api/Cells/{id}` (DELETE = mark Inactive) | SA, AD, PE |
| Assignments | `GET/POST /api/CellAssignments`, `POST /api/CellAssignments/transfer`, `GET/PUT /api/CellAssignments/{id}`, `DELETE /api/CellAssignments/{id}?reason=` (release) | SA, AD, PE |
| AI | `GET /api/CellAssignments/recommendations?prisonerId=`, `POST /api/CellAssignments/recommendations/outcome` | SA, AD, PE |
| AI | `GET /api/CellAssignments/recommendations/status`, `GET /api/CellAssignments/recommendations/history?limit=` | SA, AD |
| Restrictions | `GET/POST /api/SeparationRestrictions` (POST on an inactive pair reactivates it), `GET/PUT /api/SeparationRestrictions/{id}`, `DELETE /api/SeparationRestrictions/{id}?reason=` (deactivate) | SA, AD, PE |
| Visitors | `GET /api/Visitors`, `GET /api/Visitors/{id}/verification-id` (logged) | SA, AD, PE |
| Visitors | `PUT /api/Visitors/{id}/verification`, `DELETE /api/Visitors/{id}` | SA, AD |
| Visitors | `GET /api/Visitors/me`, `POST /api/Visitors/me/profile-update-request`, `GET /api/Visitors/me/profile-update-status` | VI |
| Visitors | `GET /api/Visitors/profile-update-requests?status=`, `PUT /api/Visitors/profile-update-requests/{id}/decision?approve=` | SA, AD, PE (requests that change the ID need SA or AD) |
| Visits | `GET /api/VisitAppointments`, `PUT .../{id}/decision?approve=`, `.../{id}/check-in`, `.../{id}/check-out` | SA, AD, PE |
| Visits | `GET /api/VisitAppointments/my`, `POST /api/VisitAppointments` | VI |
| Visits | `GET /api/VisitAppointments/availability?date=` or `?month=`, `GET/PUT/DELETE /api/VisitAppointments/{id}` | Any (owner checks inside) |
| Reports | `GET /api/reports/*`, `POST /api/reports/ai-summary`, `/ai-prisoner-report` | SA, AD, PE |
| Warehouse | `GET /api/warehouse/analytics?from&to`, `GET /api/warehouse/etl-status` | SA |
| Health | `GET /health`, `/api/health`, `/api/health/database` | Anonymous |

Swagger at `http://localhost:5214/swagger` (Development) shows request and response shapes.

## Rules the API enforces (do not rely on the UI alone)

- Cell assignment: prisoner active, one active cell per prisoner, cell not Inactive/Maintenance, capacity,
  security level match, gender (also a database trigger), separation restrictions. Gemini only ranks cells
  that already pass these checks.
- Visits: only verified, active visitors book; times must sit inside one visiting window
  (08:00-09:30, 09:45-11:15, 13:00-14:30, 15:00-16:30, 17:00-18:30) with per-window capacity, also when
  rescheduling; approval refuses past visits and visitors or prisoners that are no longer eligible;
  check-in only on the day of the visit (UTC+8).
- Passwords: 8-128 characters with upper case, lower case, digit and symbol, everywhere a password is set.
- Password reset: the code is emailed (SMTP settings `Email:*`), stored only as a SHA-256 hash in
  `passwordresettokens`, valid 15 minutes, one use, 5 wrong tries.
- Visitor profile changes after verification go through `visitorprofileupdaterequests`; staff approve or reject.
- CORS: `Cors:AllowedOrigins`. Development with nothing set allows any origin.

## Tests

- API: `dotnet test backend/WBC.api.Tests` (password rules, reset codes, CORS parsing, housing rules).
- Website: `npm test` in `frontend` (HTTP layer, password rule).

## Known gaps

- JWTs stay valid for up to 60 minutes after a password change (deactivated accounts are blocked at once).
- No end-to-end browser tests yet.
- Email delivery needs an SMTP account; there is no SMS option.
