import { randomUUID } from "node:crypto";
import { getDb } from "./db";
import { emitEvent } from "./events";
import { RequestError } from "./http";
import { prepareRun, startRun } from "./runs";
import { readData } from "./store";

export interface ScheduleRecord {
  id: string;
  workflowId: string;
  datasetId?: string;
  name: string;
  scheduleType: "once" | "recurring";
  intervalMinutes?: number;
  runAt?: string;
  timezone: string;
  maxRuns: number;
  runsCompleted: number;
  status: "active" | "paused" | "completed" | "cancelled" | "expired";
  nextRunAt?: string;
  lastRunAt?: string;
  lastError?: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

function mapSchedule(row: Record<string, unknown>): ScheduleRecord {
  return {
    id: String(row.id),
    workflowId: String(row.workflow_id),
    ...(row.dataset_id ? { datasetId: String(row.dataset_id) } : {}),
    name: String(row.name),
    scheduleType: row.schedule_type as "once" | "recurring",
    ...(row.interval_minutes !== null && row.interval_minutes !== undefined ? { intervalMinutes: Number(row.interval_minutes) } : {}),
    ...(row.run_at ? { runAt: String(row.run_at) } : {}),
    timezone: String(row.timezone),
    maxRuns: Number(row.max_runs),
    runsCompleted: Number(row.runs_completed),
    status: row.status as ScheduleRecord["status"],
    ...(row.next_run_at ? { nextRunAt: String(row.next_run_at) } : {}),
    ...(row.last_run_at ? { lastRunAt: String(row.last_run_at) } : {}),
    ...(row.last_error ? { lastError: String(row.last_error) } : {}),
    ...(row.expires_at ? { expiresAt: String(row.expires_at) } : {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

const schedulerGlobal = globalThis as typeof globalThis & {
  intentOSSchedulerTimer?: ReturnType<typeof setInterval>;
};

export function ensureSchedulerLoop() {
  if (schedulerGlobal.intentOSSchedulerTimer) return;
  const timer = setInterval(() => {
    void tickDueSchedules().catch(() => {});
  }, 30_000);
  timer.unref?.();
  schedulerGlobal.intentOSSchedulerTimer = timer;
}

export function listSchedules(): ScheduleRecord[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM schedules ORDER BY created_at DESC LIMIT 50").all() as Array<Record<string, unknown>>;
  const records = rows.map(mapSchedule);
  if (records.some((s) => s.status === "active")) ensureSchedulerLoop();
  return records;
}

export async function createSchedule(input: {
  workflowId: string;
  datasetId?: string;
  name: string;
  scheduleType: "once" | "recurring";
  intervalMinutes?: number;
  runAt?: string;
  timezone?: string;
  maxRuns?: number;
  expiresInHours?: number;
  approved: boolean;
}): Promise<ScheduleRecord> {
  if (!input.approved) {
    throw new RequestError(400, "Explicit approval is required to schedule an automated workflow.");
  }
  const workflow = (await readData()).workflows.find((w) => w.id === input.workflowId);
  if (!workflow) throw new RequestError(404, "Workflow was not found.");

  const now = new Date();
  const nextRunAt = input.runAt ? new Date(input.runAt) : new Date(now.getTime() + (input.intervalMinutes ?? 15) * 60_000);
  if (Number.isNaN(nextRunAt.getTime())) throw new RequestError(400, "Invalid schedule runAt timestamp.");
  const expiresAt = new Date(now.getTime() + (input.expiresInHours ?? 24) * 3_600_000).toISOString();
  const id = randomUUID();
  const db = getDb();
  db.prepare(`
    INSERT INTO schedules (
      id, workflow_id, dataset_id, name, schedule_type, interval_minutes, run_at,
      timezone, max_runs, runs_completed, status, next_run_at, expires_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'active', ?, ?, ?, ?)
  `).run(
    id,
    input.workflowId,
    input.datasetId ?? null,
    input.name.trim().slice(0, 100),
    input.scheduleType,
    input.scheduleType === "recurring" ? Math.max(1, input.intervalMinutes ?? 15) : null,
    input.runAt ?? null,
    input.timezone || "UTC",
    Math.min(20, Math.max(1, input.maxRuns ?? (input.scheduleType === "once" ? 1 : 5))),
    nextRunAt.toISOString(),
    expiresAt,
    now.toISOString(),
    now.toISOString(),
  );
  emitEvent("execution.queued", `Created ${input.scheduleType} schedule "${input.name}" (requires local runner active).`);
  ensureSchedulerLoop();
  const created = db.prepare("SELECT * FROM schedules WHERE id = ?").get(id) as Record<string, unknown>;
  return mapSchedule(created);
}

export function cancelSchedule(id: string): ScheduleRecord {
  const db = getDb();
  const existing = db.prepare("SELECT * FROM schedules WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  if (!existing) throw new RequestError(404, "Schedule was not found.");
  db.prepare("UPDATE schedules SET status = 'cancelled', updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
  return mapSchedule(db.prepare("SELECT * FROM schedules WHERE id = ?").get(id) as Record<string, unknown>);
}

export async function tickDueSchedules(): Promise<{ executed: number; paused: number }> {
  const db = getDb();
  const now = Date.now();
  const active = db.prepare("SELECT * FROM schedules WHERE status = 'active'").all() as Array<Record<string, unknown>>;
  let executed = 0;
  let paused = 0;
  const data = await readData();

  for (const row of active) {
    const schedule = mapSchedule(row);
    if (schedule.expiresAt && new Date(schedule.expiresAt).getTime() <= now) {
      db.prepare("UPDATE schedules SET status = 'expired', last_error = ?, updated_at = ? WHERE id = ?")
        .run("Schedule approval window expired; fresh operator approval required.", new Date().toISOString(), schedule.id);
      paused++;
      continue;
    }
    if (schedule.runsCompleted >= schedule.maxRuns) {
      db.prepare("UPDATE schedules SET status = 'completed', updated_at = ? WHERE id = ?").run(new Date().toISOString(), schedule.id);
      continue;
    }
    if (!schedule.nextRunAt || new Date(schedule.nextRunAt).getTime() > now) continue;

    const workflow = data.workflows.find((w) => w.id === schedule.workflowId);
    if (!workflow) {
      db.prepare("UPDATE schedules SET status = 'paused', last_error = ?, updated_at = ? WHERE id = ?")
        .run("Workflow missing or modified; paused for operator review.", new Date().toISOString(), schedule.id);
      paused++;
      continue;
    }

    try {
      let datasetPayload: { columns: string[]; rows: Record<string, string>[] } | undefined;
      if (schedule.datasetId) {
        const ds = db.prepare("SELECT columns_json, rows_json FROM datasets WHERE id = ?").get(schedule.datasetId) as
          | { columns_json: string; rows_json: string }
          | undefined;
        if (ds) datasetPayload = { columns: JSON.parse(ds.columns_json), rows: JSON.parse(ds.rows_json) };
      }
      const prepared = prepareRun(workflow, datasetPayload);
      await startRun(prepared.id, false);
      const nextCount = schedule.runsCompleted + 1;
      const done = schedule.scheduleType === "once" || nextCount >= schedule.maxRuns;
      const nextAt = done
        ? null
        : new Date(now + (schedule.intervalMinutes ?? 15) * 60_000).toISOString();
      db.prepare(`
        UPDATE schedules
        SET runs_completed = ?, status = ?, last_run_at = ?, next_run_at = ?, last_error = NULL, updated_at = ?
        WHERE id = ?
      `).run(nextCount, done ? "completed" : "active", new Date().toISOString(), nextAt, new Date().toISOString(), schedule.id);
      executed++;
    } catch (error) {
      db.prepare("UPDATE schedules SET status = 'paused', last_error = ?, updated_at = ? WHERE id = ?")
        .run((error as Error).message.slice(0, 200), new Date().toISOString(), schedule.id);
      paused++;
    }
  }
  return { executed, paused };
}
