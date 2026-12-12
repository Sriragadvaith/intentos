import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { ensureBackupOfLegacyJson, getDb, legacyJsonPath } from "./db";
import { portals, type PortalId, type Variant } from "./portals";
import type { RunView } from "./run-model";
import type { Recording, Workflow } from "./workflow";

export interface Receipt {
  id: string;
  portal: PortalId;
  values: Record<string, string>;
  createdAt: string;
}

export interface Data {
  recordings: Recording[];
  workflows: Workflow[];
  variants: Record<PortalId, Variant>;
  receipts: Receipt[];
  runs: RunView[];
}

function defaultVariants(): Record<PortalId, Variant> {
  return {
    students: "original",
    inventory: "original",
    facilities: "original",
    ecommerce: "original",
    pharmacy: "original",
    logistics: "original",
    hr: "original",
  };
}

function location() {
  const directory = resolve(/* turbopackIgnore: true */ process.env.INTENTOS_DATA_DIR || ".data");
  return { directory, file: resolve(directory, "intentos.json") };
}

async function retryFileAccess<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (!code || !["EPERM", "EACCES", "EBUSY"].includes(code) || attempt >= 5) throw error;
      await wait(25 * 2 ** attempt);
    }
  }
}

async function readLegacyJson(): Promise<Data> {
  try {
    const file = location().file;
    const content = await retryFileAccess(() => readFile(/* turbopackIgnore: true */ file, "utf8"));
    const value = JSON.parse(content) as Data;
    return {
      recordings: value.recordings ?? [],
      workflows: value.workflows ?? [],
      variants: { ...defaultVariants(), ...(value.variants ?? {}) },
      receipts: value.receipts ?? [],
      runs: value.runs ?? [],
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return { recordings: [], workflows: [], variants: defaultVariants(), receipts: [], runs: [] };
  }
}

async function writeLegacyJson(data: Data): Promise<void> {
  const { directory, file } = location();
  await mkdir(directory, { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(data, null, 2), { mode: 0o600 });
    await retryFileAccess(() => rename(temporary, file));
  } finally {
    await unlink(temporary).catch(() => {});
  }
}

function isJsonFallbackMode() {
  return process.env.INTENTOS_STORAGE_MODE === "json";
}

function writeSnapshotToDb(data: Data) {
  const db = getDb();
  const now = new Date().toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    // Sync recordings
    const recIds = new Set(data.recordings.map((r) => r.id));
    for (const r of data.recordings) {
      db.prepare(`
        INSERT INTO recordings (id, version, actions_json, created_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET actions_json = excluded.actions_json
      `).run(r.id, r.version, JSON.stringify(r.actions), r.createdAt || now);
    }
    const existingRecs = db.prepare("SELECT id FROM recordings").all() as Array<{ id: string }>;
    for (const row of existingRecs) {
      if (!recIds.has(row.id)) db.prepare("DELETE FROM recordings WHERE id = ?").run(row.id);
    }

    // Sync workflows + ensure v1 version exists
    const wfIds = new Set(data.workflows.map((w) => w.id));
    for (const w of data.workflows) {
      const existingWf = db.prepare("SELECT current_revision, steps_json FROM workflows WHERE id = ?").get(w.id) as
        | { current_revision: number; steps_json: string }
        | undefined;
      const stepsJson = JSON.stringify(w.steps);
      if (!existingWf) {
        db.prepare(`
          INSERT INTO workflows (id, version, current_revision, source, recording_id, portal, title, intent, steps_json, created_at, updated_at)
          VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(w.id, w.version, w.source, w.recordingId ?? null, w.portal, w.title, w.intent, stepsJson, w.createdAt || now, now);
        db.prepare(`
          INSERT OR IGNORE INTO workflow_versions (id, workflow_id, revision, title, intent, steps_json, note, created_at)
          VALUES (?, ?, 1, ?, ?, ?, ?, ?)
        `).run(randomUUID(), w.id, w.title, w.intent, stepsJson, `Created (${w.source})`, w.createdAt || now);
      } else if (existingWf.steps_json !== stepsJson) {
        const nextRev = existingWf.current_revision + 1;
        db.prepare(`
          UPDATE workflows SET current_revision = ?, title = ?, intent = ?, steps_json = ?, updated_at = ? WHERE id = ?
        `).run(nextRev, w.title, w.intent, stepsJson, now, w.id);
        db.prepare(`
          INSERT OR IGNORE INTO workflow_versions (id, workflow_id, revision, title, intent, steps_json, note, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(randomUUID(), w.id, nextRev, w.title, w.intent, stepsJson, "Mapping updated", now);
      }
    }
    const existingWfs = db.prepare("SELECT id FROM workflows").all() as Array<{ id: string }>;
    for (const row of existingWfs) {
      if (!wfIds.has(row.id)) db.prepare("DELETE FROM workflows WHERE id = ?").run(row.id);
    }

    // Sync portal variants
    for (const [portal, variant] of Object.entries(data.variants)) {
      db.prepare(`
        INSERT INTO portal_variants (portal, variant) VALUES (?, ?)
        ON CONFLICT(portal) DO UPDATE SET variant = excluded.variant
      `).run(portal, variant);
    }

    // Sync receipts atomically respecting UNIQUE(portal, identity_key)
    for (const receipt of data.receipts) {
      const primaryKey = portals[receipt.portal]?.primary ?? "email";
      const identityKey = receipt.values[primaryKey] ?? receipt.id;
      db.prepare(`
        INSERT INTO verification_receipts (id, portal, identity_key, values_json, created_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(portal, identity_key) DO UPDATE SET
          values_json = excluded.values_json,
          created_at = excluded.created_at
      `).run(receipt.id, receipt.portal, identityKey, JSON.stringify(receipt.values), receipt.createdAt || now);
    }

    // Sync execution jobs (up to 100 latest runs)
    const runIds = new Set(data.runs.map((r) => r.id));
    for (const run of data.runs) {
      const processed = run.verified + run.skipped + run.failed;
      db.prepare(`
        INSERT INTO execution_jobs (
          id, workflow_id, workflow_revision, title, portal, status, total, next_index,
          verified, skipped, failed, logs_json, recoveries_json, intervention_json, metrics_json, duration_ms, created_at, updated_at
        ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          next_index = excluded.next_index,
          verified = excluded.verified,
          skipped = excluded.skipped,
          failed = excluded.failed,
          logs_json = excluded.logs_json,
          recoveries_json = excluded.recoveries_json,
          intervention_json = excluded.intervention_json,
          metrics_json = excluded.metrics_json,
          duration_ms = COALESCE(excluded.duration_ms, execution_jobs.duration_ms),
          updated_at = excluded.updated_at
      `).run(
        run.id,
        run.workflowId,
        run.title,
        run.portal,
        run.status,
        run.total,
        processed,
        run.verified,
        run.skipped,
        run.failed,
        JSON.stringify(run.logs),
        JSON.stringify(run.recoveries),
        run.intervention ? JSON.stringify(run.intervention) : null,
        JSON.stringify({
          ...(run.updated !== undefined ? { updated: run.updated } : {}),
          ...(run.automationId ? { automationId: run.automationId } : {}),
          ...(run.sourceDataset ? { sourceDataset: run.sourceDataset } : {}),
          ...(run.operationPolicy ? { operationPolicy: run.operationPolicy } : {}),
        }),
        run.durationMs ?? null,
        run.createdAt || now,
        now,
      );
    }
    const existingJobs = db.prepare("SELECT id FROM execution_jobs").all() as Array<{ id: string }>;
    for (const row of existingJobs) {
      if (!runIds.has(row.id)) db.prepare("DELETE FROM execution_jobs WHERE id = ?").run(row.id);
    }

    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function readSnapshotFromDb(): Data {
  const db = getDb();
  const recRows = db.prepare("SELECT id, version, actions_json, created_at FROM recordings ORDER BY created_at DESC").all() as Array<{
    id: string; version: number; actions_json: string; created_at: string;
  }>;
  const wfRows = db.prepare("SELECT id, version, source, recording_id, portal, title, intent, steps_json, created_at FROM workflows ORDER BY created_at DESC").all() as Array<{
    id: string; version: number; source: Workflow["source"]; recording_id: string | null; portal: PortalId; title: string; intent: string; steps_json: string; created_at: string;
  }>;
  const varRows = db.prepare("SELECT portal, variant FROM portal_variants").all() as Array<{ portal: PortalId; variant: Variant }>;
  const receiptRows = db.prepare("SELECT id, portal, values_json, created_at FROM verification_receipts ORDER BY created_at ASC").all() as Array<{
    id: string; portal: PortalId; values_json: string; created_at: string;
  }>;
  const jobRows = db.prepare("SELECT id, workflow_id, title, portal, status, total, verified, skipped, failed, logs_json, recoveries_json, intervention_json, metrics_json, duration_ms, created_at FROM execution_jobs ORDER BY created_at DESC LIMIT 100").all() as Array<{
    id: string; workflow_id: string; title: string; portal: PortalId; status: RunView["status"]; total: number;
    verified: number; skipped: number; failed: number; logs_json: string; recoveries_json: string; intervention_json: string | null; metrics_json: string | null; duration_ms: number | null; created_at: string;
  }>;

  const variants = defaultVariants();
  for (const row of varRows) variants[row.portal] = row.variant;

  return {
    recordings: recRows.map((row) => ({
      version: row.version as 1,
      id: row.id,
      createdAt: row.created_at,
      actions: JSON.parse(row.actions_json),
    })),
    workflows: wfRows.map((row) => ({
      version: row.version as 1,
      id: row.id,
      createdAt: row.created_at,
      source: row.source,
      ...(row.recording_id ? { recordingId: row.recording_id } : {}),
      portal: row.portal,
      title: row.title,
      intent: row.intent,
      steps: JSON.parse(row.steps_json),
    })),
    variants,
    receipts: receiptRows.map((row) => ({
      id: row.id,
      portal: row.portal,
      values: JSON.parse(row.values_json),
      createdAt: row.created_at,
    })),
    runs: jobRows.map((row) => {
      const meta = row.metrics_json ? (JSON.parse(row.metrics_json) as Partial<Pick<RunView, "updated" | "automationId" | "sourceDataset" | "operationPolicy">>) : {};
      return {
        id: row.id,
        workflowId: row.workflow_id,
        title: row.title,
        portal: row.portal,
        status: row.status,
        createdAt: row.created_at,
        total: row.total,
        verified: row.verified,
        skipped: row.skipped,
        failed: row.failed,
        ...(meta.updated !== undefined ? { updated: meta.updated } : {}),
        ...(meta.automationId ? { automationId: meta.automationId } : {}),
        ...(meta.sourceDataset ? { sourceDataset: meta.sourceDataset } : {}),
        ...(meta.operationPolicy ? { operationPolicy: meta.operationPolicy } : {}),
        ...(row.duration_ms !== null ? { durationMs: row.duration_ms } : {}),
        logs: JSON.parse(row.logs_json),
        recoveries: JSON.parse(row.recoveries_json),
        ...(row.intervention_json ? { intervention: JSON.parse(row.intervention_json) } : {}),
      };
    }),
  };
}

async function ensureDbInitialized(): Promise<void> {
  const db = getDb();
  const migrated = db.prepare("SELECT 1 FROM audit_events WHERE event_type = 'db.migrated' LIMIT 1").get();
  if (migrated) return;

  const jsonPath = legacyJsonPath();
  if (existsSync(jsonPath)) {
    const legacy = await readLegacyJson();
    const hasExistingDbRows =
      (db.prepare("SELECT COUNT(*) AS n FROM verification_receipts").get() as { n: number }).n > 0
      || (db.prepare("SELECT COUNT(*) AS n FROM workflows").get() as { n: number }).n > 0;
    if (!hasExistingDbRows && (legacy.recordings.length || legacy.workflows.length || legacy.receipts.length || legacy.runs.length)) {
      const backupPath = ensureBackupOfLegacyJson();
      writeSnapshotToDb(legacy);
      db.prepare("INSERT INTO audit_events (id, event_type, severity, message, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(
          randomUUID(),
          "db.migrated",
          "info",
          "Migrated legacy intentos.json storage into SQLite.",
          JSON.stringify({ backupPath }),
          new Date().toISOString(),
        );
      return;
    }
  }
  db.prepare("INSERT INTO audit_events (id, event_type, severity, message, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(randomUUID(), "db.migrated", "info", "Initialized SQLite storage.", new Date().toISOString());
}

const storage = globalThis as typeof globalThis & { intentOSStorageQueue?: Promise<unknown> };

export async function readData(): Promise<Data> {
  if (isJsonFallbackMode()) return readLegacyJson();
  await ensureDbInitialized();
  return readSnapshotFromDb();
}

export function updateData<T>(mutate: (data: Data) => T): Promise<T> {
  const operation = (storage.intentOSStorageQueue ?? Promise.resolve()).catch(() => {}).then(async () => {
    if (isJsonFallbackMode()) {
      const data = await readLegacyJson();
      const result = mutate(data);
      await writeLegacyJson(data);
      return result;
    }
    await ensureDbInitialized();
    const data = readSnapshotFromDb();
    const result = mutate(data);
    writeSnapshotToDb(data);
    // Keep intentos.json synchronized as a rollback-safe mirror.
    await writeLegacyJson(data);
    return result;
  });
  storage.intentOSStorageQueue = operation;
  return operation;
}
