# W.B.C — Admin Frontend

React + Vite frontend for **White Blood Cell (W.B.C) Prison Cell Separation and Visitation Management System**.

## Quick start

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
npm.cmd run build
```

Run from the repository `frontend/` directory. Node.js is required. `npm.cmd` avoids PowerShell execution-policy errors on Windows.

## Design system

Poppins; primary navy `#1A237E`; deep navy `#0D1452`; action blue `#3949AB`; warning yellow `#F9A825`; lavender `#DDD9FF`; porcelain `#F4F6FF`; text `#2E2E2E`; muted text `#757575`. Warning yellow is reserved for caution/pending states, not primary actions.

## Important: integration status

**This is not yet a production-connected system.** The current screens use in-memory example data and client-side operations. Refreshing can reset changes. Some operations show explanatory notices instead of saving to a server. A successful Vite build confirms compilation only; it does not establish security, persistent records, or backend functionality. Do not use real prisoner, staff, or visitor information until authentication, authorization, persistence, and auditing are implemented and tested.

## Modules

Dashboard, Prisoners, Cells, Restrictions/Conflicts, Visit Requests, Transfers, Reports/Activity Logs, Users & Roles, Settings.

## For the next developer or AI assistant

Read [INTEGRATION_HANDOFF.md](INTEGRATION_HANDOFF.md) before editing. Implement real backend connections module by module; don't remove sample-data disclaimers until the corresponding API is operational and tested. Preserve the `feature/admin-frontend` branch; never push directly to `main`.
