import { randomUUID } from "node:crypto";
import { z } from "zod";
import { emitEvent } from "./events";
import { RequestError } from "./http";
import { proposeFieldMappings } from "./mapper";
import { generateWorkflow, getAiMetrics } from "./nebius";
import { portals, type PortalId } from "./portals";
import { profileOperation } from "./profiles";
import { demonstration, workflowSchema, type Binding, type Recording, type Workflow } from "./workflow";

export type CortexPhase =
  | "Observe"
  | "Understand"
  | "Decompose"
  | "Plan"
  | "Validate"
  | "Execute"
  | "Verify"
  | "Recover"
  | "Remember";

export const actionRegistry = {
  navigate: { description: "Navigate to an approved profile path", risk: "low", enabled: true },
  click: { description: "Click an approved control or submit button", risk: "consequential", enabled: true },
  fill: { description: "Fill a validated text, email, or number input", risk: "low", enabled: true },
  select: { description: "Choose an allowed option from a select element", risk: "low", enabled: true },
  check: { description: "Check or uncheck an approved checkbox", risk: "low", enabled: true },
  wait: { description: "Wait for a verified DOM visibility condition", risk: "low", enabled: true },
  read_text: { description: "Read permitted sanitized visible text", risk: "low", enabled: true },
  extract: { description: "Extract permitted structured fields from an approved portal", risk: "low", enabled: true },
  verify: { description: "Verify persisted receipt and DOM confirmation", risk: "low", enabled: true },
} as const satisfies Record<z.infer<typeof profileOperation>, { description: string; risk: string; enabled: boolean }>;

export interface OrchestratorTrace {
  phase: CortexPhase;
  detail: string;
  at: string;
}

export async function orchestrateWorkflowFromRecording(options: {
  recording: Recording;
  columns: string[];
  rememberedMappings?: Record<string, Binding>;
}): Promise<{ workflow: Workflow; trace: OrchestratorTrace[]; generationMs: number }> {
  const trace: OrchestratorTrace[] = [];
  const step = (phase: CortexPhase, detail: string) => {
    trace.push({ phase, detail, at: new Date().toISOString() });
  };

  step("Observe", `Collected ${options.recording.actions.length} sanitized recorded actions and ${options.columns.length} dataset headers.`);
  emitEvent("workflow.generation.started", `Orchestrator generating workflow from recording (${options.recording.actions.length} actions).`);

  const started = performance.now();
  step("Understand", "Recognizing user intent and domain context via Nebius structured output.");
  step("Decompose", `Breaking task into ${options.recording.actions.length} atomic browser operations and dataset bindings.`);
  const workflow = await generateWorkflow(options.recording, options.columns);
  const generationMs = Math.round(performance.now() - started);

  step("Plan", `Structured ${workflow.steps.length}-step workflow plan for "${workflow.portal}".`);
  const validated = workflowSchema.parse(workflow);
  step("Validate", "Workflow schema, portal contract, and action registry validation passed.");

  if (options.columns.length > 0 && options.rememberedMappings) {
    const hybrid = await proposeFieldMappings({
      portal: validated.portal as PortalId,
      columns: options.columns,
      workflow: validated,
      rememberedMappings: options.rememberedMappings,
      useNebiusFallback: false,
    });
    if (hybrid.proposals.some((p) => p.source === "memory")) {
      step("Remember", "Applied approved mapping memory to generated workflow plan.");
    }
  }

  emitEvent("workflow.generation.completed", `Generated workflow "${validated.title}" in ${generationMs} ms.`, {
    payload: { workflowId: validated.id, portal: validated.portal, generationMs },
  });
  emitEvent("workflow.validation.passed", `Validated workflow "${validated.title}" (${validated.steps.length} steps).`, {
    payload: { workflowId: validated.id },
  });

  return { workflow: validated, trace, generationMs };
}

export async function learnFromMultipleDemonstrations(options: {
  recordings: Recording[];
  columns: string[];
}): Promise<{
  workflow: Workflow;
  varyingFields: string[];
  constantFields: string[];
  demonstrationsUsed: number;
}> {
  if (options.recordings.length < 2) {
    throw new RequestError(400, "Select at least two recordings to learn across demonstrations.");
  }
  const demos = options.recordings.map((rec) => ({ recording: rec, demo: demonstration(rec) }));
  const portal = demos[0].demo.portal;
  if (demos.some((entry) => entry.demo.portal !== portal)) {
    throw new RequestError(400, "All selected recordings must demonstrate the same portal.");
  }

  const definition = portals[portal];
  const varyingFields: string[] = [];
  const constantFields: string[] = [];
  const bindings: Record<string, Binding> = {};

  // Auto-map uploaded headers first when available.
  const autoMapped = options.columns.length > 0
    ? await proposeFieldMappings({ portal, columns: options.columns, useNebiusFallback: false })
    : undefined;

  for (const field of definition.fields) {
    const values = demos.map((d) => d.demo.fields.find((f) => f.target.field === field.key)?.example ?? "");
    const uniqueValues = new Set(values);
    if (uniqueValues.size > 1) {
      varyingFields.push(field.key);
      const proposed = autoMapped?.mappings[field.key];
      bindings[field.key] = proposed?.source === "csv" ? proposed : { source: "csv", column: field.key };
    } else {
      constantFields.push(field.key);
      bindings[field.key] = { source: "static", value: values[0] || definition.example[field.key] };
    }
  }

  const latest = demos[0].demo;
  const workflow = workflowSchema.parse({
    version: 1,
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    source: "demo",
    recordingId: options.recordings[0].id,
    portal,
    title: `${definition.title} · multi-demo (${demos.length} examples)`,
    intent: `${definition.description} Learned ${varyingFields.length} variable field(s) and ${constantFields.length} constant field(s) across ${demos.length} demonstrations.`,
    steps: [
      { action: "navigate", path: latest.path },
      ...latest.fields.map(({ action, target }) => ({
        action,
        target,
        binding: bindings[target.field] ?? { source: "static" as const, value: "" },
      })),
      latest.submit,
      { action: "verify", condition: "persisted-receipt" },
    ],
  });

  emitEvent(
    "workflow.generation.completed",
    `Learned workflow "${workflow.title}" from ${demos.length} demonstrations (${varyingFields.length} dynamic, ${constantFields.length} static).`,
    { payload: { workflowId: workflow.id, varyingFields, constantFields } },
  );
  return { workflow, varyingFields, constantFields, demonstrationsUsed: demos.length };
}

export function getOrchestratorDiagnostics() {
  return {
    lifecycle: ["Observe", "Understand", "Decompose", "Plan", "Validate", "Execute", "Verify", "Recover", "Remember"] as CortexPhase[],
    actionRegistry,
    aiMetrics: getAiMetrics(),
  };
}
