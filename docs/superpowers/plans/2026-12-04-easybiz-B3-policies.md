# B3 — Tenant admin: Policies (ABAC) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Build the tenant-admin **Policies** screen (`Company / Policies`) — a policy list, a create/edit SidePanel with a **structured condition builder** (dropdowns that emit the backend's JSON op-tree), and a **decision tester** wired to the `evaluate` endpoint.

**Architecture:** Frontend + a one-line backend nav entry. The policy CRUD + `POST /policies/evaluate` endpoints and generated hooks already exist. The condition is a JSON op-tree (`{op, args}` / `{op, left, right}` with `{var}`/literal operands) — the UI builds it with dropdowns (owner decision: structured builder, NOT a text expression). Pure helpers format the tree to a readable string (list WHEN column) and validate it client-side; the recursive `ConditionBuilder` edits it. The decision tester calls `evaluate` with raw subject/resource/context dicts.

**Tech Stack:** Django (one-line menu change) · React 18 + TS strict + TanStack Query + orval + `@easybiz/ui` + `@easybiz/api-client`.

**Spec:** `docs/superpowers/specs/2026-11-30-easybiz-frontend-completion-design.md` (B3) + `frontend/design-notes/tenant-admin-and-account.md` §Policies. Owner decisions (2026-12-04): condition editor = **structured builder** (dropdowns, no text parser).

## Global Constraints
- **Backend facts (verified; NO new endpoint):**
  - `Policy` has NO `name` and NO `action` field. Fields: `id, permission (code or `module.*` pattern), effect, condition (JSON tree), priority (int), description (≤300), is_active`.
  - `effect` ∈ `"allow_if" | "deny_if"` (NOT allow/deny).
  - **Condition JSON grammar** (`easybiz/core/iam/policy.py`): bool node `{"op":"and"|"or","args":[node,…]}` (non-empty) or `{"op":"not","args":[node]}` (exactly one); leaf `{"op":<leaf-op>,"left":operand,"right":operand}`; operand `{"var":"<root>.<path>"}` or a literal JSON value. Leaf ops: `eq, ne, lt, lte, gt, gte, in`. Roots: `subject, resource, context`. Limits: depth ≤ 10, nodes ≤ 100. `in` right side must be a list/string/var. Real example: `{"op":"gt","left":{"var":"resource.hours"},"right":{"var":"subject.approval_limit"}}`.
  - Endpoints (all guard `core.policy.manage`): `GET/POST /policies`, `GET/PATCH/DELETE /policies/{id}`, `POST /policies/evaluate`.
  - `PolicyIn {permission, effect, condition: dict, priority=0, description="", is_active=true}` (note: create always active — `is_active` on create is ignored by the backend). `PolicyPatch` = all optional. `PolicyOut {id, permission, effect, condition, priority, description, is_active}`.
  - `EvaluateIn {permission, subject: dict={}, resource: dict={}, context: dict={}}` → `EvaluateOut {allowed: bool, decided_by: string|null, reason: string}`. **ABAC-only** (ignores the RBAC pre-check `authorize()` does in real requests) and `subject` is raw (not loaded from UserAttributes) — the tester UI must note this.
  - Hooks (present): `useEasybizCoreApiCoreRoutesListPolicies`, `…GetPolicy`, `…CreatePolicy`, `…UpdatePolicy`, `…DeletePolicy`, `…EvaluatePolicy`. Conditions are typed loosely (`{[k]: unknown}`) — build the tree by hand.
  - Nav gate: **`core.policy.manage`** (there is NO `core.policy.read`). The whole screen is manage-only; no read-only-viewer split.
- **Field/label mapping (design → backend):** list NAME = `description` (fallback to `permission` when empty); ACTION = `permission` (mono); EFFECT chip = `deny_if`→"Deny" (warn), `allow_if`→"Allow" (neutral); WHEN = `formatCondition(condition)`.
- House rules (MANDATORY): add/create/edit forms = **SidePanel**; list primary action ("New policy") in the grid toolbar `actions` slot (not PageHeader); destructive openers ("Delete…") = `variant="danger-link"`, the confirm = `variant="danger"`.
- House style: terse docstrings, imports at top, no `any`/`@ts-ignore`, TS strict; backend tests real Postgres. No co-author/emoji lines. `gh auth switch --user ImranZahoor`.
- **No separate security review:** no new backend authz (FE consumes existing `core.policy.manage`-guarded endpoints; the backend validates every condition tree → 422; the menu reuses the reviewed `CORE_MENU` pattern). Final whole-branch review confirms the UI never bypasses a server guard and that the client condition validator is only an inline convenience (server is authoritative).
- Gate: backend `uv run pytest`; frontend typecheck ×3 + tests + `bun run --filter @easybiz/shell build`.

## Review Focus
- **Condition builder emits a backend-valid tree** — every tree the builder can produce passes the backend validator (roots/ops/non-empty args/not-arity/limits); an incomplete row (missing path/value) is blocked from Save or produces a clear inline error, not a 422 surprise → Task 2/3 tests.
- **`in` operand** — the right side is a list (not a scalar); the builder renders a list input for `in`, and `formatCondition` shows `x in [..]` → Task 2/3 test.
- **Round-trip** — loading an existing policy's tree into the builder and saving it back without edits yields an equivalent tree (no lossy transform) → Task 3 test.
- **Decision tester reflects the backend contract** — it sends `{permission, subject, resource, context}` and shows `allowed`/`decided_by`/`reason`; a malformed subject/resource (non-object) is prevented client-side; the ABAC-only caveat is shown → Task 4 test.
- **Create ignores is_active; edit can toggle it** — creating a policy always yields active; `is_active` is editable via PATCH; the UI reflects that (don't show a create-time active toggle that silently does nothing, or note it) → Task 4 test.

---

### Task 1: Core menu — "Policies" entry
**Files:** `easybiz/core/iam/service.py` — append `{"label":"Policies","route":"/policies","permission":"core.policy.manage"}` to `CORE_MENU`. Test in the menu/me module (mirror the Roles-entry test).
- [ ] Failing test: a user with `core.policy.manage` gets `{module:"core",label:"Policies",route:"/policies"}` from `/api/auth/me`; without it, not; Users/Roles/module entries unaffected; update any exact-content `menu_for` assertion.
- [ ] FAIL → implement → PASS (full suite). Commit "Core menu: add Policies entry (core.policy.manage)".

---

### Task 2: Condition model + pure helpers
**Files:**
- Create: `frontend/apps/shell/src/routes/policies/condition.ts` — TS types for the tree (`BoolNode`/`LeafNode`/`Operand`/`ConditionNode`); `LEAF_OPS`/`BOOL_OPS`/`ROOTS` constants + `OP_LABELS` (`eq`→"=", `ne`→"≠", `lt`→"<", `lte`→"≤", `gt`→">", `gte`→"≥", `in`→"in"); `formatCondition(node): string` (leaf → `left op right`; and/or → `(a) and (b)`; not → `not (a)`; operand var → dotted path, literal → JSON); `validateCondition(node): string | undefined` (client mirror of the backend: roots in ROOTS, ops in the sets, and/or args non-empty, not exactly one arg, depth ≤ 10 / nodes ≤ 100, `in` right is a list/string/var — returns an error message or undefined); `emptyLeaf()`/`emptyGroup(op)` factories.
- Test: `condition.test.ts`.
- [ ] Failing tests: `formatCondition` for leaf/and/or/not/in; `validateCondition` passes the real example tree + rejects a bad root, a bad op, an empty-args and-group, a not with 2 args, and an over-deep tree; factories produce valid-shaped nodes.
- [ ] FAIL → implement → PASS. Commit "Policies: condition tree model, format + validate helpers".

---

### Task 3: `ConditionBuilder` component
**Files:**
- Create: `frontend/apps/shell/src/routes/policies/ConditionBuilder.tsx` — a recursive editor for a `ConditionNode`, `value` + `onChange(node)`:
  - A node renders as either a **group** (`and`→"All of" / `or`→"Any of" — a `Select` to switch; a list of child rows; "+ condition" and "+ group" buttons; remove-child) or a **leaf** (`[left operand] [operator Select] [right operand]`), with a **Not** toggle wrapping any node (`{op:"not",args:[inner]}`).
  - Operand editor: a root `Select` (subject/resource/context) + a path `Input` for a `{var}`; a toggle to switch an operand between **variable** and **literal** (literal = a text/number input; for the `in` operator the right operand is a **list** input — comma-separated or repeated inputs → a JSON array).
  - Keep it usable: it's fine to cap the UI at a sensible nesting depth (the backend caps 10) and to default a new policy to a single leaf. Validation errors (from `validateCondition`) surface near the builder.
- Test: `ConditionBuilder.test.tsx` (RTL): building a leaf (pick left root+path, op, right literal) emits the expected tree; switching to a group adds a child; the `in` op switches the right input to a list and emits an array; a Not wraps; editing an existing tree preserves unrelated parts.
- [ ] Failing tests (above). FAIL → implement → PASS. Commit "Policies: recursive ConditionBuilder (dropdowns → JSON op-tree)".

---

### Task 4: Policies screen + decision tester
**Files:**
- Create: `frontend/apps/shell/src/routes/policies/policyAdmin.ts` — hooks (`usePolicies`, `usePolicy(id)`, `useCreatePolicy`, `useUpdatePolicy`, `useDeletePolicy`, `useEvaluatePolicy`, invalidation) + `effectLabel`/`effectTone`, `policyName(p)` (description || permission).
- Create: `frontend/apps/shell/src/routes/policies/Policies.tsx` — a `DataGrid`: NAME (`policyName`), EFFECT (chip: deny=warn / allow=neutral), ACTION (`permission`, mono), WHEN (`formatCondition`), plus an inactive indicator for `!is_active`. Toolbar **New policy** (grid `actions` slot) → a create **SidePanel**; row click → edit SidePanel. The SidePanel form: `permission` Input, `effect` Select (Allow/Deny), `priority` number, `description` Input, the **ConditionBuilder**, and (edit only) an `is_active` toggle; Save → Create/Update (Create ignores is_active — note it in the create form or omit the toggle on create); **Delete…** (danger-link → confirm → DeletePolicy). A **Decision tester** panel (a SidePanel or a section): a `permission` Input + three small key/value (or JSON) editors for `subject`/`resource`/`context` → `EvaluatePolicy` → render `allowed` (chip) + `decided_by` + `reason`, with a muted note "Tests policy rules (ABAC) only — the real check also requires the base permission (RBAC), and reads the user's stored attributes."
- Modify: `frontend/apps/shell/src/app/routes.tsx` — `/policies` → `<Policies/>`.
- Test: `Policies.test.tsx` + `policyAdmin.test.ts`.
- [ ] Failing tests: lists policies (name/effect chip/action/when); New policy opens the SidePanel; Save creates with the built condition tree (assert the POST body's `condition` equals the built tree + `effect`/`permission`); edit loads + round-trips + PATCHes only changed fields; Delete… → DeletePolicy; the decision tester posts `{permission, subject, resource, context}` and renders `allowed`/`decided_by`/`reason`; a validation error on the condition blocks Save with an inline message.
- [ ] FAIL → implement → PASS (full frontend suite). Commit "Add tenant Policies screen (list, condition builder, decision tester)".

---

## Notes for the executor
- One PR (`b3-policies`): BE menu line (Task 1) first, then helpers (Task 2), builder (Task 3), screen (Task 4).
- The `ConditionBuilder` lives in the shell (policy-specific), NOT `@easybiz/ui`.
- Build the condition tree by hand (client types are loose). Keep `validateCondition` a faithful mirror of `policy.py` so inline errors match the server; the server 422 is the backstop.
- EFFECT values are `allow_if`/`deny_if`; map to Allow/Deny for display, and send the raw values.
- The decision tester is ABAC-only + raw subject — show the caveat so operators don't misread a dry-run "allowed".
- Watch the case-insensitive-FS filename rule (`policyAdmin.ts` + `Policies.tsx`, like `roleAdmin.ts`/`Roles.tsx`).
