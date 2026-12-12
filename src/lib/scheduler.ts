import { randomUUID } from "node:crypto";
import { tickChronos } from "./chronos";
import { getDb } from "./db";
import { emitEvent } from "./events";
import { RequestError } from "./http";
import type { RunView } from "./run-model";
import { prepareRun, registerRunTerminalListener, startRun } from "./runs";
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
  lastJobId?: string;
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
    ...(row.last_job_id ? { lastJobId: String(row.last_job_id) } : {}),
    ...(row.last_error ? { lastError: String(row.last_error) } : {}),
    ...(row.expires_at ? { expiresAt: String(row.expires_at) } : {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

const schedulerGlobal = globalThis as typeof globalThis & {
  intentOSSchedulerTimer?: ReturnType<typeof setInterval>;
  intentOSSchedulerTickLock?: boolean;
  intentOSScheduleInFlight?: Map<string, string>;
  intentOSSchedulerTerminalHook?: () => void;
};

const inFlightSchedules = (schedulerGlobal.intentOSScheduleInFlight ??= new Map<string, string>());

function ensureScheduleTerminalHook() {
  if (schedulerGlobal.intentOSSchedulerTerminalHook) return;
  schedulerGlobal.intentOSSchedulerTerminalHook = registerRunTerminalListener((run: RunView) => {
    const db = getDb();
    const row = db.prepare("SELECT * FROM schedules WHERE last_job_id = ? LIMIT 1").get(run.id) as
      | Record<string, unknown>
      | undefined;
    if (!row) return;
    const schedule = mapSchedule(row);
    inFlightSchedules.delete(schedule.id);

    const now = new Date();
    if (run.status === "completed" && run.failed === 0) {
      const nextCount = schedule.runsCompleted + 1;
      const done = schedule.scheduleType === "once" || nextCount >= schedule.maxRuns;
      const nextAt = done ? null : new Date(now.getTime() + (schedule.intervalMinutes ?? 15) * 60_000).toISOString();
      db.prepare(`
        UPDATE schedules
        SET runs_completed = ?, status = ?, last_run_at = ?, next_run_at = ?, last_error = NULL, updated_at = ?
        WHERE id = ?
      `).run(nextCount, done ? "completed" : "active", now.toISOString(), nextAt, now.toISOString(), schedule.id);
    } else {
      const reason = run.intervention?.reason || `Scheduled run ended with status ${run.status}.`;
      db.prepare("UPDATE schedules SET status = 'paused', last_error = ?, updated_at = ? WHERE id = ?")
        .run(reason.slice(0, 200), now.toISOString(), schedule.id);
    }
  });
}

export function ensureSchedulerLoop() {
  ensureScheduleTerminalHook();
  if (schedulerGlobal.intentOSSchedulerTimer) return;
  const timer = setInterval(() => {
    void tickDueSchedules().catch(() => {});
  }, 4_000);
  timer.unref?.();
  schedulerGlobal.intentOSSchedulerTimer = timer;
}

export function listSchedules(): ScheduleRecord[] {
  ensureScheduleTerminalHook();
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
  ensureScheduleTerminalHook();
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
    input.timezone || "Asia/Kolkata",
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

export async function tickDueSchedules(): Promise<{ executed: number; paused: number; skippedOverlap?: boolean }> {
  ensureScheduleTerminalHook();
  if (schedulerGlobal.intentOSSchedulerTickLock) {
    return { executed: 0, paused: 0, skippedOverlap: true };
  }
  schedulerGlobal.intentOSSchedulerTickLock = true;
  let executed = 0;
  let paused = 0;

  try {
    const db = getDb();
    const now = Date.now();
    const active = db.prepare("SELECT * FROM schedules WHERE status = 'active'").all() as Array<Record<string, unknown>>;
    const data = await readData();

    for (const row of active) {
      const schedule = mapSchedule(row);
      if (inFlightSchedules.has(schedule.id)) continue;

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
        inFlightSchedules.set(schedule.id, prepared.id);
        db.prepare("UPDATE schedules SET last_job_id = ?, updated_at = ? WHERE id = ?")
          .run(prepared.id, new Date().toISOString(), schedule.id);
        await startRun(prepared.id, false);
        // Terminal completion listener updates runs_completed & completed status only after Playwright finishes.
        executed++;
      } catch (error) {
        inFlightSchedules.delete(schedule.id);
        db.prepare("UPDATE schedules SET status = 'paused', last_error = ?, updated_at = ? WHERE id = ?")
          .run((error as Error).message.slice(0, 200), new Date().toISOString(), schedule.id);
        paused++;
      }
    }

    const chronos = await tickChronos();
    executed += chronos.triggered;
    paused += chronos.paused;
  } finally {
    schedulerGlobal.intentOSSchedulerTickLock = false;
  }

  return { executed, paused };
}
