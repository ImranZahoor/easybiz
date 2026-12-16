# F10 — Files (pluggable storage) Design

**Status:** proposed (2026-12-16) · **Core service:** `easybiz.core.files` (tenant app) · **Spec:** ERP-CORE-SPEC.md §F10
**Origin:** unblocks HR document upload + employee/user profile pictures (today `file_ref`/`photo_ref` are placeholder CharFields); every module will use it.

## Intent

A platform file service where the **storage backend is a configuration choice, not code** — local dev, S3/MinIO, Azure, GCS — built on **Django's `STORAGES` + `Storage` API** so swapping backends is a settings change plus installing that backend package. Files transfer **through the app** (streamed, so large files never buffer in memory), and modules use the service without the core ever knowing module internals.

## Decisions (owner)

- **Django `Storage` API**, config-switchable backends. **Local dev = MinIO** (S3-compatible, via `django-storages` + `boto3`), for prod parity; prod = S3/Azure/GCS by config.
- **Through-the-app, streamed** transfer (not pre-signed URLs) — backend-agnostic + central permission enforcement. Chunked upload + `StreamingHttpResponse` download keep memory flat for large files. (Pre-signed URLs are a future S3-only fast path.)
- **Module isolation preserved:** `core.files` is module-agnostic (files tagged by `owner_module`/`owner_type`/`owner_id` strings); modules depend on it (module → core, never the reverse); disabling a module never breaks Files.

## Design

### Storage
- `settings.STORAGES` defines a named **`files`** store. Dev: `storages.backends.s3.S3Storage` pointed at MinIO (endpoint/bucket/keys from env). Prod: same backend class with real creds, or Azure/GCS backend — **by env only**. A `FileSystemStorage` option remains for zero-dependency setups.
- Deps: `django-storages[s3]`, `boto3`. A `minio` service in `docker-compose.yml` for local object storage (console + API ports, a default bucket).
- Keys: `tenants/<schema_name>/<yyyy>/<uuid>` — one bucket serves every tenant; isolation by key prefix computed from the current schema at store time.
- **One shared backend now, per-tenant-ready:** all byte access goes through a single choke point `_storage_for_current_tenant()` that returns the global `files` store today. Per-tenant backends (data residency / BYO-storage) later become a change to *only that function* (read the tenant's config, construct the backend) with no caller changes. `files_file` is a **tenant-schema table** — metadata is never shared across tenants.

### Model — `files_file` (tenant schema)
`id` uuid, `storage_key`, `name`, `size` int, `mime`, `sha256`, `owner_module`, `owner_type`, `owner_id` uuid|null, `status` (`available`|`deleted`), `created_by` uuid, `created_at`. (v1 drops the spec's `pending`/`quarantined` states — no virus scan yet.)

### Service (Python API — what modules call)
`easybiz.core.files.service`:
- `store(stream, *, name, mime, owner_module, owner_type, owner_id, created_by) -> File` — streams the upload to the `files` store in chunks, computes `sha256`+`size` while streaming, writes the metadata row. Enforces the MIME allow-list and max size (settings) — raises a `FileError(message, status)`.
- `open(file_id) -> (File, iterator)` — returns the metadata and a chunk iterator for streaming back.
- `soft_delete(file_id, actor_id)` — marks `deleted` (bytes purged by a later retention job; out of scope).
- `get(file_id) -> File | None`.

### HTTP surface — owned by the consuming module (keeps access control with the owner)
No generic public download endpoint. The **owning module** exposes upload/download through its own permission-gated routes and calls the service. This is the isolation the owner asked for: HR's `hr.document.read/manage` govern HR files; another module governs its own.

## Slices

**Slice 1 — `core.files` platform service + storage**
- The app, model + migration, `service.py`, `STORAGES` config, MinIO in compose, deps, MIME/size settings. Tests: store→open round-trip against the configured backend; tenant key-prefixing; MIME + size rejection; soft-delete; sha256/size computed by streaming (no full-buffer).

**Slice 2 — HR wiring + frontend**
- HR document upload/download: `POST /api/hr/employees/{id}/documents` accepts a file (multipart), stores via `files.service` with `owner_module="hr"`, sets `Document.file_ref` = file id; `GET …/documents/{doc}/download` streams it (gated on `hr.document.read/manage`). Employee/user **profile picture**: upload endpoint sets `photo_ref`; the avatar renders it.
- Frontend: a reusable upload control on the Documents tab + an avatar upload on the profile; wire to the new endpoints; orval regen.
- Tests: upload persists + round-trips; permission gating; avatar shows the image.

## Slice 2 security contracts (from the Slice 1 review — must hold)

- **Download responses must force `Content-Disposition: attachment` + `X-Content-Type-Options: nosniff`.** The service stores the caller-supplied `mime` unsniffed, so serving a file inline with its stored type would be stored-XSS (e.g. HTML uploaded as `image/png`). The uploading endpoint should also validate/sniff rather than fully trust the client.
- **Never hand `files.service.open()` a raw client-supplied file id.** The service does no authorization (returns any available file in the tenant by id). A module must resolve the id from its own owned record (e.g. `Document.file_ref`) and permission-check that record first — otherwise it's an IDOR within the tenant.

## Non-goals (v1)

Pre-signed URLs; virus scan / quarantine; per-plan quotas; retention-purge job; image resizing/thumbnails. All noted as follow-ups.

## What's left to the builder

- Exact MinIO compose config + the dev bucket bootstrap (create-bucket on first run).
- The multipart handling in django-ninja (`UploadedFile`) and the streaming-download response shape.
- Whether avatars reuse the generic `files_file` or a dedicated small path — builder's call, kept behind the service either way.
