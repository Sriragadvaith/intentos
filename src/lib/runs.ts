import { randomUUID } from "node:crypto";
import { prepareRows } from "./csv";
import { executeWorkflow, type BrowserRun } from "./engine";
import { HumanIntervention } from "./healing";
import { RequestError } from "./http";
import type { RunView } from "./run-model";
import { updateData } from "./store";
import { workflowSchema, type Workflow } from "./workflow";

type LocalRun = BrowserRun & { expires: number };
const server = globalThis as typeof globalThis & { intentOSRuns?: Map<string, LocalRun> };
const live = server.intentOSRuns ??= new Map<string, LocalRun>();

export function runHistory(persisted: RunView[]) {
  clearExpired();
  return persisted.map((saved): RunView => {
    const active = live.get(saved.id);
    if (active) return active.view;
    if (saved.status === "running" || saved.status === "paused") {
      return {
        ...saved, status: "interrupted", intervention: undefined,
        logs: [...saved.logs, { level: "warn", at: saved.logs.at(-1)?.at ?? saved.createdAt, message: "The server restarted or this run expired. Prepare a new run; existing receipts remain deduplicated." }],
      };
    }
    return saved;
  });
}

function clearExpired() {
  for (const [key, run] of live) {
    if (run.view.status !== "running" && run.expires <= Date.now()) live.delete(key);
  }
}

export function prepareRun(unsafeWorkflow: Workflow, csv?: string) {
  clearExpired();
  if (live.size >= 20) throw new RequestError(429, "Too many pending runs. Cancel a run or wait for preparation to expire.");
  const workflow = workflowSchema.parse(unsafeWorkflow);
  const rows = prepareRows(workflow, csv);
  const id = randomUUID();
  const view: RunView = {
    id, status: "prepared", total: rows.length, portal: workflow.portal, title: workflow.title,
    workflowId: workflow.id, createdAt: new Date().toISOString(), verified: 0, skipped: 0, failed: 0, logs: [], recoveries: [],
  };
  const run: LocalRun = {
    view, rows, workflow, repaired: new Map(), next: 0, expires: Date.now() + 10 * 60_000,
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
    },
  };
  live.set(id, run);
  return { id, title: workflow.title, total: rows.length, rows };
}

export async function startRun(id: string, resume: boolean, replacementId?: string) {
  clearExpired();
  const run = live.get(id);
  const expected = resume ? "paused" : "prepared";
  if (!run || run.view.status !== expected) throw new RequestError(409, `Run is no longer ${expected}.`);
  if ([...live.values()].some(({ view }) => view.status === "running")) throw new RequestError(409, "Wait for the active browser run to finish.");
  if (replacementId && run.view.intervention) run.override = { step: run.view.intervention.step, id: replacementId };
  run.view.status = "running";
  const intervention = run.view.intervention;
  delete run.view.intervention;
  run.log("info", resume ? "Operator approved resuming the run." : `Operator approved up to ${run.view.total} submissions.`);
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

async function completeRun(run: LocalRun) {
  try {
    await executeWorkflow(run);
    run.view.status = run.view.failed ? "failed" : "completed";
    run.log("info", `Run ended with ${run.view.verified} verified, ${run.view.skipped} skipped and ${run.view.failed} failed.`);
  } catch (error) {
    if (error instanceof HumanIntervention) {
      run.view.status = "paused";
      run.view.intervention = error.intervention;
      run.expires = Date.now() + 60 * 60_000;
      run.log("warn", `Paused at row ${error.intervention.row}, step ${error.intervention.step}. ${error.message}`);
    } else {
      run.view.status = "failed";
      const code = (error as NodeJS.ErrnoException)?.code;
      const detail = code && /^E[A-Z0-9]{2,24}$/.test(code) ? ` (${code})` : "";
      run.log("error", `The browser or local storage failed at row ${run.next + 1}${detail}. Check Chromium and the data directory.`);
    }
  }
  const finalStatus = run.view.status;
  try {
    await run.checkpoint();
    if (finalStatus !== "paused" && run.view.status === finalStatus) live.delete(run.view.id);
  } catch {
    run.log("error", "The final run state could not be written to local storage.");
    run.expires = Date.now() + 60 * 60_000;
  }
}

export async function cancelRun(id: string) {
  const run = live.get(id);
  if (!run || !["prepared", "paused"].includes(run.view.status)) throw new RequestError(409, "Only prepared or paused runs can be cancelled.");
  if (run.view.status === "paused") {
    run.view.status = "cancelled";
    delete run.view.intervention;
    run.log("info", "Operator cancelled the paused run.");
    await run.checkpoint();
  }
  live.delete(id);
}
