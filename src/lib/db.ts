import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const globalDb = globalThis as typeof globalThis & {
  intentOSDatabases?: Map<string, DatabaseSync>;
};
const pool = (globalDb.intentOSDatabases ??= new Map<string, DatabaseSync>());

export function dataDirectory() {
  return resolve(/* turbopackIgnore: true */ process.env.INTENTOS_DATA_DIR || ".data");
}

export function sqlitePath() {
  return resolve(dataDirectory(), "intentos.sqlite");
}

export function legacyJsonPath() {
  return resolve(dataDirectory(), "intentos.json");
}

interface Migration {
  version: number;
  name: string;
  sql: string;
}

const migrations: Migration[] = [
  {
    version: 1,
    name: "initial_cortex_schema",
    sql: `
      CREATE TABLE IF NOT EXISTS website_profiles (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        origin TEXT NOT NULL,
        allowed_paths_json TEXT NOT NULL,
        allowed_operations_json TEXT NOT NULL,
        auth_required INTEGER NOT NULL DEFAULT 0,
        recording_allowed INTEGER NOT NULL DEFAULT 1,
        max_rows INTEGER NOT NULL DEFAULT 250,
        verification_mode TEXT NOT NULL DEFAULT 'dom-or-receipt',
        require_approval INTEGER NOT NULL DEFAULT 1,
        external_enabled INTEGER NOT NULL DEFAULT 0,
        is_builtin INTEGER NOT NULL DEFAULT 0,
        config_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_profiles_origin ON website_profiles(origin);

      CREATE TABLE IF NOT EXISTS recordings (
        id TEXT PRIMARY KEY,
        profile_id TEXT,
        version INTEGER NOT NULL DEFAULT 1,
        actions_json TEXT NOT NULL,
        fingerprints_json TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_recordings_created ON recordings(created_at DESC);

      CREATE TABLE IF NOT EXISTS workflows (
        id TEXT PRIMARY KEY,
        version INTEGER NOT NULL DEFAULT 1,
        current_revision INTEGER NOT NULL DEFAULT 1,
        source TEXT NOT NULL,
        recording_id TEXT REFERENCES recordings(id) ON DELETE SET NULL,
        portal TEXT NOT NULL,
        profile_id TEXT REFERENCES website_profiles(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        intent TEXT NOT NULL,
        steps_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_workflows_portal ON workflows(portal);

      CREATE TABLE IF NOT EXISTS workflow_versions (
        id TEXT PRIMARY KEY,
        workflow_id TEXT NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
        revision INTEGER NOT NULL,
        title TEXT NOT NULL,
        intent TEXT NOT NULL,
        steps_json TEXT NOT NULL,
        note TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(workflow_id, revision)
      );
      CREATE INDEX IF NOT EXISTS idx_workflow_versions_wf ON workflow_versions(workflow_id, revision DESC);

      CREATE TABLE IF NOT EXISTS datasets (
        id TEXT PRIMARY KEY,
        filename TEXT NOT NULL,
        format TEXT NOT NULL,
        selected_sheet TEXT NOT NULL,
        sheets_json TEXT NOT NULL,
        columns_json TEXT NOT NULL,
        row_count INTEGER NOT NULL,
        rows_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_datasets_created ON datasets(created_at DESC);

      CREATE TABLE IF NOT EXISTS column_mappings (
        id TEXT PRIMARY KEY,
        portal TEXT NOT NULL,
        header_signature TEXT NOT NULL,
        mappings_json TEXT NOT NULL,
        approved_by_user INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL,
        UNIQUE(portal, header_signature)
      );

      CREATE TABLE IF NOT EXISTS execution_jobs (
        id TEXT PRIMARY KEY,
        workflow_id TEXT NOT NULL,
        workflow_revision INTEGER NOT NULL DEFAULT 1,
        title TEXT NOT NULL,
        portal TEXT NOT NULL,
        status TEXT NOT NULL,
        total INTEGER NOT NULL,
        next_index INTEGER NOT NULL DEFAULT 0,
        verified INTEGER NOT NULL DEFAULT 0,
        skipped INTEGER NOT NULL DEFAULT 0,
        failed INTEGER NOT NULL DEFAULT 0,
        logs_json TEXT NOT NULL,
        recoveries_json TEXT NOT NULL,
        intervention_json TEXT,
        metrics_json TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_jobs_created ON execution_jobs(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_jobs_status ON execution_jobs(status);

      CREATE TABLE IF NOT EXISTS execution_steps (
        id TEXT PRIMARY KEY,
        job_id TEXT NOT NULL REFERENCES execution_jobs(id) ON DELETE CASCADE,
        row_number INTEGER NOT NULL,
        step_number INTEGER NOT NULL,
        action TEXT NOT NULL,
        target_field TEXT,
        status TEXT NOT NULL,
        detail TEXT,
        elapsed_ms INTEGER,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_steps_job ON execution_steps(job_id, row_number, step_number);

      CREATE TABLE IF NOT EXISTS recovery_decisions (
        id TEXT PRIMARY KEY,
        portal TEXT NOT NULL,
        workflow_id TEXT,
        original_id TEXT NOT NULL,
        field_key TEXT NOT NULL,
        action_type TEXT NOT NULL,
        replacement_id TEXT NOT NULL,
        fingerprint_json TEXT,
        strategy TEXT NOT NULL,
        confidence REAL,
        model TEXT,
        validated INTEGER NOT NULL DEFAULT 1,
        reuse_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_recovery_lookup ON recovery_decisions(portal, original_id, field_key, validated);

      CREATE TABLE IF NOT EXISTS approval_decisions (
        id TEXT PRIMARY KEY,
        job_id TEXT NOT NULL,
        decision TEXT NOT NULL,
        scope TEXT NOT NULL,
        expires_at TEXT,
        detail TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_approvals_job ON approval_decisions(job_id);

      CREATE TABLE IF NOT EXISTS verification_receipts (
        id TEXT PRIMARY KEY,
        portal TEXT NOT NULL,
        identity_key TEXT NOT NULL,
        values_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(portal, identity_key)
      );
      CREATE INDEX IF NOT EXISTS idx_receipts_portal ON verification_receipts(portal, created_at);

      CREATE TABLE IF NOT EXISTS audit_events (
        id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        job_id TEXT,
        severity TEXT NOT NULL DEFAULT 'info',
        message TEXT NOT NULL,
        payload_json TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_events(created_at DESC);

      CREATE TABLE IF NOT EXISTS schedules (
        id TEXT PRIMARY KEY,
        workflow_id TEXT NOT NULL,
        dataset_id TEXT,
        name TEXT NOT NULL,
        schedule_type TEXT NOT NULL,
        interval_minutes INTEGER,
        run_at TEXT,
        timezone TEXT NOT NULL DEFAULT 'UTC',
        max_runs INTEGER NOT NULL DEFAULT 5,
        runs_completed INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        next_run_at TEXT,
        last_run_at TEXT,
        last_error TEXT,
        expires_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_schedules_status ON schedules(status, next_run_at);

      CREATE TABLE IF NOT EXISTS portal_variants (
        portal TEXT PRIMARY KEY,
        variant TEXT NOT NULL
      );
    `,
  },
  {
    version: 2,
    name: "durable_queue_checkpoints_and_analytics",
    sql: `
      ALTER TABLE execution_jobs ADD COLUMN rows_json TEXT;
      ALTER TABLE execution_jobs ADD COLUMN repaired_json TEXT;
      ALTER TABLE execution_jobs ADD COLUMN approval_expires_at TEXT;
      ALTER TABLE execution_jobs ADD COLUMN duration_ms INTEGER;
      CREATE INDEX IF NOT EXISTS idx_jobs_queue ON execution_jobs(status, created_at ASC);
    `,
  },
  {
    version: 3,
    name: "project_chronos_persistent_automation",
    sql: `
      CREATE TABLE IF NOT EXISTS automations (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        workflow_id TEXT NOT NULL,
        workflow_revision INTEGER NOT NULL DEFAULT 1,
        portal TEXT NOT NULL,
        profile_id TEXT,
        mode TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
        interval_minutes REAL,
        run_at TEXT,
        watch_folder TEXT,
        trigger_workflow_id TEXT,
        dataset_id TEXT,
        dataset_mode TEXT NOT NULL DEFAULT 'append',
        operation_policy TEXT NOT NULL DEFAULT 'create_only',
        mappings_json TEXT,
        approved_scope_json TEXT NOT NULL,
        max_runs INTEGER NOT NULL DEFAULT 50,
        runs_completed INTEGER NOT NULL DEFAULT 0,
        total_verified INTEGER NOT NULL DEFAULT 0,
        total_failed INTEGER NOT NULL DEFAULT 0,
        total_skipped INTEGER NOT NULL DEFAULT 0,
        total_healed INTEGER NOT NULL DEFAULT 0,
        consecutive_failures INTEGER NOT NULL DEFAULT 0,
        max_retries INTEGER NOT NULL DEFAULT 1,
        next_run_at TEXT,
        last_run_at TEXT,
        last_run_id TEXT,
        last_error TEXT,
        email_notify_to TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_automations_status_next ON automations(status, next_run_at);
      CREATE INDEX IF NOT EXISTS idx_automations_workflow ON automations(workflow_id);

      CREATE TABLE IF NOT EXISTS automation_watched_files (
        id TEXT PRIMARY KEY,
        automation_id TEXT NOT NULL REFERENCES automations(id) ON DELETE CASCADE,
        file_path TEXT NOT NULL,
        file_hash TEXT NOT NULL,
        file_size INTEGER NOT NULL,
        status TEXT NOT NULL,
        dataset_id TEXT,
        detail TEXT,
        processed_at TEXT NOT NULL,
        UNIQUE(automation_id, file_hash)
      );
      CREATE INDEX IF NOT EXISTS idx_watched_files_auto ON automation_watched_files(automation_id, processed_at DESC);

      CREATE TABLE IF NOT EXISTS automation_reports (
        id TEXT PRIMARY KEY,
        automation_id TEXT,
        job_id TEXT NOT NULL UNIQUE,
        workflow_name TEXT NOT NULL,
        portal TEXT NOT NULL,
        execution_date TEXT NOT NULL,
        source_dataset TEXT NOT NULL,
        total_records INTEGER NOT NULL,
        verified_count INTEGER NOT NULL,
        failed_count INTEGER NOT NULL,
        skipped_duplicates INTEGER NOT NULL,
        updated_count INTEGER NOT NULL DEFAULT 0,
        unconfirmed_count INTEGER NOT NULL,
        recovery_attempts INTEGER NOT NULL,
        duration_ms INTEGER NOT NULL,
        next_run_at TEXT,
        summary_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_reports_created ON automation_reports(created_at DESC);

      CREATE TABLE IF NOT EXISTS automation_notifications (
        id TEXT PRIMARY KEY,
        automation_id TEXT,
        job_id TEXT,
        channel TEXT NOT NULL,
        recipient TEXT,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        read_flag INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_notifications_created ON automation_notifications(created_at DESC);

      ALTER TABLE schedules ADD COLUMN last_job_id TEXT;
    `,
  },
];

function runMigrations(db: DatabaseSync) {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);
  const applied = new Set(
    (db.prepare("SELECT version FROM schema_migrations").all() as Array<{ version: number }>).map((row) => row.version),
  );
  for (const migration of migrations) {
    if (applied.has(migration.version)) continue;
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(migration.sql);
      db.prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)").run(
        migration.version,
        migration.name,
        new Date().toISOString(),
      );
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
}

export function getDb(): DatabaseSync {
  const dir = dataDirectory();
  mkdirSync(dir, { recursive: true });
  const file = sqlitePath();
  let db = pool.get(file);
  if (!db) {
    db = new DatabaseSync(file);
    runMigrations(db);
    pool.set(file, db);
  }
  return db;
}

export function closeAllDatabases() {
  for (const [key, db] of pool) {
    try {
      db.close();
    } catch {
      // Ignore already-closed connections during cleanup.
    }
    pool.delete(key);
  }
}

export function backupSqliteDatabase(label = "manual"): string {
  const db = getDb();
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const destination = resolve(dataDirectory(), `intentos.${label}.${stamp}.sqlite.bak`);
  db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  copyFileSync(sqlitePath(), destination);
  return destination;
}

export function getDatabaseStats() {
  const db = getDb();
  const count = (table: string) =>
    (db.prepare(`SELECT COUNT(*) AS total FROM ${table}`).get() as { total: number }).total;
  const schemaVersion = (
    db.prepare("SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations").get() as { version: number }
  ).version;
  return {
    engine: "sqlite (node:sqlite)",
    schemaVersion,
    path: sqlitePath(),
    counts: {
      profiles: count("website_profiles"),
      recordings: count("recordings"),
      workflows: count("workflows"),
      workflowVersions: count("workflow_versions"),
      datasets: count("datasets"),
      columnMappings: count("column_mappings"),
      executionJobs: count("execution_jobs"),
      recoveryDecisions: count("recovery_decisions"),
      approvalDecisions: count("approval_decisions"),
      receipts: count("verification_receipts"),
      auditEvents: count("audit_events"),
      schedules: count("schedules"),
      automations: count("automations"),
      automationReports: count("automation_reports"),
      automationWatchedFiles: count("automation_watched_files"),
      automationNotifications: count("automation_notifications"),
    },
  };
}

export function getOperationalAnalytics() {
  const db = getDb();
  const receiptRows = db.prepare("SELECT portal, COUNT(*) AS n FROM verification_receipts GROUP BY portal").all() as Array<{ portal: string; n: number }>;
  const receiptsByPortal = Object.fromEntries(receiptRows.map((r) => [r.portal, r.n]));
  const jobAgg = db.prepare(`
    SELECT
      COUNT(*) AS totalJobs,
      COALESCE(SUM(verified), 0) AS totalVerified,
      COALESCE(SUM(skipped), 0) AS totalSkipped,
      COALESCE(SUM(failed), 0) AS totalFailed,
      COALESCE(AVG(CASE WHEN duration_ms IS NOT NULL THEN duration_ms END), 0) AS avgDurationMs
    FROM execution_jobs
  `).get() as { totalJobs: number; totalVerified: number; totalSkipped: number; totalFailed: number; avgDurationMs: number };
  const recAgg = db.prepare(`
    SELECT
      COUNT(*) AS savedPatterns,
      COALESCE(SUM(reuse_count), 0) AS memoryReuses
    FROM recovery_decisions
  `).get() as { savedPatterns: number; memoryReuses: number };
  const datasetsCount = (db.prepare("SELECT COUNT(*) AS n FROM datasets").get() as { n: number }).n;
  return {
    receiptsByPortal,
    totalJobs: jobAgg.totalJobs,
    totalVerified: jobAgg.totalVerified,
    totalSkipped: jobAgg.totalSkipped,
    totalFailed: jobAgg.totalFailed,
    avgDurationMs: Math.round(jobAgg.avgDurationMs),
    savedRecoveryPatterns: recAgg.savedPatterns,
    recoveryMemoryReuses: recAgg.memoryReuses,
    datasetsCount,
  };
}

export function ensureBackupOfLegacyJson(): string | undefined {
  const jsonFile = legacyJsonPath();
  if (!existsSync(jsonFile)) return undefined;
  const backup = resolve(dataDirectory(), `intentos.json.bak.${Date.now()}`);
  copyFileSync(jsonFile, backup);
  return backup;
}
