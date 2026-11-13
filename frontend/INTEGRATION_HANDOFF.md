# W.B.C — Engineering and AI Handoff

## Goal and boundaries

Turn the current React/Vite administrative interface into a **working, backend-connected** prison cell separation and visitation management system. Current source is primarily `src/App.jsx`, `src/App.css`, `src/Icons.jsx`. The backend is expected to be **ASP.NET Core Web API + SQL Server**; existing backend code and route names must be inspected before wiring any endpoints. **Do not assume the endpoints below already exist.**

## Current reality (do not misrepresent)

- UI includes Dashboard, Prisoners, Cells, Restrictions, Visit Requests, Transfers, Reports, Users & Roles, Settings.
- Lists and mutations currently use hardcoded arrays and React `useState`. Refresh may lose changes.
- Authentication and permissions are not enforced by the server. Audit logs are client-side and not tamper-resistant. CSV exports are based on local data.
- Some actions display placeholders instead of calling APIs. The facility data and staff account are illustrative.
- **No real operational deployment** until all security and data requirements are met.

## Implementation order

1. Inspect the actual ASP.NET Core controllers, DTOs, database schema and authorization configuration; document supported routes. Do not invent production routes.
2. Create `src/api/` for a single configurable HTTP client (`VITE_API_BASE_URL`), typed request/response contracts or runtime validation, consistent error handling, and authenticated requests. Never put secrets in Vite env variables.
3. Add secure sign-in/session management and backend-enforced RBAC: Admin, Supervisor/Approver, Guard/Staff, Visitor (separate public portal). Follow least privilege.
4. Connect prisoner and cell lists and create/update operations; validate capacity, maintenance, and prisoner status on the server.
5. Connect separation restrictions and conflict detection. Validate pairs server-side and recalculate on assignment/restriction changes.
6. Implement transfer workflow: request -> supervisor review -> atomic reassignment, with server-side conflict/capacity checks, optimistic concurrency or locking, and audit entries.
7. Implement visitor accounts, prisoner search with privacy controls, visit requests, staff approvals/rejections, visiting hours/capacity limits and notifications. Visitors may submit requests but must not edit/manage them after submission.
8. Implement server-generated reports, protected CSV export, immutable/auditable event records and facility settings persistence.
9. Add unit, API integration, permission, conflict/concurrency and end-to-end tests. Verify error/loading/empty states and accessibility.

## Suggested API contract to negotiate with backend team (not confirmed routes)

| Domain | Example operations to design together |
| --- | --- |
| Authentication | login, logout, current user, role/permissions |
| Prisoners | list, detail, create/update, status, assigned cell |
| Cells | list, occupancy, capacity, maintenance, assignment availability |
| Restrictions | list, create, deactivate, current conflicts |
| Transfers | create request, available cells, approve/reject, execute reassignment |
| Visits | submit request, list pending, approve/reject, schedule |
| Staff | accounts, roles, status, access policies |
| Reports | audit events, filtered exports, dashboards |
| Settings | facility info, visiting windows, policies |

## Safety-critical acceptance criteria

- Server denies unauthorized actions regardless of what the UI displays.
- Every cell assignment enforces capacity, maintenance, and separation constraints in a transaction.
- No visitor can enumerate private prisoner information or access another visitor's requests.
- Every sensitive change records authenticated actor, timestamp, before/after or structured event details, and decision reason.
- Approvals cannot be performed by an unauthorized user or bypassed by direct API calls.
- Data persists across browser refresh and different staff sessions.
- No seeded fictional records are presented as real operational data.

## Design tokens

Poppins; `#1A237E` primary, `#0D1452` sidebar/deep navy, `#3949AB` interactive blue, `#F9A825` warning/pending, `#DDD9FF` soft highlight, `#F4F6FF` background, `#2E2E2E` text, `#757575` secondary text. Keep the interface simple for guards.

## Collaboration / GitHub

Repository: `LuPinssss/WBC-Prisoner-Cell-Separation-and-Visitation-Management-System`. Work on `feature/admin-frontend` (or a new feature branch created from it), **not `main`**. Do not merge without team review. Commit source code, README and lockfile; exclude `node_modules/`, `dist/`, `.vs/`. Before pushing run `npm.cmd run build`, `git branch --show-current`, and `git diff --cached --stat`.

## Instructions for another AI assistant

Inspect source and backend first. Identify the real routes and DTOs. Propose the smallest testable integration increment. Implement actual persistence and server authorization; don't just rename “demo” labels. Preserve existing design and working pages. Explain any unavailable backend prerequisites rather than claiming completion.
