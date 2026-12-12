# IntentOS — Project Chronos Implementation & Verification Report

**Branch:** `nexus-infinity` · **PR:** `https://github.com/Sriragadvaith/intentos/pull/2` · **Dashboard Route:** `/automations`

## 1. Architecture Summary

Project Chronos upgrades the `nexus-infinity` branch into a persistent, reusable, autonomous automation engine while preserving all existing IntentOS workflows, 7 industry portals, Nebius integration (`reflection/beam`), Project Omega 3D UI, Nexus website onboarding, and loopback security boundaries.

### Implemented Modules & Responsibilities

- **SQLite Schema Migration v3 ([`src/lib/db.ts`](src/lib/db.ts)):**
  - `automations`: stores reusable workflow ID, revision, portal, profile, execution mode, status (`active | paused | completed | cancelled | expired`), timezone (default `Asia/Kolkata`), schedule parameters, `watch_folder`, `trigger_workflow_id`, `dataset_id`, `dataset_mode` (`append | replace`), `operation_policy` (`create_only | create_and_update`), `approved_scope_json`, cumulative counters, and failure state.
  - `automation_watched_files`: records SHA-256 content hashes per automation (`UNIQUE(automation_id, file_hash)`) to prevent reprocessing identical files and log quarantined datasets.
  - `automation_reports`: stores persisted per-job summaries (`total_records`, `verified_count`, `failed_count`, `skipped_duplicates`, `updated_count`, `unconfirmed_count`, `recovery_attempts`, `duration_ms`, `next_run_at`).
  - `automation_notifications`: stores `in_app` and local `email_queued` notifications.
- **Persistent Chronos Engine ([`src/lib/chronos.ts`](src/lib/chronos.ts)):**
  - Supports 5 core modes (`manual`, `once`, `daily | weekly | monthly | interval`, `dataset_watch`, `workflow_chain`) with timezone validation (`Intl.DateTimeFormat`) including `Asia/Kolkata`.
  - Runs the autonomous lifecycle **Observe → Detect → Validate → Plan → Execute → Verify → Recover → Remember → Repeat** via `tickChronos()` and `executeAutomation()`.
  - Prevents overlapping executions with an in-flight concurrency mutex (`inFlight`) and `tickLock`.
  - Tracks terminal run states cleanly via `registerRunTerminalListener()` ([`src/lib/runs.ts`](src/lib/runs.ts)); queued or running jobs are never counted as completed prematurely.
  - Automatically pauses and blocks execution on approval expiration, revocation, workflow signature drift (`computeWorkflowSignature`), exceeding `maxRecordsPerRun` / `maxFrequencyPerDay`, unauthorized website profile changes, invalid watch datasets, or uncertain browser recovery (`HumanIntervention`).
  - Background folder scans and scheduled ticks make **zero unnecessary Nebius API calls**, invoking Nebius only during generation, explicit `auto-map` fallback, NL planning, or Stage 5 recovery.
- **Authorized Folder Watcher & Quarantine ([`src/lib/folder-watcher.ts`](src/lib/folder-watcher.ts)):**
  - Strictly confines watch folders under `INTENTOS_DATA_DIR/watch/<folderName>`, blocking path traversal (`..`), slashes, dotfiles, and host system files.
  - Waits for write stability (`waitUntilFileStable`), deduplicates via SHA-256, parses `.csv`/`.xlsx`/`.json` via `parseDataset()`, validates rows cleanly against the workflow via `validateRows()`, and quarantines invalid/malformed/formula-tainted files into `quarantine/`.
- **Incremental Execution & Receipt Updates ([`src/lib/receipts.ts`](src/lib/receipts.ts), [`src/lib/approval.ts`](src/lib/approval.ts), [`src/lib/engine.ts`](src/lib/engine.ts), [`src/lib/store.ts`](src/lib/store.ts)):**
  - Preserves strict conflict rejection under `create_only`.
  - Under explicitly approved `create_and_update`, `previewIncrementalDiff()` classifies incoming rows (`new`, `unchanged`, `updated`), short-lived `authorizeSubmission(..., allowUpdate)` permits authorize portal updates, `saveReceipt(..., true)` updates persisted SQLite `verification_receipts`, and `metrics_json` preserves `updated`, `automationId`, `sourceDataset`, and `operationPolicy` across reloads and restarts.
- **Automated Background Boot & Scheduler Upgrade ([`src/instrumentation.ts`](src/instrumentation.ts), [`src/lib/scheduler.ts`](src/lib/scheduler.ts)):**
  - `src/instrumentation.ts` starts `ensureSchedulerLoop()` (`4,000 ms` tick) and executes a bounded missed-run catch-up on server startup without requiring a browser tab to open Command Center first.
- **Automated Reports ([`src/lib/reports.ts`](src/lib/reports.ts), [`src/app/api/intentos/reports/route.ts`](src/app/api/intentos/reports/route.ts)):**
  - Zero-dependency exporters generate formula-safe `.csv`, OpenXML `.xlsx`, and `%PDF-1.4` `.pdf` execution reports.
- **UI & Navigation ([`src/components/chronos/automations-view.tsx`](src/components/chronos/automations-view.tsx), [`src/app/dashboard.tsx`](src/app/dashboard.tsx), [`src/app/nav.tsx`](src/app/nav.tsx), [`src/app/[section]/page.tsx`](src/app/[section]/page.tsx)):**
  - Adds **`Enable Future Automation`** after completed workflows/runs on Command Center and adds **`Automations`** (`/automations`) to main navigation with full filter tabs, real metrics, controls (`Enable`, `Disable`, `Run now`, `Pause`, `Resume`, `Edit`, `Cancel`, `View results`), authorized folder drop/scan UI, notifications, and report downloads.

## 2. How to Enable and Use Future Automation

1. Open `/dashboard` (**Command Center**) and run any approved workflow cleanly to completion (e.g., load **Pharmacy** demo or record via the Chrome extension, upload `public/samples/pharmacy.xlsx`, map columns, approve, and verify receipts).
2. Click **`Enable Future Automation`** under **Workflows** or next to the completed run in **Execution History**.
3. Configure the reuse settings (reuses the saved workflow, website profile, field mappings, recovery memory, and existing receipts):
   - **Name**: operator label (e.g., `Pharmacy Persistent Stock Sync`).
   - **Mode**: `Manual trigger`, `Scheduled date & time`, `Daily`, `Weekly`, `Monthly`, `Interval` (`>= 1` min in production), `New dataset detected in folder`, or `Workflow completion`.
   - **Timezone**: default `Asia/Kolkata` (or any valid IANA timezone).
   - **Watch folder** (for folder monitoring): simple alphanumeric name under `INTENTOS_DATA_DIR/watch/<folderName>`.
   - **Operation policy**: `Create only (skip duplicates)` or `Create & update changed`.
4. Check the bounded approval box and confirm. Open **`/automations`** in the top navigation bar to monitor active, scheduled, completed, and paused automations, drop or scan folder files, inspect quarantined datasets, trigger `Run now`, `Pause`/`Resume`/`Edit`/`Cancel`, and export `.csv`, `.xlsx`, or `.pdf` reports.

## 3. Verified Release Results

| Gate | Outcome | Measured Details |
| --- | --- | --- |
| TypeScript (`npm.cmd run typecheck`) | **Passed** | `0` errors |
| Unit tests (`npm.cmd test`) | **36 passed, 0 failed** | `6,833 ms` (includes all 5 Chronos suites & directory-bypass guard verification) |
| Production build (`npm.cmd run build`) | **Passed** | Next.js 16.5.1 Turbopack, `22` static/SSG + `5` dynamic API/portal routes, `0` warnings |
| Integration suite (`npm.cmd run test:integration`) | **23 passed, 0 failed** | `7.1 m` (`chronos.spec.ts` full Pharmacy lifecycle + true 2-process server restart recovery, `engine`, `portals`, `recorder`, `ui`, `z-cortex`, `omega3`, `nexus`, `infinity`) |
| Nebius checks (`check:nebius` & `check:models`) | **Passed** | `reflection/beam` catalog `7,644 ms`, JSON schema `1,278 ms`, Zod JSON `2,612 ms` |
| Seven-industry live suite (`npm.cmd run test:universal`) | **7 passed, 0 failed** | `6.3 m` (`.test-data/chronos-univ-ev-eb21a162`): **140 verified receipts**, **41 repaired controls**, **70 duplicate skips** |

### Chronos E2E Verification Highlights (`tests/integration/chronos.spec.ts`)

- Recorded real Pharmacy submission via Chrome MV3 extension, executed 10-row `pharmacy.xlsx`, verified 10 receipts.
- Enabled `dataset_watch` automation (`Asia/Kolkata`, `create_and_update`, folder `pharmacy-auto`).
- Dropped valid CSV (`pharmacy-delta.csv`) and unsafe malformed CSV (`poison-formula.csv`): background loop automatically quarantined `poison-formula.csv` (`quarantine/` + in-app notification) and executed `pharmacy-delta.csv` (`verified: 4` = 3 new + 1 quantity update on `LOT-303` `500 -> 625`, `skipped: 2` exact duplicates) without manual Run or Tick.
- Switched Pharmacy portal layout to `changed`, dropped `pharmacy-changed.csv`, verified self-healing (`>= 6` repaired controls) and `1` duplicate skip.
- Tested two-process real OS restart (`PORT 3193` Server #1 stopped -> Server #2 booted on same SQLite directory): Server #2 automatically recovered active automation via `src/instrumentation.ts`, completed scheduled execution across restarts, skipped duplicate records, blocked expired approval windows (`409`), and blocked post-cancellation `run-now` execution.
- Validated `.csv`, `.xlsx` (`PK` OpenXML), and `.pdf` (`%PDF-1.4`) downloadable report endpoints + `390px` mobile zero horizontal overflow on `/automations`.

### Production Safeguards & Acceleration Isolation

- Accelerated sub-minute intervals (`< 1` min) and ultra-short approval windows (`< 0.25` hr) are gated strictly behind server-side `NODE_ENV === "test" || process.env.INTENTOS_TEST_ACCELERATE === "1"` and cannot be triggered via HTTP inputs or `INTENTOS_DATA_DIR` directory names (verified directly by unit tests). Neither `INTENTOS_TEST_ACCELERATE` nor test flags appear in `.env.example`, `next.config.ts`, `package.json`, or client components.

## 4. Known Limitations

- Persistent local automation requires the local Next.js / Node server process to remain running.
- Cloud runner architecture (`getChronosArchitectureStatus()`) enforces `publicCloudExecutionEnabled: false`; external public deployment remains blocked until operator authentication and multi-tenant isolation are implemented.
- Email report notifications (`email_queued`) record local queue events in SQLite; actual SMTP delivery requires configuring an external mail transport (`CHRONOS_SMTP_URL` integration hook).
- Authorized local watch folders are scoped cleanly under `INTENTOS_DATA_DIR/watch/<name>` for host safety rather than arbitrary filesystem paths.
