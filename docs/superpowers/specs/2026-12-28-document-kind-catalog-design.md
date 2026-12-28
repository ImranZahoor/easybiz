# Document-kind catalog — design

## Intent & why
`Document.kind` is a free-text string; the form currently offers a **static** list (Permit/Licence/…). Admins want to manage their own document categories (like Leave types / Grades / Cadres), so this makes **document kinds a tenant-managed catalog**.

## Approach (chosen)
A standard HR **config collection**, mirroring Cadre — simplest form (name only):
- **Model** `DocumentKind` (`id`, `name` unique, `is_active`, `created_at`). No `code`: the stored value on `Document.kind` **is** the name string, so the catalog is a managed list of names. Loose coupling — `Document.kind` stays a `CharField(60)`, no Document migration/FK (same philosophy as Cadre).
- **Migration** creates the model and seeds the current defaults (idempotent: only when the table is empty) so existing tenants (already-enabled HR) get them at `migrate_schemas` time.
- **Seed** `_seed_document_kinds()` added to `seed_defaults()` for the module-enable path, sharing one `DEFAULT_DOCUMENT_KINDS` constant with the migration (single source of truth).
- **API** `GET /document-kinds` (`hr.config.read`), `POST`/`PATCH /document-kinds/{id}` (`hr.settings.manage`) — same auth as grades/cadres.
- **FE** a **Document kinds** screen under HR Settings (DataGrid + SidePanel, name + active — mirrors Cadres). Menu entry + route. The employee **document form's Kind** Select now reads the **active** catalog via `useDocumentKinds()` (replacing the static `DOCUMENT_KINDS`), keeping any legacy/stored value selectable via `withCurrent`.

`DEFAULT_DOCUMENT_KINDS = [Permit, Licence, Identity, Insurance, Certificate, Contract]`.

## Non-goals
- No change to how Compliance groups documents (still by the `kind` string).
- No FK from `Document` to `DocumentKind`; renaming a catalog entry does not rewrite existing documents (their stored string stands; it remains selectable via `withCurrent`). Accepted — matches the loose-coupling convention.
- `name` is editable; uniqueness enforced (409 on dupe).

## Review focus
1. Migration seeds the 6 defaults once; a re-run / re-enable adds nothing; existing documents' kinds still display and remain selectable even if not in the catalog.
2. Duplicate name → 409 on create and on rename.
3. The document form Kind Select shows active catalog kinds; an inactive kind isn't offered for new docs but a document already using it still renders (withCurrent).
4. `hr.config.read` lists; `hr.settings.manage` required to create/edit (403 otherwise).

## Tasks
1. **Backend model + migration + seed** — `DocumentKind`, migration (create + seed defaults), `DEFAULT_DOCUMENT_KINDS` + `_seed_document_kinds()` in seed.py; queries `list_document_kinds`/`get_document_kind`/`document_kind_name_exists`; commands `create_document_kind`/`update_document_kind`. Tests: create + unique(409), update rename + dupe(409), seed idempotent.
2. **API** — `DocumentKindIn/Patch/Out`; GET/POST/PATCH routes; manifest menu entry. Tests: CRUD + perms (config.read/settings.manage) + 409.
3. **FE catalog screen** — `documentKindAdmin.ts`, `DocumentKinds.tsx` (mirror Cadres), route + menuToNav + regen client. Tests: list + New + manage-gating.
4. **Wire the document form** — Kind Select reads `useDocumentKinds()` (active) + `withCurrent`; drop the static `DOCUMENT_KINDS` usage there (keep the constant only if still referenced; otherwise remove). Tests: form offers catalog kinds.
