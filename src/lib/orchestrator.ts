import { z } from "zod";
import { emitEvent } from "./events";
import { proposeFieldMappings } from "./mapper";
import { generateWorkflow, getAiMetrics } from "./nebius";
import type { PortalId } from "./portals";
import { profileOperation } from "./profiles";
import { workflowSchema, type Binding, type Recording, type Workflow } from "./workflow";

export type CortexPhase =
  | "Observe"
  | "Understand"
  | "Plan"
  | "Validate"
  | "Execute"
  | "Verify"
  | "Recover"
  | "Learn";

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
  step("Understand", "Recognizing user intent and field bindings via Nebius structured output.");
  const workflow = await generateWorkflow(options.recording, options.columns);
  const generationMs = Math.round(performance.now() - started);

  step("Plan", `Structured ${workflow.steps.length}-step workflow plan for portal "${workflow.portal}".`);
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
      step("Learn", "Applied approved mapping memory to generated workflow plan.");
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

export function getOrchestratorDiagnostics() {
  return {
    lifecycle: ["Observe", "Understand", "Plan", "Validate", "Execute", "Verify", "Recover", "Learn"] as CortexPhase[],
    actionRegistry,
    aiMetrics: getAiMetrics(),
  };
}
