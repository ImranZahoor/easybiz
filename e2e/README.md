# easybiz E2E — HR module user-flow tests

End-to-end tests that drive the **real UI** (Playwright + TypeScript, headless Chromium) and make
raw-API assertions for data-scoping the UI can't show. Standalone project — its own `package.json`,
independent of `frontend/` and the Django backend.

## What it covers

| Spec | Flow |
|---|---|
| `tests/authorization.spec.ts` | Every role sees only their own data — API scoping (admin / manager / employee / no-HR) + UI nav gating |
| `tests/employee.spec.ts` | hr_admin creates an employee → onboarding checklist spawns (async) → terminates (typed-name confirm) |
| `tests/leave.spec.ts` | Request → approve / reject (Leave inbox UI) / cancel; + a KNOWN-BUG marker for the ESS gap |
| `tests/compliance.spec.ts` | Policy acknowledge (ESS), confidential-case note gating, probation list |
| `tests/seeding.spec.ts` | Enabling HR seeds 7 leave types, a default Mon–Fri calendar, onboarding + offboarding templates |
| `tests/lifecycle.spec.ts` | Disable keeps data + hides HR while the rest of the app works; remove (confirm-guarded) drops data |

## Prerequisites

1. **Backend** running on `:8000` (`scripts/run.sh`) and **frontend** Vite dev server on `:5173`.
2. `uv` (for the Python fixture seed) and `bun` (or `npm`) on PATH.
3. The fixture tenants are provisioned automatically by the seed step; they are **throwaway**
   (`e2eqa`, `e2elife`) and never touch `acme` / `winde`.

## Run

```bash
cd e2e
bun install
bunx playwright install chromium   # first time only
bun test                           # or: bunx playwright test
bun run report                     # open the HTML report
```

The `setup` project checks the servers are up and runs `fixtures/seed_e2e.py` (idempotent). Tests
run single-worker because they mutate shared HR data on the fixture tenant.

## How it works

- **Tenants from the host.** Vite proxies `/api` to Django preserving the `Host` header, so the
  tenant is the browser host (`e2eqa.localhost:5173`). Each fixture tenant has its own host.
- **Fresh login per context.** The app holds the access token in memory only and refreshes via a
  rotating cookie on every load, so a saved `storageState` is single-use. Each UI context logs in
  fresh (`uiRole` / `uiContext` in `fixtures/roles.ts`).
- **Fixtures** (`fixtures/seed_e2e.py`): provisions `e2eqa` (4 role users — hr_admin / hr_manager /
  hr_employee / no-HR — a manager→report chain, a position, and an annual-leave balance) and
  `e2elife` (owner only, sacrificial for the lifecycle spec). Resets leave each run so requests
  never overlap. Test credentials are the fixed local-only constants in `fixtures/roles.ts`.
- **Async effects.** Checklist runs are spawned from outbox events; `dispatchEvents()` flushes the
  outbox (`run_dispatcher --once`) before asserting them.

## Findings surfaced by these tests

1. **ESS "My leave" is unusable by a pure employee** (documented as a `test.fail()` marker in
   `leave.spec.ts`). The screen fetches `GET /hr/leave-types`, gated on `hr.employee.read`, which
   the `hr_employee` role (only `hr.leave.request`) lacks — so the whole screen shows
   "access denied". Self-service is supposed to be permission-light. The employee *can* still
   request/cancel leave via the API; only the ESS UI is blocked.
2. **HR admin screens need core permissions the HR roles don't grant.** The Employees screen 403s on
   `core.org.read` (org-unit column) and uses `core.user.read` (linked-user dropdown). The fixture
   grants admin/manager a helper role with these; a real HR admin needs them too.
3. **Leave approval requires a balance.** Approving a request with no accrued balance fails with
   "insufficient leave balance" (422). The fixture seeds a balance; worth confirming this is the
   intended gate (no auto-grant on hire).
