# A3 — Platform Create-tenant wizard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Build the platform **Create-tenant wizard** at `/tenants/new` — a 4-step Stepper (Details → Domain → Modules → Review) that collects a `TenantCreateIn` and calls `POST /tenants` (synchronous), then navigates to the new tenant.

**Architecture:** A `CreateTenant` screen under the platform shell using the `@easybiz/ui` `Stepper` + local form state across steps; the module-pick step reads `GET /modules` (the catalog). Submit on Review → `CreateTenant` → on 201 navigate to `/tenants/{slug}`; 422/409 (e.g. slug taken) surface inline. Creation is SYNCHRONOUS server-side (all-or-nothing), so the design's animated "provisioning" Stepper (Done/Running/Waiting per step) is **design-only sample** — we show the created tenant immediately (optionally a brief success state), not a fake async animation.

**Tech Stack:** React 18 + TS strict + React Router v7 + TanStack Query + @easybiz/ui (`Stepper`, Field, Input, Button, Alert, Checkbox) + the generated platform client.

**Spec:** `docs/superpowers/specs/2026-11-30-easybiz-frontend-completion-design.md` (backlog A3) + `frontend/design-notes/platform-admin.md` screen 3 (create wizard).

## Global Constraints
- Platform screens under `apps/shell/src/platform/`. Reuse `tenants.ts` (add `useCreateTenant` + `useModuleCatalog`).
- `TenantCreateIn = { name, slug, domain, owner_email, owner_password?, modules?: string[] }`. `POST /tenants` → 201 `TenantOut`; invalid → 422; conflict (slug/domain taken) → 409.
- **Slug rule (client-validate to match the server):** `^[a-z][a-z0-9-]{1,30}$` — lowercase, starts with a letter, 2–31 chars, letters/digits/dashes. Reserved slugs 409/422 from the server. The design shows a `.easybiz.com` suffix + a taken-slug error with a suggestion ("globex is taken. Try globex-trading").
- **No slug-availability endpoint** — a taken slug is only known on submit (409). So: validate the FORMAT client-side (inline), and surface the server 409 (with the detail) on submit; a "try X-trading"-style suggestion is a nice-to-have derived from the slug, not a server call.
- `GET /modules` → `ModuleCatalogOut[] { id, name, requires[], state, ... }` for the module-pick step. (Owner email required; owner_password optional — leave to the backend/invite flow; a password field is optional per design "First user, gets the owner role".)
- Mutations invalidate the tenants list + overview on success.
- House style: no module docstrings, terse docstrings, imports at top, no `any`/`@ts-ignore`, TS strict.
- Gate per task: `bun run --filter '*' typecheck` + `bun run --filter '*' test` + `bun run --filter @easybiz/shell build`. No co-author/emoji lines.

## Review Focus
- **Slug format validation** — an invalid slug (uppercase, starts with digit, too short/long, spaces) is blocked client-side with the rule message before submit → Task 1 test.
- **Taken slug (409 on submit)** — a 409 surfaces the server detail inline on the slug/relevant step (not a crash), and the wizard stays open on the data so the operator can fix it → Task 3 test.
- **Can't advance with an incomplete step** — Next is disabled / blocks until the current step's required fields are valid (Details: name+slug+owner_email; Domain: domain) → Task 1/2 test.
- **Review reflects the collected data** — step 4 shows exactly what will be submitted; Back preserves prior steps' values → Task 2 test.
- **Success → navigate to the new tenant** — 201 → `/tenants/{slug}` (the detail screen), list invalidated → Task 3 test.

---

### Task 1: Wizard shell + Step 1 (Details) + Step 2 (Domain)

**Files:**
- Create: `apps/shell/src/platform/CreateTenant.tsx`
- Modify: `apps/shell/src/platform/routes.tsx` — `/tenants/new` → `CreateTenant` (replace the ComingSoon).
- Modify: `apps/shell/src/platform/tenants.ts` — `useCreateTenant()` + `useModuleCatalog()` wrappers + a `slugError(slug): string | undefined` helper (format validation against `^[a-z][a-z0-9-]{1,30}$`).
- Test: `CreateTenant.test.tsx`, `tenants.test.ts` (slugError).

**Interfaces:**
- Produces: `CreateTenant` screen; `useCreateTenant`, `useModuleCatalog`, `slugError`.
- Consumes: `@easybiz/ui` `Stepper` (steps `details|domain|modules|review`, `activeKey`), Field/Input/Button/Alert; `useNavigate`.

- [ ] **Step 1: Write failing tests** — `slugError`: accepts 'globex'/'globex-trading'; rejects 'Globex' (uppercase), '1globex' (leading digit), 'g' (too short), a 32+ char slug, 'glo bex' (space) with the rule message. `CreateTenant`: renders the Stepper on step **Details** (Company name, Slug with a `.easybiz.com` suffix + inline format error, Owner email) — **Next** is disabled until name+valid-slug+owner_email are present; Next → step **Domain** (a domain input, prefilled from the slug e.g. `{slug}.easybiz.com`); Next → step Modules. Cancel → `/tenants`.
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** the wizard shell (Stepper + a current-step state + collected `TenantCreateIn` form state), Step 1 Details (with `slugError` inline + Next-gating), Step 2 Domain. Wire the route.
- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** "Add Create-tenant wizard shell + Details/Domain steps".

---

### Task 2: Step 3 (Modules) + Step 4 (Review)

**Files:**
- Modify: `apps/shell/src/platform/CreateTenant.tsx`
- Test: `CreateTenant.test.tsx`

- [ ] **Step 1: Write failing tests** — Step **Modules**: lists `useModuleCatalog()` modules (name) with a checkbox each; selecting toggles them into the `modules` array; Next → Review. Step **Review**: shows the collected name, slug (`{slug}.easybiz.com`), owner email, domain, and the selected modules; **Back** returns to Modules with selections intact (and further Back preserves Details/Domain). The primary action on Review is **Create tenant** (wired in Task 3).
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** the Modules step (catalog checkboxes → `modules`) + the Review step (summary of the collected data); Back/Next preserve state across all steps.
- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** "Create-tenant wizard: Modules + Review steps".

---

### Task 3: Submit — create + errors + navigate

**Files:**
- Modify: `apps/shell/src/platform/CreateTenant.tsx`
- Test: `CreateTenant.test.tsx`

- [ ] **Step 1: Write failing tests** — Create tenant on Review → `CreateTenant({ data: {name, slug, domain, owner_email, modules} })`; on **201** → `navigate('/tenants/{slug}')` + the tenants list/overview invalidated; a **409** (slug/domain taken) surfaces the server `detail` inline (near the slug, on the Review or back on Details) and keeps the wizard open with the entered data; a **422** surfaces the field/detail; a **401** → `/login`. The Create button shows a loading state while pending.
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** the submit: build `TenantCreateIn` from the collected state, call `useCreateTenant`, handle 201 (navigate + invalidate) / 409 / 422 / 401 via an error handler mirroring TenantDetail's `handleMutationError` but surfacing slug conflicts inline. (The design's post-submit provisioning Stepper animation is design-only — the backend is synchronous; on success just go to the tenant.)
- [ ] **Step 4: Run → PASS.**
- [ ] **Step 5: Commit** "Create-tenant wizard: submit, error handling, navigate".

---

## Notes for the executor
- Creation is SYNCHRONOUS (201 returns the TenantOut). Do NOT build the animated Done/Running/Waiting provisioning Stepper — it's design-only sample; navigate to the new tenant on success.
- No slug-availability endpoint: format-validate client-side, surface the 409 on submit. A "try {slug}-trading" suggestion can be derived locally (nice-to-have), not a server call.
- `owner_password` is optional in `TenantCreateIn` — omit the field (backend handles owner setup) unless the design clearly wants it; keep the wizard to name/slug/domain/owner_email/modules.
- Reuse `Stepper` + the platform screen conventions; the typed error handling mirrors A2's `handleMutationError`.
