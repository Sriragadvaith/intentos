import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { prepareRows, prepareRowsFromDataset } from "./datasets";
import { getDb } from "./db";
import { executeWorkflow, type BrowserRun } from "./engine";
import { emitEvent } from "./events";
import { HumanIntervention } from "./healing";
import { RequestError } from "./http";
import type { RunView } from "./run-model";
import { updateData } from "./store";
import { workflowSchema, type Workflow } from "./workflow";

type LocalRun = BrowserRun & { expires: number };
type TerminalListener = (run: RunView) => Promise<void> | void;
const server = globalThis as typeof globalThis & {
  intentOSRuns?: Map<string, LocalRun>;
  intentOSJobQueue?: string[];
  intentOSTerminalListeners?: Set<TerminalListener>;
};
const live = (server.intentOSRuns ??= new Map<string, LocalRun>());
const jobQueue = (server.intentOSJobQueue ??= []);
const terminalListeners = (server.intentOSTerminalListeners ??= new Set<TerminalListener>());

export function registerRunTerminalListener(listener: TerminalListener): () => void {
  terminalListeners.add(listener);
  return () => terminalListeners.delete(listener);
}

export function runHistory(persisted: RunView[]) {
  clearExpired();
  return persisted.map((saved): RunView => {
    const active = live.get(saved.id);
    if (active) return active.view;
    if (saved.status === "running" || saved.status === "queued" || saved.status === "paused") {
      return {
        ...saved,
        status: "interrupted",
        intervention: undefined,
        logs: [
          ...saved.logs,
          {
            level: "warn",
            at: saved.logs.at(-1)?.at ?? saved.createdAt,
            message: "The server restarted or this run expired. Prepare a new run; existing receipts remain deduplicated.",
          },
        ],
      };
    }
    return saved;
  });
}

function clearExpired() {
  for (const [key, run] of live) {
    if (!["running", "queued"].includes(run.view.status) && run.expires <= Date.now()) live.delete(key);
  }
}

function persistDurableCheckpoint(run: LocalRun) {
  try {
    const db = getDb();
    db.prepare(`
      UPDATE execution_jobs
      SET rows_json = ?, repaired_json = ?, approval_expires_at = ?, next_index = ?, duration_ms = ?, updated_at = ?
      WHERE id = ?
    `).run(
      JSON.stringify(run.rows),
      JSON.stringify(Object.fromEntries(run.repaired)),
      new Date(run.expires).toISOString(),
      run.next,
      run.view.durationMs ?? null,
      new Date().toISOString(),
      run.view.id,
    );
  } catch {
    // Non-fatal in json-only rollback mode.
  }
}

function recordApprovalDecision(jobId: string, decision: string, scope: string, detail: string, expiresAt?: string) {
  try {
    const db = getDb();
    db.prepare(`
      INSERT INTO approval_decisions (id, job_id, decision, scope, expires_at, detail, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(randomUUID(), jobId, decision, scope, expiresAt ?? null, detail, new Date().toISOString());
  } catch {
    // Non-fatal in json-only rollback mode.
  }
}

export function prepareRun(
  unsafeWorkflow: Workflow,
  csvOrDataset?: string | { columns: string[]; rows: Record<string, string>[] },
  options?: { automationId?: string; sourceDataset?: string; operationPolicy?: "create_only" | "create_and_update" },
) {
  clearExpired();
  if (live.size >= 20) throw new RequestError(429, "Too many pending runs. Cancel a run or wait for preparation to expire.");
  const workflow = workflowSchema.parse(unsafeWorkflow);
  const rows =
    typeof csvOrDataset === "object"
      ? prepareRowsFromDataset(workflow, csvOrDataset)
      : prepareRows(workflow, csvOrDataset);
  const id = randomUUID();
  const expiresAt = Date.now() + 10 * 60_000;
  const view: RunView = {
    id,
    status: "prepared",
    total: rows.length,
    portal: workflow.portal,
    title: workflow.title,
    workflowId: workflow.id,
    createdAt: new Date().toISOString(),
    verified: 0,
    skipped: 0,
    failed: 0,
    ...(options?.automationId ? { automationId: options.automationId } : {}),
    ...(options?.sourceDataset ? { sourceDataset: options.sourceDataset } : {}),
    ...(options?.operationPolicy ? { operationPolicy: options.operationPolicy } : {}),
    logs: [],
    recoveries: [],
  };
  const run: LocalRun = {
    view,
    rows,
    workflow,
    repaired: new Map(),
    ...(options?.operationPolicy ? { operationPolicy: options.operationPolicy } : {}),
    next: 0,
    expires: expiresAt,
    log: (level, message) => view.logs.push({ level, message, at: new Date().toISOString() }),
    recordRecovery: (event) => {
      view.recoveries.push(event);
      const details = event.replacement ? ` #${event.replacement}.` : "";
      run.log(event.result === "rejected" ? "warn" : "info", `Recovery row ${event.row}, step ${event.step}: ${event.detail}${details}`);
    },
    checkpoint: async () => {
      const snapshot = structuredClone(view);
      await updateData((data) => {
        data.runs = [snapshot, ...data.runs.filter((entry) => entry.id !== id)].slice(0, 100);
      });
      persistDurableCheckpoint(run);
    },
  };
  live.set(id, run);
  emitEvent("approval.requested", `Prepared ${rows.length} rows for "${workflow.title}" awaiting approval.`, {
    jobId: id,
  });
  return { id, title: workflow.title, total: rows.length, rows, expiresAt: new Date(expiresAt).toISOString() };
}

export async function startRun(id: string, resume: boolean, replacementId?: string) {
  const candidate = live.get(id);
  if (candidate && !["running", "queued"].includes(candidate.view.status) && candidate.expires <= Date.now()) {
    live.delete(id);
    throw new RequestError(409, "Approval window expired. Prepare a fresh preview before executing.");
  }
  clearExpired();
  const run = live.get(id);
  const expected = resume ? "paused" : "prepared";
  if (!run || run.view.status !== expected) throw new RequestError(409, `Run is no longer ${expected}.`);

  const activeRunning = [...live.values()].some(({ view }) => view.status === "running");
  if (replacementId && run.view.intervention) run.override = { step: run.view.intervention.step, id: replacementId };
  const intervention = run.view.intervention;
  delete run.view.intervention;

  const approvalMsg = resume ? "Operator approved resuming the run." : `Operator approved up to ${run.view.total} submissions.`;
  run.log("info", approvalMsg);
  recordApprovalDecision(id, resume ? "approved_resume" : "approved_batch", `${run.view.total} rows`, approvalMsg, new Date(run.expires).toISOString());

  if (activeRunning) {
    run.view.status = "queued";
    run.log("info", "Another run is active; queued safely for isolated sequential execution.");
    jobQueue.push(id);
    emitEvent("execution.queued", `Queued "${run.view.title}" (${run.view.total} rows) behind active worker.`, { jobId: id });
    await run.checkpoint();
    return run.view;
  }

  run.view.status = "running";
  emitEvent("execution.queued", approvalMsg, { jobId: id });
  try {
    await run.checkpoint();
  } catch (error) {
    run.view.status = expected;
    run.view.intervention = intervention;
    run.override = undefined;
    run.view.logs.pop();
    throw error;
  }
  void completeRun(run);
  return run.view;
}

async function pumpQueue() {
  if ([...live.values()].some(({ view }) => view.status === "running")) return;
  while (jobQueue.length > 0) {
    const nextId = jobQueue.shift()!;
    const nextRun = live.get(nextId);
    if (!nextRun || nextRun.view.status !== "queued") continue;
    if (nextRun.expires <= Date.now()) {
      nextRun.view.status = "interrupted";
      nextRun.log("warn", "Queued approval expired before execution started. Prepare a fresh run.");
      await nextRun.checkpoint().catch(() => {});
      live.delete(nextId);
      continue;
    }
    nextRun.view.status = "running";
    nextRun.log("info", "Dequeued and starting in isolated Playwright worker.");
    await nextRun.checkpoint().catch(() => {});
    void completeRun(nextRun);
    return;
  }
}

async function completeRun(run: LocalRun) {
  const started = performance.now();
  try {
    await executeWorkflow(run);
    run.view.durationMs = Math.round(performance.now() - started);
    run.view.status = run.view.failed ? "failed" : "completed";
    const summary = `Run ended with ${run.view.verified} verified, ${run.view.skipped} skipped and ${run.view.failed} failed.`;
    run.log("info", summary);
    emitEvent("execution.completed", summary, { jobId: run.view.id, severity: run.view.failed ? "warn" : "info" });
  } catch (error) {
    run.view.durationMs = Math.round(performance.now() - started);
    if (error instanceof HumanIntervention) {
      run.view.status = "paused";
      run.view.intervention = error.intervention;
      run.expires = Date.now() + 60 * 60_000;
      const pauseMsg = `Paused at row ${error.intervention.row}, step ${error.intervention.step}. ${error.message}`;
      run.log("warn", pauseMsg);
      emitEvent("intervention.required", pauseMsg, { jobId: run.view.id, severity: "warn" });
    } else {
      run.view.status = "failed";
      const code = (error as NodeJS.ErrnoException)?.code;
      const detail = code && /^E[A-Z0-9]{2,24}$/.test(code) ? ` (${code})` : "";
      const errMsg = `The browser or local storage failed at row ${run.next + 1}${detail}. Check Chromium and the data directory.`;
      run.log("error", errMsg);
      emitEvent("execution.completed", errMsg, { jobId: run.view.id, severity: "error" });
    }
  }
  const finalStatus = run.view.status;
  try {
    await run.checkpoint();
    if (finalStatus !== "paused" && run.view.status === finalStatus) live.delete(run.view.id);
  } catch {
    run.log("error", "The final run state could not be written to local storage.");
    run.expires = Date.now() + 60 * 60_000;
  } finally {
    const snapshot = structuredClone(run.view);
    for (const listener of terminalListeners) {
      await Promise.resolve(listener(snapshot)).catch(() => {});
    }
    void pumpQueue();
  }
}

export async function cancelRun(id: string) {
  const run = live.get(id);
  if (!run || !["prepared", "queued", "paused"].includes(run.view.status)) {
    throw new RequestError(409, "Only prepared, queued, or paused runs can be cancelled.");
  }
  const qIndex = jobQueue.indexOf(id);
  if (qIndex >= 0) jobQueue.splice(qIndex, 1);
  if (run.view.status === "paused" || run.view.status === "queued") {
    run.view.status = "cancelled";
    delete run.view.intervention;
    run.log("info", "Operator cancelled the run.");
    await run.checkpoint();
  }
  recordApprovalDecision(id, "cancelled", "run", "Operator cancelled run.");
  live.delete(id);
}
