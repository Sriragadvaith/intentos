import { randomUUID } from "node:crypto";
import { publicShowcase, showcaseUnavailable } from "@/lib/public-showcase";
import { z } from "zod";
import {
  controlAutomation,
  enableFutureAutomation,
  executeAutomation,
  getChronosArchitectureStatus,
  listAutomations,
  previewIncrementalDiff,
  tickChronos,
  updateAutomationConfig,
} from "@/lib/chronos";
import { parseCsv, parseDataset, toSafeCsv, validateRows } from "@/lib/datasets";
import { backupSqliteDatabase, getDatabaseStats, getDb, getOperationalAnalytics } from "@/lib/db";
import { emitEvent, listRecentAuditEvents } from "@/lib/events";
import { listWatchedFiles, scanAuthorizedFolder, writeDatasetFileToWatchFolder } from "@/lib/folder-watcher";
import { allowRead, errorResponse, localJson, RequestError } from "@/lib/http";
import { proposeFieldMappings } from "@/lib/mapper";
import {
  compareWorkflowVersions,
  getApprovedMapping,
  listRecoveryMemory,
  listWorkflowVersions,
  restoreWorkflowVersion,
  saveApprovedMapping,
} from "@/lib/memory";
import { checkNebius, hasNebiusKey, hasPlaceholderKey, modelName } from "@/lib/nebius";
import { getOrchestratorDiagnostics, learnFromMultipleDemonstrations, orchestrateWorkflowFromRecording } from "@/lib/orchestrator";
import { planFromInstruction } from "@/lib/planner";
import { portalId } from "@/lib/portals";
import { listProfiles, registerWebsiteProfile } from "@/lib/profiles";
import { listAutomationReports, listNotifications, markNotificationsRead } from "@/lib/reports";
import { cancelRun, prepareRun, runHistory, startRun } from "@/lib/runs";
import { cancelSchedule, createSchedule, listSchedules, tickDueSchedules } from "@/lib/scheduler";
import { readData, updateData } from "@/lib/store";
import { instantiateTemplate, workflowTemplates } from "@/lib/templates";
import { bindingSchema, csvColumn, demoWorkflow, isInputStep, recordingImport, targetId, workflowSchema } from "@/lib/workflow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const command = z.discriminatedUnion("operation", [
  z.strictObject({ operation: z.literal("import-recording"), recording: recordingImport }),
  z.strictObject({ operation: z.literal("parse-csv"), csv: z.string().max(250_000) }),
  z.strictObject({
    operation: z.literal("parse-dataset"),
    filename: z.string().trim().min(1).max(160),
    csv: z.string().max(250_000).optional(),
    base64: z.string().max(2_800_000).optional(),
    sheet: z.string().max(80).optional(),
  }),
  z.strictObject({
    operation: z.literal("validate-dataset"),
    workflowId: z.uuid(),
    datasetId: z.uuid(),
  }),
  z.strictObject({
    operation: z.literal("auto-map"),
    portal: portalId,
    columns: z.array(csvColumn).max(32),
    workflowId: z.uuid().optional(),
  }),
  z.strictObject({ operation: z.literal("generate"), recordingId: z.uuid(), columns: z.array(csvColumn).max(32) }),
  z.strictObject({ operation: z.literal("generate-multi"), recordingIds: z.array(z.uuid()).min(2).max(10), columns: z.array(csvColumn).max(32).optional() }),
  z.strictObject({ operation: z.literal("demo-workflow"), portal: portalId }),
  z.strictObject({ operation: z.literal("load-template"), templateId: z.string().min(2).max(64) }),
  z.strictObject({
    operation: z.literal("save-mapping"),
    workflowId: z.uuid(),
    mappings: z.record(targetId, bindingSchema),
    columns: z.array(csvColumn).max(32).optional(),
  }),
  z.strictObject({ operation: z.literal("workflow-versions"), workflowId: z.uuid() }),
  z.strictObject({ operation: z.literal("compare-versions"), workflowId: z.uuid(), fromRevision: z.number().int().min(1), toRevision: z.number().int().min(1) }),
  z.strictObject({ operation: z.literal("restore-version"), workflowId: z.uuid(), revision: z.number().int().min(1) }),
  z.strictObject({
    operation: z.literal("plan-nl"),
    instruction: z.string().trim().min(3).max(400),
    columns: z.array(csvColumn).max(32).optional(),
    saveWorkflow: z.boolean().optional(),
  }),
  z.strictObject({
    operation: z.literal("register-profile"),
    name: z.string().trim().min(2).max(80),
    origin: z.string().url(),
    allowedPaths: z.array(z.string().startsWith("/").max(120)).min(1).max(12),
    authRequired: z.boolean().optional(),
    maxRows: z.number().int().min(1).max(250).optional(),
    userConsent: z.boolean(),
  }),
  z.strictObject({
    operation: z.literal("create-schedule"),
    workflowId: z.uuid(),
    datasetId: z.uuid().optional(),
    name: z.string().trim().min(2).max(100),
    scheduleType: z.enum(["once", "recurring"]),
    intervalMinutes: z.number().int().min(1).max(10_080).optional(),
    runAt: z.string().max(64).optional(),
    timezone: z.string().max(64).optional(),
    maxRuns: z.number().int().min(1).max(20).optional(),
    approved: z.boolean(),
  }),
  z.strictObject({ operation: z.literal("cancel-schedule"), id: z.uuid() }),
  z.strictObject({ operation: z.literal("tick-schedules") }),
  z.strictObject({ operation: z.literal("backup-db") }),
  z.strictObject({ operation: z.literal("check-nebius") }),
  z.strictObject({
    operation: z.literal("prepare-run"),
    workflowId: z.uuid(),
    csv: z.string().max(250_000).optional(),
    datasetId: z.uuid().optional(),
  }),
  z.strictObject({ operation: z.literal("approve-run"), id: z.uuid(), approved: z.literal(true) }),
  z.strictObject({ operation: z.literal("resume-run"), id: z.uuid(), approved: z.literal(true), replacementId: targetId.optional() }),
  z.strictObject({ operation: z.literal("cancel-run"), id: z.uuid() }),
  z.strictObject({
    operation: z.literal("enable-future-automation"),
    name: z.string().trim().min(2).max(120),
    workflowId: z.uuid(),
    mode: z.enum(["manual", "once", "daily", "weekly", "monthly", "interval", "dataset_watch", "workflow_chain"]),
    timezone: z.string().max(64).optional(),
    intervalMinutes: z.number().min(0.02).max(43_200).optional(),
    runAt: z.string().max(64).optional(),
    watchFolder: z.string().max(64).optional(),
    triggerWorkflowId: z.uuid().optional(),
    datasetId: z.uuid().optional(),
    datasetMode: z.enum(["append", "replace"]).optional(),
    operationPolicy: z.enum(["create_only", "create_and_update"]).optional(),
    maxRuns: z.number().int().min(1).max(500).optional(),
    maxRecordsPerRun: z.number().int().min(1).max(250).optional(),
    maxFrequencyPerDay: z.number().int().min(1).max(500).optional(),
    expiresInHours: z.number().min(0.0001).max(8_760).optional(),
    emailNotifyTo: z.string().max(120).optional(),
    approved: z.boolean(),
  }),
  z.strictObject({
    operation: z.literal("update-automation"),
    id: z.uuid(),
    name: z.string().trim().min(2).max(120).optional(),
    mode: z.enum(["manual", "once", "daily", "weekly", "monthly", "interval", "dataset_watch", "workflow_chain"]).optional(),
    timezone: z.string().max(64).optional(),
    intervalMinutes: z.number().min(0.02).max(43_200).optional(),
    runAt: z.string().max(64).optional(),
    watchFolder: z.string().max(64).optional(),
    datasetId: z.uuid().optional(),
    datasetMode: z.enum(["append", "replace"]).optional(),
    operationPolicy: z.enum(["create_only", "create_and_update"]).optional(),
    maxRuns: z.number().int().min(1).max(500).optional(),
    maxRecordsPerRun: z.number().int().min(1).max(250).optional(),
    expiresInHours: z.number().min(0.0001).max(8_760).optional(),
    renewApproval: z.boolean().optional(),
  }),
  z.strictObject({
    operation: z.literal("automation-action"),
    id: z.uuid(),
    action: z.enum(["enable", "disable", "pause", "resume", "cancel", "run-now"]),
    datasetId: z.uuid().optional(),
  }),
  z.strictObject({ operation: z.literal("preview-incremental"), workflowId: z.uuid(), datasetId: z.uuid() }),
  z.strictObject({
    operation: z.literal("add-watch-file"),
    folderName: z.string().max(64).optional(),
    filename: z.string().trim().min(1).max(160),
    csv: z.string().max(250_000).optional(),
    base64: z.string().max(2_800_000).optional(),
  }),
  z.strictObject({ operation: z.literal("scan-watch-folder"), automationId: z.uuid() }),
  z.strictObject({ operation: z.literal("tick-chronos") }),
  z.strictObject({ operation: z.literal("mark-notifications-read") }),
]);

function listSavedDatasets() {
  try {
    const db = getDb();
    const rows = db.prepare(`
      SELECT id, filename, format, selected_sheet, sheets_json, columns_json, row_count, rows_json, created_at
      FROM datasets ORDER BY created_at DESC LIMIT 20
    `).all() as Array<{
      id: string; filename: string; format: string; selected_sheet: string;
      sheets_json: string; columns_json: string; row_count: number; rows_json: string; created_at: string;
    }>;
    return rows.map((row) => {
      const parsedRows = JSON.parse(row.rows_json) as Record<string, string>[];
      return {
        id: row.id,
        filename: row.filename,
        format: row.format,
        selectedSheet: row.selected_sheet,
        sheets: JSON.parse(row.sheets_json) as string[],
        columns: JSON.parse(row.columns_json) as string[],
        rowCount: row.row_count,
        previewRows: parsedRows.slice(0, 15),
        createdAt: row.created_at,
      };
    });
  } catch {
    return [];
  }
}

export async function GET(request: Request) {
  if (publicShowcase()) return showcaseUnavailable();
  try {
    allowRead(request);
    const { recordings, workflows, runs } = await readData();
    return Response.json({
      recordings,
      workflows,
      runs: runHistory(runs),
      nebius: { configured: hasNebiusKey(), placeholder: hasPlaceholderKey(), model: modelName() },
      datasets: listSavedDatasets(),
      profiles: listProfiles(),
      recoveryMemory: listRecoveryMemory(),
      schedules: listSchedules(),
      auditEvents: listRecentAuditEvents(30),
      db: getDatabaseStats(),
      analytics: getOperationalAnalytics(),
      orchestrator: getOrchestratorDiagnostics(),
      templates: workflowTemplates,
      automations: listAutomations(),
      automationReports: listAutomationReports(),
      automationNotifications: listNotifications(),
      watchedFiles: listWatchedFiles(),
      workerArchitecture: getChronosArchitectureStatus(),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  if (publicShowcase()) return showcaseUnavailable();
  try {
    const input = command.parse(await localJson(request));
    switch (input.operation) {
      case "import-recording": {
        const recording = { ...input.recording, id: randomUUID(), createdAt: new Date().toISOString() };
        await updateData((data) => { data.recordings.unshift(recording); });
        emitEvent("recording.imported", `Imported recording with ${recording.actions.length} actions.`);
        return Response.json(recording, { status: 201 });
      }
      case "parse-csv": {
        const { columns, rows } = parseCsv(input.csv);
        return Response.json({ columns, rowCount: rows.length });
      }
      case "parse-dataset": {
        const parsed = await parseDataset(input);
        const id = randomUUID();
        const now = new Date().toISOString();
        const db = getDb();
        db.prepare(`
          INSERT INTO datasets (id, filename, format, selected_sheet, sheets_json, columns_json, row_count, rows_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          id,
          parsed.filename,
          parsed.format,
          parsed.selectedSheet,
          JSON.stringify(parsed.sheets),
          JSON.stringify(parsed.columns),
          parsed.rowCount,
          JSON.stringify(parsed.rows),
          now,
        );
        emitEvent("dataset.validated", `Validated ${parsed.format.toUpperCase()} dataset "${parsed.filename}" (${parsed.rowCount} rows, sheet "${parsed.selectedSheet}").`);
        return Response.json({ ...parsed, id, safeCsv: toSafeCsv(parsed.columns, parsed.rows) }, { status: 201 });
      }
      case "validate-dataset": {
        const workflow = (await readData()).workflows.find(({ id }) => id === input.workflowId);
        if (!workflow) throw new RequestError(404, "Workflow was not found.");
        const ds = getDb().prepare("SELECT columns_json, rows_json FROM datasets WHERE id = ?").get(input.datasetId) as
          | { columns_json: string; rows_json: string }
          | undefined;
        if (!ds) throw new RequestError(404, "Dataset was not found.");
        const columns = JSON.parse(ds.columns_json) as string[];
        const rows = JSON.parse(ds.rows_json) as Record<string, string>[];
        const report = validateRows(workflow, rows, columns);
        return Response.json({
          validCount: report.validRows.length,
          invalidRows: report.invalidRows,
          duplicates: report.duplicates,
          safeCsv: toSafeCsv(columns, rows),
        });
      }
      case "auto-map": {
        const workflows = (await readData()).workflows;
        const workflow = input.workflowId ? workflows.find((w) => w.id === input.workflowId) : undefined;
        const remembered = getApprovedMapping(input.portal, input.columns);
        const result = await proposeFieldMappings({
          portal: input.portal,
          columns: input.columns,
          workflow,
          rememberedMappings: remembered,
        });
        emitEvent("mapping.proposed", `Proposed mappings for ${input.portal} (${result.proposals.length} fields).`);
        return Response.json(result);
      }
      case "generate": {
        const recording = (await readData()).recordings.find(({ id }) => id === input.recordingId);
        if (!recording) throw new RequestError(404, "Recording was not found.");
        const { workflow } = await orchestrateWorkflowFromRecording({
          recording,
          columns: [...new Set(input.columns)],
        });
        await updateData((data) => { data.workflows.unshift(workflow); });
        return Response.json(workflow, { status: 201 });
      }
      case "generate-multi": {
        const allRecordings = (await readData()).recordings;
        const selected = input.recordingIds.map((id) => allRecordings.find((r) => r.id === id)).filter((r): r is NonNullable<typeof r> => Boolean(r));
        if (selected.length < 2) throw new RequestError(404, "Select at least two saved recordings.");
        const learned = await learnFromMultipleDemonstrations({
          recordings: selected,
          columns: [...new Set(input.columns ?? [])],
        });
        await updateData((data) => { data.workflows.unshift(learned.workflow); });
        return Response.json(learned, { status: 201 });
      }
      case "demo-workflow": {
        const workflow = demoWorkflow(input.portal);
        await updateData((data) => { data.workflows.unshift(workflow); });
        return Response.json(workflow, { status: 201 });
      }
      case "load-template": {
        const workflow = instantiateTemplate(input.templateId);
        await updateData((data) => { data.workflows.unshift(workflow); });
        return Response.json(workflow, { status: 201 });
      }
      case "save-mapping": {
        const workflow = await updateData((data) => {
          const index = data.workflows.findIndex(({ id }) => id === input.workflowId);
          if (index < 0) throw new RequestError(404, "Workflow was not found.");
          const existing = data.workflows[index];
          if (Object.keys(input.mappings).length !== existing.steps.filter(isInputStep).length
            || existing.steps.filter(isInputStep).some(({ target }) => !Object.hasOwn(input.mappings, target.field))) {
            throw new RequestError(400, "Provide one binding for every workflow field.");
          }
          const result = workflowSchema.parse({
            ...existing,
            steps: existing.steps.map((step) => isInputStep(step) ? { ...step, binding: input.mappings[step.target.field] } : step),
          });
          data.workflows[index] = result;
          return result;
        });
        const cols = input.columns?.length
          ? input.columns
          : Object.values(input.mappings).flatMap((b) => (b.source === "csv" ? [b.column] : []));
        if (cols.length > 0) saveApprovedMapping(workflow.portal, cols, input.mappings);
        return Response.json(workflow);
      }
      case "workflow-versions": {
        return Response.json({ versions: listWorkflowVersions(input.workflowId) });
      }
      case "compare-versions": {
        const diff = compareWorkflowVersions(input.workflowId, input.fromRevision, input.toRevision);
        if (!diff) throw new RequestError(404, "Workflow revisions were not found.");
        return Response.json(diff);
      }
      case "restore-version": {
        const restored = restoreWorkflowVersion(input.workflowId, input.revision);
        if (!restored) throw new RequestError(404, "Workflow revision was not found.");
        await updateData((data) => {
          const idx = data.workflows.findIndex((w) => w.id === restored.id);
          if (idx >= 0) data.workflows[idx] = restored;
        });
        return Response.json(restored);
      }
      case "plan-nl": {
        const plan = await planFromInstruction({ instruction: input.instruction, columns: input.columns });
        if (input.saveWorkflow && plan.supported && plan.workflow) {
          await updateData((data) => { data.workflows.unshift(plan.workflow!); });
        }
        return Response.json(plan);
      }
      case "register-profile": {
        const profile = await registerWebsiteProfile(input);
        return Response.json(profile, { status: 201 });
      }
      case "create-schedule": {
        const schedule = await createSchedule(input);
        return Response.json(schedule, { status: 201 });
      }
      case "cancel-schedule": {
        return Response.json(cancelSchedule(input.id));
      }
      case "tick-schedules": {
        return Response.json(await tickDueSchedules());
      }
      case "backup-db": {
        const backupPath = backupSqliteDatabase("user");
        return Response.json({ ok: true, filename: backupPath.split(/[\\/]/).pop() });
      }
      case "check-nebius": return Response.json(await checkNebius());
      case "prepare-run": {
        const workflow = (await readData()).workflows.find(({ id }) => id === input.workflowId);
        if (!workflow) throw new RequestError(404, "Workflow was not found.");
        let datasetPayload: { columns: string[]; rows: Record<string, string>[] } | undefined;
        if (input.datasetId) {
          const ds = getDb().prepare("SELECT columns_json, rows_json FROM datasets WHERE id = ?").get(input.datasetId) as
            | { columns_json: string; rows_json: string }
            | undefined;
          if (!ds) throw new RequestError(404, "Dataset was not found.");
          datasetPayload = { columns: JSON.parse(ds.columns_json), rows: JSON.parse(ds.rows_json) };
        }
        return Response.json(prepareRun(workflow, datasetPayload ?? input.csv), { status: 201 });
      }
      case "approve-run": return Response.json(await startRun(input.id, false), { status: 202 });
      case "resume-run": return Response.json(await startRun(input.id, true, input.replacementId), { status: 202 });
      case "cancel-run": await cancelRun(input.id); return Response.json({ cancelled: true });
      case "enable-future-automation": {
        const created = await enableFutureAutomation(input);
        return Response.json(created, { status: 201 });
      }
      case "update-automation": {
        const { id, ...patch } = input;
        return Response.json(await updateAutomationConfig(id, patch));
      }
      case "automation-action": {
        if (input.action === "run-now") {
          return Response.json(await executeAutomation(input.id, { overrideDatasetId: input.datasetId, ignoreScheduleDue: true }), { status: 202 });
        }
        return Response.json(await controlAutomation(input.id, input.action));
      }
      case "preview-incremental": {
        const workflow = (await readData()).workflows.find((w) => w.id === input.workflowId);
        if (!workflow) throw new RequestError(404, "Workflow was not found.");
        const ds = getDb().prepare("SELECT columns_json, rows_json FROM datasets WHERE id = ?").get(input.datasetId) as
          | { columns_json: string; rows_json: string }
          | undefined;
        if (!ds) throw new RequestError(404, "Dataset was not found.");
        return Response.json(await previewIncrementalDiff(workflow, JSON.parse(ds.rows_json), JSON.parse(ds.columns_json)));
      }
      case "add-watch-file": {
        const content = input.base64 ? Buffer.from(input.base64, "base64") : (input.csv ?? "");
        if (!content || content.length === 0) throw new RequestError(400, "Provide file content to drop into watch folder.");
        const written = await writeDatasetFileToWatchFolder({
          folderName: input.folderName,
          filename: input.filename,
          content,
        });
        return Response.json(written, { status: 201 });
      }
      case "scan-watch-folder": {
        const auto = listAutomations().find((a) => a.id === input.automationId);
        if (!auto) throw new RequestError(404, "Automation was not found.");
        const workflow = (await readData()).workflows.find((w) => w.id === auto.workflowId);
        if (!workflow) throw new RequestError(404, "Linked workflow was not found.");
        return Response.json(await scanAuthorizedFolder({ automationId: auto.id, watchFolder: auto.watchFolder, workflow }));
      }
      case "tick-chronos": return Response.json(await tickChronos());
      case "mark-notifications-read": return Response.json({ updated: markNotificationsRead() });
    }
  } catch (error) {
    return errorResponse(error);
  }
}
