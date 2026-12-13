import { createHash, randomUUID } from "node:crypto";
import { validateRows } from "./datasets";
import { getDb } from "./db";
import { emitEvent } from "./events";
import { ensureWatchFolder, scanAuthorizedFolder } from "./folder-watcher";
import { RequestError } from "./http";
import { listRecoveryMemory } from "./memory";
import { portals, type PortalId } from "./portals";
import { listProfiles } from "./profiles";
import { getExisting } from "./receipts";
import { generateExecutionReport } from "./reports";
import type { RunView } from "./run-model";
import { prepareRun, registerRunTerminalListener, startRun } from "./runs";
import { ensureSchedulerLoop } from "./scheduler";
import { readData } from "./store";
import { sameValues } from "./csv";
import type { Binding, Workflow } from "./workflow";

export type AutomationMode =
  | "manual"
  | "once"
  | "daily"
  | "weekly"
  | "monthly"
  | "interval"
  | "dataset_watch"
  | "workflow_chain";

export type AutomationStatus = "active" | "paused" | "completed" | "cancelled" | "expired";
export type OperationPolicy = "create_only" | "create_and_update";
export type DatasetMode = "append" | "replace";

export interface ApprovedScope {
  approvedWebsite: string;
  allowedOperations: string[];
  approvedDataSource: string;
  maxRecordsPerRun: number;
  maxFrequencyPerDay: number;
  approvedAt: string;
  expiresAt: string;
  revoked: boolean;
  workflowSignature: string;
}

export interface AutomationRecord {
  id: string;
  name: string;
  workflowId: string;
  workflowRevision: number;
  portal: PortalId;
  profileId?: string;
  mode: AutomationMode;
  status: AutomationStatus;
  timezone: string;
  intervalMinutes?: number;
  runAt?: string;
  watchFolder?: string;
  triggerWorkflowId?: string;
  datasetId?: string;
  datasetMode: DatasetMode;
  operationPolicy: OperationPolicy;
  mappings?: Record<string, Binding>;
  approvedScope: ApprovedScope;
  maxRuns: number;
  runsCompleted: number;
  totalVerified: number;
  totalFailed: number;
  totalSkipped: number;
  totalHealed: number;
  consecutiveFailures: number;
  maxRetries: number;
  nextRunAt?: string;
  lastRunAt?: string;
  lastRunId?: string;
  lastError?: string;
  emailNotifyTo?: string;
  createdAt: string;
  updatedAt: string;
}

const chronosGlobal = globalThis as typeof globalThis & {
  intentOSChronosInFlight?: Set<string>;
  intentOSChronosTickLock?: boolean;
  intentOSChronosTerminalHook?: () => void;
};

const inFlight = (chronosGlobal.intentOSChronosInFlight ??= new Set<string>());

export function isValidTimeZone(timeZone: string): boolean {
  try {
    Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function computeWorkflowSignature(workflow: Workflow): string {
  const canonical = {
    portal: workflow.portal,
    steps: workflow.steps.map((step) =>
      "target" in step
        ? { action: step.action, field: step.target.field, id: step.target.id }
        : { action: step.action, path: "path" in step ? step.path : undefined },
    ),
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex").slice(0, 24);
}

function isAcceleratedTestRuntime(): boolean {
  return process.env.NODE_ENV === "test" || process.env.INTENTOS_TEST_ACCELERATE === "1";
}

export function calculateNextRunAt(input: {
  mode: AutomationMode;
  intervalMinutes?: number;
  runAt?: string;
  timezone: string;
  from?: Date;
}): string | undefined {
  const from = input.from ?? new Date();
  switch (input.mode) {
    case "manual":
    case "dataset_watch":
    case "workflow_chain":
      return undefined;
    case "once": {
      const target = input.runAt ? new Date(input.runAt) : new Date(from.getTime() + (input.intervalMinutes ?? 1) * 60_000);
      if (Number.isNaN(target.getTime())) throw new RequestError(400, "Invalid scheduled date and time.");
      return target.toISOString();
    }
    case "interval": {
      const minFloor = isAcceleratedTestRuntime() ? 0.02 : 1;
      if (input.intervalMinutes !== undefined && input.intervalMinutes < minFloor) {
        throw new RequestError(400, `Minimum recurring interval is ${minFloor} minute(s).`);
      }
      const mins = Math.max(minFloor, input.intervalMinutes ?? 15);
      return new Date(from.getTime() + mins * 60_000).toISOString();
    }
    case "daily":
      return new Date(from.getTime() + 86_400_000).toISOString();
    case "weekly":
      return new Date(from.getTime() + 7 * 86_400_000).toISOString();
    case "monthly": {
      const next = new Date(from.getTime());
      next.setUTCMonth(next.getUTCMonth() + 1);
      return next.toISOString();
    }
  }
}

function mapAutomation(row: Record<string, unknown>): AutomationRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    workflowId: String(row.workflow_id),
    workflowRevision: Number(row.workflow_revision ?? 1),
    portal: row.portal as PortalId,
    ...(row.profile_id ? { profileId: String(row.profile_id) } : {}),
    mode: row.mode as AutomationMode,
    status: row.status as AutomationStatus,
    timezone: String(row.timezone || "Asia/Kolkata"),
    ...(row.interval_minutes !== null && row.interval_minutes !== undefined ? { intervalMinutes: Number(row.interval_minutes) } : {}),
    ...(row.run_at ? { runAt: String(row.run_at) } : {}),
    ...(row.watch_folder ? { watchFolder: String(row.watch_folder) } : {}),
    ...(row.trigger_workflow_id ? { triggerWorkflowId: String(row.trigger_workflow_id) } : {}),
    ...(row.dataset_id ? { datasetId: String(row.dataset_id) } : {}),
    datasetMode: (row.dataset_mode as DatasetMode) || "append",
    operationPolicy: (row.operation_policy as OperationPolicy) || "create_only",
    ...(row.mappings_json ? { mappings: JSON.parse(String(row.mappings_json)) } : {}),
    approvedScope: JSON.parse(String(row.approved_scope_json)) as ApprovedScope,
    maxRuns: Number(row.max_runs ?? 50),
    runsCompleted: Number(row.runs_completed ?? 0),
    totalVerified: Number(row.total_verified ?? 0),
    totalFailed: Number(row.total_failed ?? 0),
    totalSkipped: Number(row.total_skipped ?? 0),
    totalHealed: Number(row.total_healed ?? 0),
    consecutiveFailures: Number(row.consecutive_failures ?? 0),
    maxRetries: Number(row.max_retries ?? 1),
    ...(row.next_run_at ? { nextRunAt: String(row.next_run_at) } : {}),
    ...(row.last_run_at ? { lastRunAt: String(row.last_run_at) } : {}),
    ...(row.last_run_id ? { lastRunId: String(row.last_run_id) } : {}),
    ...(row.last_error ? { lastError: String(row.last_error) } : {}),
    ...(row.email_notify_to ? { emailNotifyTo: String(row.email_notify_to) } : {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listAutomations(): AutomationRecord[] {
  ensureChronosHooks();
  const db = getDb();
  const rows = db.prepare("SELECT * FROM automations ORDER BY created_at DESC LIMIT 100").all() as Array<Record<string, unknown>>;
  const records = rows.map(mapAutomation);
  if (records.some((a) => a.status === "active")) ensureSchedulerLoop();
  return records;
}

export function getAutomation(id: string): AutomationRecord | undefined {
  const db = getDb();
  const row = db.prepare("SELECT * FROM automations WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  return row ? mapAutomation(row) : undefined;
}

export async function enableFutureAutomation(input: {
  name: string;
  workflowId: string;
  mode: AutomationMode;
  timezone?: string;
  intervalMinutes?: number;
  runAt?: string;
  watchFolder?: string;
  triggerWorkflowId?: string;
  datasetId?: string;
  datasetMode?: DatasetMode;
  operationPolicy?: OperationPolicy;
  maxRuns?: number;
  maxRecordsPerRun?: number;
  maxFrequencyPerDay?: number;
  expiresInHours?: number;
  emailNotifyTo?: string;
  approved: boolean;
}): Promise<AutomationRecord> {
  ensureChronosHooks();
  if (!input.approved) {
    throw new RequestError(400, "Explicit operator approval is required to enable Future Automation.");
  }
  const timezone = (input.timezone || "Asia/Kolkata").trim();
  if (!isValidTimeZone(timezone)) {
    throw new RequestError(400, `Unsupported timezone "${timezone}". Use an IANA timezone such as Asia/Kolkata or UTC.`);
  }

  const data = await readData();
  const workflow = data.workflows.find((w) => w.id === input.workflowId);
  if (!workflow) throw new RequestError(404, "Workflow was not found.");

  const profiles = listProfiles();
  const profile = profiles.find((p) => p.allowedPaths.includes(`/demo/${workflow.portal}`)) ?? profiles[0];
  if (!profile) {
    throw new RequestError(403, "No authorized website profile matches this workflow.");
  }

  let folderName: string | undefined;
  if (input.watchFolder || input.mode === "dataset_watch") {
    const ensured = await ensureWatchFolder(input.watchFolder || `${workflow.portal}-watch`);
    folderName = ensured.folderName;
  }

  if (input.mode === "workflow_chain") {
    if (!input.triggerWorkflowId) {
      throw new RequestError(400, "Select an upstream approved workflow to chain from.");
    }
    const upstream = data.workflows.find((w) => w.id === input.triggerWorkflowId);
    if (!upstream) throw new RequestError(404, "Upstream trigger workflow was not found.");
  }

  const db = getDb();
  const wfRow = db.prepare("SELECT current_revision FROM workflows WHERE id = ?").get(workflow.id) as
    | { current_revision: number }
    | undefined;
  const revision = wfRow?.current_revision ?? 1;

  const mappings = Object.fromEntries(
    workflow.steps.flatMap((step) => ("binding" in step ? [[step.target.field, step.binding]] : [])),
  );
  const now = new Date();
  const nextRunAt = calculateNextRunAt({
    mode: input.mode,
    intervalMinutes: input.intervalMinutes,
    runAt: input.runAt,
    timezone,
    from: now,
  });

  if (!isAcceleratedTestRuntime() && input.expiresInHours !== undefined && input.expiresInHours < 0.25) {
    throw new RequestError(400, "Minimum production approval window is 0.25 hours (15 minutes).");
  }
  const expiresInHours = Math.min(720, input.expiresInHours ?? 168);
  const approvedScope: ApprovedScope = {
    approvedWebsite: `${profile.origin}/demo/${workflow.portal}`,
    allowedOperations: input.operationPolicy === "create_and_update" ? ["create", "update", "verify"] : ["create", "verify"],
    approvedDataSource: folderName ? `watch:${folderName}` : input.datasetId ? `dataset:${input.datasetId}` : "manual-dataset",
    maxRecordsPerRun: Math.min(250, Math.max(1, input.maxRecordsPerRun ?? 50)),
    maxFrequencyPerDay: Math.min(500, Math.max(1, input.maxFrequencyPerDay ?? 48)),
    approvedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + expiresInHours * 3_600_000).toISOString(),
    revoked: false,
    workflowSignature: computeWorkflowSignature(workflow),
  };

  // Note: reuse existing validated recovery memory & receipts automatically via portal memory & receipts table
  const recoveryPatterns = listRecoveryMemory(workflow.portal).length;
  const id = randomUUID();
  db.prepare(`
    INSERT INTO automations (
      id, name, workflow_id, workflow_revision, portal, profile_id, mode, status, timezone,
      interval_minutes, run_at, watch_folder, trigger_workflow_id, dataset_id, dataset_mode,
      operation_policy, mappings_json, approved_scope_json, max_runs, runs_completed,
      total_verified, total_failed, total_skipped, total_healed, consecutive_failures, max_retries,
      next_run_at, email_notify_to, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, 0, 1, ?, ?, ?, ?)
  `).run(
    id,
    input.name.trim().slice(0, 120),
    workflow.id,
    revision,
    workflow.portal,
    profile.id,
    input.mode,
    timezone,
    input.intervalMinutes ?? null,
    input.runAt ?? null,
    folderName ?? null,
    input.triggerWorkflowId ?? null,
    input.datasetId ?? null,
    input.datasetMode ?? "append",
    input.operationPolicy ?? "create_only",
    JSON.stringify(mappings),
    JSON.stringify(approvedScope),
    Math.min(500, Math.max(1, input.maxRuns ?? (input.mode === "once" ? 1 : 50))),
    nextRunAt ?? null,
    input.emailNotifyTo?.trim() || null,
    now.toISOString(),
    now.toISOString(),
  );

  emitEvent(
    "automation.created",
    `Enabled future automation "${input.name}" (${input.mode}, ${timezone}, ${recoveryPatterns} cached recovery patterns).`,
  );
  ensureSchedulerLoop();
  return getAutomation(id)!;
}

export async function updateAutomationConfig(
  id: string,
  patch: {
    name?: string;
    mode?: AutomationMode;
    timezone?: string;
    intervalMinutes?: number;
    runAt?: string;
    watchFolder?: string;
    datasetId?: string;
    datasetMode?: DatasetMode;
    operationPolicy?: OperationPolicy;
    maxRuns?: number;
    maxRecordsPerRun?: number;
    expiresInHours?: number;
    renewApproval?: boolean;
  },
): Promise<AutomationRecord> {
  const existing = getAutomation(id);
  if (!existing) throw new RequestError(404, "Automation was not found.");

  const nextTz = patch.timezone ? patch.timezone.trim() : existing.timezone;
  if (!isValidTimeZone(nextTz)) throw new RequestError(400, `Unsupported timezone "${nextTz}".`);

  const data = await readData();
  const workflow = data.workflows.find((w) => w.id === existing.workflowId);
  if (!workflow) throw new RequestError(404, "Linked workflow was not found.");

  let folderName = existing.watchFolder;
  if (patch.watchFolder !== undefined) {
    folderName = patch.watchFolder ? (await ensureWatchFolder(patch.watchFolder)).folderName : undefined;
  }

  const nextMode = patch.mode ?? existing.mode;
  const nextInterval = patch.intervalMinutes ?? existing.intervalMinutes;
  const nextRunAtInput = patch.runAt ?? existing.runAt;
  const recalculatedNext =
    patch.mode || patch.intervalMinutes || patch.runAt
      ? calculateNextRunAt({ mode: nextMode, intervalMinutes: nextInterval, runAt: nextRunAtInput, timezone: nextTz })
      : existing.nextRunAt;

  const scope = { ...existing.approvedScope };
  if (patch.maxRecordsPerRun) scope.maxRecordsPerRun = Math.min(250, Math.max(1, patch.maxRecordsPerRun));
  if (patch.operationPolicy) {
    scope.allowedOperations = patch.operationPolicy === "create_and_update" ? ["create", "update", "verify"] : ["create", "verify"];
  }
  if (patch.renewApproval) {
    const now = new Date();
    scope.revoked = false;
    scope.approvedAt = now.toISOString();
    scope.expiresAt = new Date(now.getTime() + (patch.expiresInHours ?? 168) * 3_600_000).toISOString();
    scope.workflowSignature = computeWorkflowSignature(workflow);
  }

  const db = getDb();
  db.prepare(`
    UPDATE automations
    SET name = ?, mode = ?, timezone = ?, interval_minutes = ?, run_at = ?, watch_folder = ?,
        dataset_id = ?, dataset_mode = ?, operation_policy = ?, max_runs = ?, next_run_at = ?,
        approved_scope_json = ?, status = CASE WHEN status = 'expired' AND ? = 1 THEN 'active' ELSE status END,
        last_error = CASE WHEN ? = 1 THEN NULL ELSE last_error END,
        updated_at = ?
    WHERE id = ?
  `).run(
    patch.name?.trim().slice(0, 120) || existing.name,
    nextMode,
    nextTz,
    nextInterval ?? null,
    nextRunAtInput ?? null,
    folderName ?? null,
    patch.datasetId !== undefined ? patch.datasetId : existing.datasetId ?? null,
    patch.datasetMode ?? existing.datasetMode,
    patch.operationPolicy ?? existing.operationPolicy,
    patch.maxRuns ? Math.min(500, Math.max(1, patch.maxRuns)) : existing.maxRuns,
    recalculatedNext ?? null,
    JSON.stringify(scope),
    patch.renewApproval ? 1 : 0,
    patch.renewApproval ? 1 : 0,
    new Date().toISOString(),
    id,
  );
  return getAutomation(id)!;
}

export async function controlAutomation(
  id: string,
  action: "enable" | "disable" | "pause" | "resume" | "cancel",
): Promise<AutomationRecord> {
  const existing = getAutomation(id);
  if (!existing) throw new RequestError(404, "Automation was not found.");
  const db = getDb();
  const now = new Date().toISOString();

  if (action === "pause" || action === "disable") {
    const scope = { ...existing.approvedScope, ...(action === "disable" ? { revoked: true } : {}) };
    db.prepare("UPDATE automations SET status = 'paused', approved_scope_json = ?, updated_at = ? WHERE id = ?")
      .run(JSON.stringify(scope), now, id);
    emitEvent("automation.paused", `Automation "${existing.name}" ${action === "disable" ? "disabled (revoked)" : "paused"}.`, { severity: "warn" });
    return getAutomation(id)!;
  }

  if (action === "cancel") {
    const scope = { ...existing.approvedScope, revoked: true };
    db.prepare("UPDATE automations SET status = 'cancelled', approved_scope_json = ?, next_run_at = NULL, updated_at = ? WHERE id = ?")
      .run(JSON.stringify(scope), now, id);
    return getAutomation(id)!;
  }

  // enable / resume
  if (new Date(existing.approvedScope.expiresAt).getTime() <= Date.now()) {
    throw new RequestError(409, "Approval window expired. Renew approval before resuming this automation.");
  }
  const scope = { ...existing.approvedScope, revoked: false };
  const nextRunAt =
    existing.nextRunAt && new Date(existing.nextRunAt).getTime() > Date.now()
      ? existing.nextRunAt
      : calculateNextRunAt({
          mode: existing.mode,
          intervalMinutes: existing.intervalMinutes,
          runAt: existing.runAt,
          timezone: existing.timezone,
        });
  db.prepare(`
    UPDATE automations
    SET status = 'active', approved_scope_json = ?, next_run_at = ?, last_error = NULL, consecutive_failures = 0, updated_at = ?
    WHERE id = ?
  `).run(JSON.stringify(scope), nextRunAt ?? null, now, id);
  return getAutomation(id)!;
}

export async function previewIncrementalDiff(workflow: Workflow, rows: Record<string, string>[], columns: string[]) {
  const portal = workflow.portal;
  const primary = portals[portal].primary;
  const validated = validateRows(workflow, rows, columns);
  const items: Array<{ primaryKey: string; status: "new" | "unchanged" | "updated"; existingReceiptId?: string }> = [];

  for (const row of validated.validRows) {
    const existing = await getExisting(portal, row);
    if (!existing) {
      items.push({ primaryKey: row[primary] ?? "", status: "new" });
    } else if (sameValues(existing.values, row)) {
      items.push({ primaryKey: row[primary] ?? "", status: "unchanged", existingReceiptId: existing.id });
    } else {
      items.push({ primaryKey: row[primary] ?? "", status: "updated", existingReceiptId: existing.id });
    }
  }

  return {
    total: validated.validRows.length,
    invalidRows: validated.invalidRows,
    newCount: items.filter((i) => i.status === "new").length,
    unchangedDuplicateCount: items.filter((i) => i.status === "unchanged").length,
    updatedCount: items.filter((i) => i.status === "updated").length,
    items,
  };
}

function pauseWithError(id: string, status: "paused" | "expired", reason: string) {
  const db = getDb();
  db.prepare("UPDATE automations SET status = ?, last_error = ?, updated_at = ? WHERE id = ?")
    .run(status, reason.slice(0, 220), new Date().toISOString(), id);
  emitEvent("automation.paused", reason, { severity: "warn" });
}

export async function executeAutomation(
  id: string,
  options?: { overrideDatasetId?: string; ignoreScheduleDue?: boolean },
): Promise<{ started: boolean; jobId?: string; skippedReason?: string; reportId?: string }> {
  ensureChronosHooks();
  const automation = getAutomation(id);
  if (!automation) throw new RequestError(404, "Automation was not found.");

  if (inFlight.has(id)) {
    return { started: false, skippedReason: "Concurrent execution prevented: job is already running." };
  }
  if (automation.status === "cancelled" || automation.status === "completed") {
    return { started: false, skippedReason: `Automation is ${automation.status}.` };
  }
  if (automation.approvedScope.revoked) {
    pauseWithError(id, "paused", "Automation approval has been revoked; operator review required.");
    throw new RequestError(403, "Automation approval has been revoked.");
  }
  if (new Date(automation.approvedScope.expiresAt).getTime() <= Date.now()) {
    pauseWithError(id, "expired", "Automation approval window expired; fresh operator approval required.");
    throw new RequestError(409, "Automation approval expired.");
  }

  const data = await readData();
  const workflow = data.workflows.find((w) => w.id === automation.workflowId);
  if (!workflow) {
    pauseWithError(id, "paused", "Linked workflow no longer exists; paused for operator review.");
    throw new RequestError(404, "Linked workflow was not found.");
  }

  // Detect workflow drift beyond minor mapping tweaks
  if (computeWorkflowSignature(workflow) !== automation.approvedScope.workflowSignature) {
    pauseWithError(id, "paused", "Workflow structure changed after approval; renewed operator approval required.");
    throw new RequestError(409, "Workflow changed significantly since approval.");
  }

  // Validate website permission profile
  const profiles = listProfiles();
  const profile = profiles.find((p) => p.id === automation.profileId) ?? profiles.find((p) => p.allowedPaths.includes(`/demo/${workflow.portal}`));
  if (!profile) {
    pauseWithError(id, "paused", "Approved website profile is missing or disabled.");
    throw new RequestError(403, "Approved website profile is unavailable.");
  }
  if (profile.origin !== new URL(automation.approvedScope.approvedWebsite).origin) {
    pauseWithError(id, "paused", "Website authorization origin mismatch.");
    throw new RequestError(403, "Website authorization origin mismatch.");
  }

  // Enforce daily execution frequency cap
  const db = getDb();
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const runsToday = (
    db
      .prepare("SELECT COUNT(*) AS n FROM automation_reports WHERE automation_id = ? AND created_at >= ?")
      .get(id, todayStart.toISOString()) as { n: number }
  ).n;
  if (runsToday >= automation.approvedScope.maxFrequencyPerDay) {
    pauseWithError(id, "paused", `Reached daily frequency ceiling (${automation.approvedScope.maxFrequencyPerDay} runs/day).`);
    throw new RequestError(429, "Daily execution frequency limit reached.");
  }

  // Detect files if watchFolder is active
  let chosenDatasetId = options?.overrideDatasetId;
  if (!chosenDatasetId && automation.watchFolder) {
    const scan = await scanAuthorizedFolder({
      automationId: automation.id,
      watchFolder: automation.watchFolder,
      workflow,
    });
    if (scan.detectedDatasets.length > 0) {
      chosenDatasetId = scan.detectedDatasets[scan.detectedDatasets.length - 1].id;
      if (automation.datasetMode === "replace") {
        db.prepare("UPDATE automations SET dataset_id = ?, updated_at = ? WHERE id = ?")
          .run(chosenDatasetId, new Date().toISOString(), id);
      }
    } else if (scan.quarantinedFiles.length > 0 && automation.mode === "dataset_watch") {
      pauseWithError(id, "paused", scan.quarantinedFiles[0].reason);
      return { started: false, skippedReason: scan.quarantinedFiles[0].reason };
    } else if (!options?.ignoreScheduleDue && automation.mode === "dataset_watch") {
      return { started: false, skippedReason: "No newly detected dataset files." };
    }
  }

  chosenDatasetId = chosenDatasetId || automation.datasetId;
  let datasetPayload: { columns: string[]; rows: Record<string, string>[] } | undefined;
  let sourceLabel = "template-default";

  if (chosenDatasetId) {
    const ds = db.prepare("SELECT filename, columns_json, rows_json FROM datasets WHERE id = ?").get(chosenDatasetId) as
      | { filename: string; columns_json: string; rows_json: string }
      | undefined;
    if (!ds) {
      pauseWithError(id, "paused", "Configured dataset was not found.");
      throw new RequestError(404, "Configured dataset was not found.");
    }
    const cols = JSON.parse(ds.columns_json) as string[];
    const rows = JSON.parse(ds.rows_json) as Record<string, string>[];
    if (rows.length > automation.approvedScope.maxRecordsPerRun) {
      pauseWithError(id, "paused", `Dataset has ${rows.length} rows, exceeding max approved batch size (${automation.approvedScope.maxRecordsPerRun}).`);
      throw new RequestError(400, "Dataset exceeds max approved records per execution.");
    }
    const check = validateRows(workflow, rows, cols);
    if (check.validRows.length === 0) {
      pauseWithError(id, "paused", "Dataset structure changed or contains zero valid rows for approved workflow.");
      throw new RequestError(400, "Dataset structure failed validation.");
    }
    datasetPayload = { columns: cols, rows };
    sourceLabel = ds.filename;
  }

  inFlight.add(id);
  try {
    const prepared = prepareRun(workflow, datasetPayload, {
      automationId: automation.id,
      sourceDataset: sourceLabel,
      operationPolicy: automation.operationPolicy,
    });
    const run = await startRun(prepared.id, false);
    db.prepare("UPDATE automations SET last_run_id = ?, last_error = NULL, updated_at = ? WHERE id = ?")
      .run(run.id, new Date().toISOString(), id);
    emitEvent("automation.triggered", `Triggered "${automation.name}" (${prepared.total} rows, ${automation.operationPolicy}).`, {
      jobId: run.id,
    });
    return { started: true, jobId: run.id };
  } catch (error) {
    inFlight.delete(id);
    const msg = error instanceof Error ? error.message : "Automation execution preparation failed.";
    if (!automation.approvedScope.revoked) pauseWithError(id, "paused", msg);
    throw error;
  }
}

async function handleRunTerminalOutcome(run: RunView) {
  if (!run.automationId) return;
  inFlight.delete(run.automationId);
  const automation = getAutomation(run.automationId);
  if (!automation) return;

  const db = getDb();
  const now = new Date();
  const healedCount = run.recoveries.filter((r) => r.result === "repaired").length;

  let nextStatus: AutomationStatus = automation.status;
  let nextRunAt = automation.nextRunAt;
  let nextCompleted = automation.runsCompleted;
  let nextFailures = automation.consecutiveFailures;
  let lastError: string | null = null;

  if (run.status === "completed" && run.failed === 0) {
    nextCompleted += 1;
    nextFailures = 0;
    const finishedAll = automation.mode === "once" || nextCompleted >= automation.maxRuns;
    if (finishedAll) {
      nextStatus = "completed";
      nextRunAt = undefined;
    } else {
      nextStatus = "active";
      nextRunAt = calculateNextRunAt({
        mode: automation.mode,
        intervalMinutes: automation.intervalMinutes,
        timezone: automation.timezone,
        from: now,
      });
    }
    emitEvent("automation.completed", `Automation "${automation.name}" completed run #${nextCompleted} (${run.verified} verified, ${run.skipped} skipped).`, {
      jobId: run.id,
    });
  } else if (run.status === "paused") {
    nextStatus = "paused";
    lastError = run.intervention?.reason || "Paused for human intervention; recovery or verification uncertain.";
    emitEvent("automation.paused", `Automation "${automation.name}" paused: ${lastError}`, { jobId: run.id, severity: "warn" });
  } else {
    nextFailures += 1;
    lastError = run.logs.findLast((l) => l.level === "error")?.message || `Execution ended with status ${run.status}.`;
    if (nextFailures >= automation.maxRetries || run.status === "interrupted") {
      nextStatus = "paused";
    }
    emitEvent("automation.paused", `Automation "${automation.name}" paused after failure: ${lastError}`, { jobId: run.id, severity: "warn" });
  }

  db.prepare(`
    UPDATE automations
    SET status = ?, runs_completed = ?, total_verified = total_verified + ?, total_failed = total_failed + ?,
        total_skipped = total_skipped + ?, total_healed = total_healed + ?, consecutive_failures = ?,
        last_run_at = ?, last_run_id = ?, next_run_at = ?, last_error = ?, updated_at = ?
    WHERE id = ?
  `).run(
    nextStatus,
    nextCompleted,
    run.verified,
    run.failed,
    run.skipped,
    healedCount,
    nextFailures,
    now.toISOString(),
    run.id,
    nextRunAt ?? null,
    lastError,
    now.toISOString(),
    automation.id,
  );

  generateExecutionReport({
    run,
    automationId: automation.id,
    nextRunAt,
    emailNotifyTo: automation.emailNotifyTo,
  });

  // Trigger downstream workflow_chain automations on clean completion
  if (run.status === "completed" && run.failed === 0) {
    const chained = db
      .prepare("SELECT id, name FROM automations WHERE status = 'active' AND mode = 'workflow_chain' AND trigger_workflow_id = ?")
      .all(run.workflowId) as Array<{ id: string; name: string }>;
    for (const downstream of chained) {
      emitEvent("workflow.chained", `Workflow completion chained into "${downstream.name}".`, { jobId: run.id });
      await executeAutomation(downstream.id).catch(() => {});
    }
  }
}

export async function tickChronos(): Promise<{ triggered: number; paused: number; detectedFiles: number; quarantinedFiles: number }> {
  ensureChronosHooks();
  if (chronosGlobal.intentOSChronosTickLock) {
    return { triggered: 0, paused: 0, detectedFiles: 0, quarantinedFiles: 0 };
  }
  chronosGlobal.intentOSChronosTickLock = true;
  let triggered = 0;
  let paused = 0;
  let detectedFiles = 0;
  let quarantinedFiles = 0;

  try {
    const now = Date.now();
    const active = listAutomations().filter((a) => a.status === "active");
    const data = await readData();

    for (const auto of active) {
      if (new Date(auto.approvedScope.expiresAt).getTime() <= now) {
        pauseWithError(auto.id, "expired", "Approval window expired during persistent check.");
        paused++;
        continue;
      }

      const wf = data.workflows.find((w) => w.id === auto.workflowId);
      if (!wf) continue;

      if (auto.mode === "dataset_watch" && auto.watchFolder) {
        const scan = await scanAuthorizedFolder({
          automationId: auto.id,
          watchFolder: auto.watchFolder,
          workflow: wf,
        });
        detectedFiles += scan.detectedDatasets.length;
        quarantinedFiles += scan.quarantinedFiles.length;
        if (scan.quarantinedFiles.length > 0 && scan.detectedDatasets.length === 0) {
          pauseWithError(auto.id, "paused", scan.quarantinedFiles[0].reason);
          paused++;
          continue;
        }
        for (const ds of scan.detectedDatasets) {
          try {
            const res = await executeAutomation(auto.id, { overrideDatasetId: ds.id, ignoreScheduleDue: true });
            if (res.started) triggered++;
          } catch {
            paused++;
          }
        }
        continue;
      }

      if (["once", "daily", "weekly", "monthly", "interval"].includes(auto.mode)) {
        if (!auto.nextRunAt || new Date(auto.nextRunAt).getTime() > now) continue;
        try {
          const res = await executeAutomation(auto.id);
          if (res.started) triggered++;
        } catch {
          paused++;
        }
      }
    }
  } finally {
    chronosGlobal.intentOSChronosTickLock = false;
  }

  return { triggered, paused, detectedFiles, quarantinedFiles };
}

export function getChronosArchitectureStatus() {
  return {
    localWorker: {
      mode: "persistent-local-process",
      activeInFlightAutomations: inFlight.size,
      schedulerIntervalMs: 30_000,
      timezoneDefault: "Asia/Kolkata",
      requiresActiveServer: true,
    },
    cloudRunnerArchitecture: {
      publicCloudExecutionEnabled: false,
      separatedPlaywrightWorkerReady: true,
      requiredBeforeCloudEnablement: [
        "Operator authentication (session / OAuth / signed tokens)",
        "Tenant workspace & SQLite/PostgreSQL storage isolation",
        "Encrypted KMS secret storage & per-tenant rate budgets",
      ],
      unauthenticatedLocalApiPubliclyExposed: false,
    },
  };
}

export function ensureChronosHooks() {
  if (!chronosGlobal.intentOSChronosTerminalHook) {
    chronosGlobal.intentOSChronosTerminalHook = registerRunTerminalListener(handleRunTerminalOutcome);
  }
}
