# IntentOS Database Schema (`intentos.sqlite`)

**Engine:** Built-in `node:sqlite` (`DatabaseSync`) with `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, and `PRAGMA busy_timeout = 5000`.  
**Migration Strategy:** Versioned migrations tracked in `schema_migrations` (current version: `1`, `initial_cortex_schema`). Legacy `intentos.json` is automatically backed up to `intentos.json.bak.<timestamp>` before transactional migration; a rollback-safe `intentos.json` mirror is maintained (`INTENTOS_STORAGE_MODE=json`).

## Tables

| Table | Primary Key | Key Constraints & Indexes | Purpose |
| --- | --- | --- | --- |
| `schema_migrations` | `version` | `INTEGER PRIMARY KEY` | Applied schema versions |
| `website_profiles` | `id` | `idx_profiles_origin(origin)` | Permissioned origins, paths, limits, external flag |
| `recordings` | `id` | `idx_recordings_created(created_at DESC)` | Chrome MV3 extension captures |
| `workflows` | `id` | FK `recording_id`, `profile_id`; `idx_workflows_portal` | Current active workflow definitions |
| `workflow_versions` | `id` | FK `workflow_id` CASCADE; `UNIQUE(workflow_id, revision)` | Immutable revision snapshots for diff & restore |
| `datasets` | `id` | `idx_datasets_created(created_at DESC)` | Validated CSV / XLSX / JSON datasets & selected sheet |
| `column_mappings` | `id` | `UNIQUE(portal, header_signature)` | Approved field-mapping memory |
| `execution_jobs` | `id` | `idx_jobs_created`, `idx_jobs_status` | Durable job state, progress, logs, recoveries, interventions |
| `execution_steps` | `id` | FK `job_id` CASCADE; `idx_steps_job` | Per-row/step execution trace |
| `recovery_decisions` | `id` | `idx_recovery_lookup(portal, original_id, field_key, validated)` | Validated replacement IDs, fingerprints, reuse count |
| `approval_decisions` | `id` | `idx_approvals_job(job_id)` | Operator batch, resume, and cancel approvals |
| `verification_receipts` | `id` | `UNIQUE(portal, identity_key)`, `idx_receipts_portal` | Atomic duplicate-proof submission receipts |
| `audit_events` | `id` | `idx_audit_created(created_at DESC)` | Persistent SSE & system audit log |
| `schedules` | `id` | `idx_schedules_status(status, next_run_at)` | One-time and recurring job schedules |
| `portal_variants` | `portal` | `TEXT PRIMARY KEY` | Active layout variant (`original` / `changed`) per portal |
