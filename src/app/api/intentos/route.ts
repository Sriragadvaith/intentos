import { randomUUID } from "node:crypto";
import { z } from "zod";
import { parseCsv } from "@/lib/csv";
import { allowRead, errorResponse, localJson, RequestError } from "@/lib/http";
import { checkNebius, generateWorkflow, hasNebiusKey, hasPlaceholderKey, modelName } from "@/lib/nebius";
import { portalId } from "@/lib/portals";
import { cancelRun, prepareRun, runHistory, startRun } from "@/lib/runs";
import { readData, updateData } from "@/lib/store";
import { bindingSchema, csvColumn, demoWorkflow, isInputStep, recordingImport, targetId, workflowSchema } from "@/lib/workflow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const command = z.discriminatedUnion("operation", [
  z.strictObject({ operation: z.literal("import-recording"), recording: recordingImport }),
  z.strictObject({ operation: z.literal("parse-csv"), csv: z.string().max(250_000) }),
  z.strictObject({ operation: z.literal("generate"), recordingId: z.uuid(), columns: z.array(csvColumn).max(32) }),
  z.strictObject({ operation: z.literal("demo-workflow"), portal: portalId }),
  z.strictObject({ operation: z.literal("save-mapping"), workflowId: z.uuid(), mappings: z.record(targetId, bindingSchema) }),
  z.strictObject({ operation: z.literal("check-nebius") }),
  z.strictObject({ operation: z.literal("prepare-run"), workflowId: z.uuid(), csv: z.string().max(250_000).optional() }),
  z.strictObject({ operation: z.literal("approve-run"), id: z.uuid(), approved: z.literal(true) }),
  z.strictObject({ operation: z.literal("resume-run"), id: z.uuid(), approved: z.literal(true), replacementId: targetId.optional() }),
  z.strictObject({ operation: z.literal("cancel-run"), id: z.uuid() }),
]);

export async function GET(request: Request) {
  try {
    allowRead(request);
    const { recordings, workflows, runs } = await readData();
    return Response.json({
      recordings, workflows, runs: runHistory(runs),
      nebius: { configured: hasNebiusKey(), placeholder: hasPlaceholderKey(), model: modelName() },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const input = command.parse(await localJson(request));
    switch (input.operation) {
      case "import-recording": {
        const recording = { ...input.recording, id: randomUUID(), createdAt: new Date().toISOString() };
        await updateData((data) => { data.recordings.unshift(recording); });
        return Response.json(recording, { status: 201 });
      }
      case "parse-csv": {
        const { columns, rows } = parseCsv(input.csv);
        return Response.json({ columns, rowCount: rows.length });
      }
      case "generate": {
        const recording = (await readData()).recordings.find(({ id }) => id === input.recordingId);
        if (!recording) throw new RequestError(404, "Recording was not found.");
        const workflow = await generateWorkflow(recording, [...new Set(input.columns)]);
        await updateData((data) => { data.workflows.unshift(workflow); });
        return Response.json(workflow, { status: 201 });
      }
      case "demo-workflow": {
        const workflow = demoWorkflow(input.portal);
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
        return Response.json(workflow);
      }
      case "check-nebius": return Response.json(await checkNebius());
      case "prepare-run": {
        const workflow = (await readData()).workflows.find(({ id }) => id === input.workflowId);
        if (!workflow) throw new RequestError(404, "Workflow was not found.");
        return Response.json(prepareRun(workflow, input.csv), { status: 201 });
      }
      case "approve-run": return Response.json(await startRun(input.id, false), { status: 202 });
      case "resume-run": return Response.json(await startRun(input.id, true, input.replacementId), { status: 202 });
      case "cancel-run": await cancelRun(input.id); return Response.json({ cancelled: true });
    }
  } catch (error) {
    return errorResponse(error);
  }
}
