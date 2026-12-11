import { randomUUID } from "node:crypto";
import { z } from "zod";
import { RequestError } from "./http";
import { demoPortalIds, elementId, portalId, portalPath, portals, type PortalId } from "./portals";
import { hasSecretDescriptor, looksLikeSecret, safeId, safeText } from "./privacy";

const descriptiveText = z.string().trim().min(1).max(120).refine((s) => safeText(s) === s, "Unsupported metadata");
const capturedValue = z.string().max(300).refine((s) => !looksLikeSecret(s), "Potential secret");
export const targetId = z.string().regex(safeId).refine((s) => !hasSecretDescriptor(s) && !looksLikeSecret(s), "Sensitive target");
export const csvColumn = descriptiveText.refine((s) => !hasSecretDescriptor(s) && !["__proto__", "constructor", "prototype"].includes(s), "Unsupported column name");
const portalRoute = z.enum(demoPortalIds.map((id) => `/demo/${id}`) as [`/demo/${PortalId}`, ...`/demo/${PortalId}`[]]);

const target = z.strictObject({
  id: targetId,
  name: descriptiveText.refine((s) => !hasSecretDescriptor(s), "Sensitive element"),
  field: targetId,
  tag: z.enum(["input", "select", "textarea", "button"]),
  type: z.enum(["text", "email", "number", "date", "textarea", "select", "checkbox", "submit"]),
  label: descriptiveText.refine((s) => !hasSecretDescriptor(s), "Sensitive element").optional(),
  role: z.enum(["textbox", "spinbutton", "combobox", "checkbox", "button"]).optional(),
});

const recordedAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("navigate"), path: portalRoute }),
  z.strictObject({ action: z.literal("click"), target }),
  z.strictObject({ action: z.literal("type"), target, value: capturedValue }),
  z.strictObject({ action: z.literal("select"), target, value: capturedValue }),
  z.strictObject({ action: z.literal("check"), target, value: z.enum(["true", "false"]) }),
]);

export const recordingImport = z.strictObject({ version: z.literal(1), actions: z.array(recordedAction).min(1).max(250) });
export type Recording = z.infer<typeof recordingImport> & { id: string; createdAt: string };

export const transformSchema = z.enum(["none", "trim", "upper", "lower", "date-iso"]);
export const variableSchema = z.enum(["today", "timestamp", "row_index"]);
export const bindingSchema = z.discriminatedUnion("source", [
  z.strictObject({
    source: z.literal("csv"),
    column: csvColumn,
    transform: transformSchema.optional(),
    defaultValue: capturedValue.optional(),
  }),
  z.strictObject({
    source: z.literal("static"),
    value: capturedValue,
    transform: transformSchema.optional(),
  }),
  z.strictObject({
    source: z.literal("variable"),
    name: variableSchema,
  }),
]);
export type Binding = z.infer<typeof bindingSchema>;

const workflowStep = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("navigate"), path: portalRoute }),
  z.strictObject({ action: z.enum(["type", "select", "check"]), target, binding: bindingSchema }),
  z.strictObject({ action: z.literal("click"), target }),
  z.strictObject({ action: z.literal("verify"), condition: z.literal("persisted-receipt") }),
]);

function expectedTagAndType(fieldType: string): { action: "type" | "select" | "check"; tag: "input" | "select" | "textarea" } {
  if (fieldType === "select") return { action: "select", tag: "select" };
  if (fieldType === "checkbox") return { action: "check", tag: "input" };
  if (fieldType === "textarea") return { action: "type", tag: "textarea" };
  return { action: "type", tag: "input" };
}

export const workflowSchema = z.strictObject({
  version: z.literal(1),
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  source: z.enum(["nebius", "demo"]),
  recordingId: z.uuid().optional(),
  portal: portalId,
  title: descriptiveText,
  intent: z.string().trim().min(1).max(300).refine((s) => !looksLikeSecret(s)),
  steps: z.array(workflowStep).min(4).max(16),
}).superRefine((workflow, context) => {
  const definition = portals[workflow.portal];
  const [navigation, ...actions] = workflow.steps;
  const verification = actions.pop();
  const submit = actions.pop();
  const validFields = new Set<string>();
  const ids = new Set<string>();
  const validOrder = navigation.action === "navigate" && navigation.path === portalPath(workflow.portal)
    && verification?.action === "verify" && submit?.action === "click"
    && submit.target.field === "submit" && submit.target.tag === "button" && submit.target.type === "submit";
  if (submit?.action === "click") ids.add(submit.target.id);
  for (const step of actions) {
    if (step.action !== "type" && step.action !== "select" && step.action !== "check") continue;
    const field = definition.fields.find(({ key }) => key === step.target.field);
    const expected = field ? expectedTagAndType(field.type) : undefined;
    if (
      field && expected && step.action === expected.action
      && step.target.type === field.type && step.target.tag === expected.tag
      && !validFields.has(field.key) && !ids.has(step.target.id)
    ) {
      validFields.add(field.key);
      ids.add(step.target.id);
    }
  }
  if (!validOrder || actions.length !== definition.fields.length || actions.length !== validFields.size) {
    context.addIssue({ code: "custom", path: ["steps"], message: "Expected one local navigation, input for each portal field, one submit click, and receipt verification." });
  }
});

/**
 * Industry-independent Universal Workflow Schema (v2).
 * Supports multi-page navigation, bounded loops, conditional branches, extraction,
 * configurable verification conditions, recovery policies, and idempotency strategies.
 */
export const universalWorkflowSchema = z.strictObject({
  version: z.literal(2),
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  objective: z.string().trim().min(1).max(300).refine((s) => !looksLikeSecret(s)),
  profileId: z.string().regex(/^[a-z0-9][a-z0-9-]{1,48}$/),
  inputVariables: z.record(z.string().max(64), z.string().max(120)).default({}),
  fields: z.array(
    z.strictObject({
      key: targetId,
      label: descriptiveText,
      dataType: z.enum(["text", "email", "number", "currency", "date", "boolean", "dropdown", "identifier", "enum"]),
      required: z.boolean(),
      options: z.array(z.string().max(120)).optional(),
    }),
  ).min(1).max(32),
  operations: z.array(
    z.discriminatedUnion("action", [
      z.strictObject({ action: z.literal("navigate"), path: z.string().startsWith("/").max(120) }),
      z.strictObject({ action: z.enum(["type", "select", "check"]), target, binding: bindingSchema }),
      z.strictObject({ action: z.literal("click"), target }),
      z.strictObject({ action: z.literal("extract"), field: targetId, selectorHint: z.string().max(120) }),
      z.strictObject({ action: z.literal("branch"), conditionField: targetId, equals: z.string().max(120), thenSteps: z.number().int().min(1).max(5) }),
      z.strictObject({ action: z.literal("loop"), datasetScoped: z.literal(true), maxIterations: z.number().int().min(1).max(250) }),
      z.strictObject({ action: z.literal("verify"), condition: z.enum(["persisted-receipt", "dom-status"]) }),
    ]),
  ).min(2).max(32),
  recoveryPolicy: z.strictObject({
    maxAttemptsPerControl: z.number().int().min(1).max(3),
    minConfidence: z.number().min(0.5).max(1),
    requireIndependentValidation: z.literal(true),
    allowRecoveryMemory: z.boolean(),
  }),
  permissions: z.strictObject({
    allowedOrigin: z.string().url(),
    externalAllowed: z.literal(false).or(z.boolean()),
    requireHumanApproval: z.literal(true),
  }),
  idempotencyStrategy: z.strictObject({
    mode: z.enum(["primary-key-receipt", "content-hash", "none"]),
    primaryKey: targetId.optional(),
  }),
});

export type UniversalWorkflow = z.infer<typeof universalWorkflowSchema>;

export function toUniversalWorkflow(workflow: Workflow, allowedOrigin: string): UniversalWorkflow {
  const definition = portals[workflow.portal];
  const mapType = (t: string): UniversalWorkflow["fields"][number]["dataType"] => {
    if (t === "select") return "dropdown";
    if (t === "checkbox") return "boolean";
    if (t === "textarea") return "text";
    if (t === "email" || t === "number" || t === "date") return t;
    return "text";
  };
  return universalWorkflowSchema.parse({
    version: 2,
    id: workflow.id,
    createdAt: workflow.createdAt,
    objective: workflow.intent,
    profileId: workflow.portal,
    inputVariables: {},
    fields: definition.fields.map((f) => ({
      key: f.key,
      label: f.label,
      dataType: f.semanticType === "currency" ? "currency" : f.semanticType === "identifier" ? "identifier" : mapType(f.type),
      required: f.required ?? true,
      ...(f.options ? { options: f.options } : {}),
    })),
    operations: workflow.steps,
    recoveryPolicy: {
      maxAttemptsPerControl: 2,
      minConfidence: definition.generalized ? 0.85 : 0.75,
      requireIndependentValidation: true,
      allowRecoveryMemory: true,
    },
    permissions: {
      allowedOrigin,
      externalAllowed: false,
      requireHumanApproval: true,
    },
    idempotencyStrategy: {
      mode: "primary-key-receipt",
      primaryKey: definition.primary,
    },
  });
}

export type Workflow = z.infer<typeof workflowSchema>;
export type Target = z.infer<typeof target>;
export type InputStep = Extract<Workflow["steps"][number], { binding: Binding }>;

export function isInputStep(step: Workflow["steps"][number]): step is InputStep {
  return step.action === "type" || step.action === "select" || step.action === "check";
}

export function demonstration(recording: Recording) {
  let path: z.infer<typeof portalRoute> | undefined;
  const fields = new Map<string, InputStep & { example: string }>();
  for (const action of recording.actions) {
    if (action.action === "navigate") {
      path = action.path;
      fields.clear();
      continue;
    }
    if (!path) continue;
    if (action.action === "type" || action.action === "select" || action.action === "check") {
      fields.delete(action.target.field);
      fields.set(action.target.field, { action: action.action, target: action.target, binding: { source: "static", value: action.value }, example: action.value });
    }
    if (action.action !== "click" || action.target.field !== "submit") continue;
    const portal = path.replace("/demo/", "") as PortalId;
    const demoFields = [...fields.values()];
    const example = Object.fromEntries(demoFields.map(({ target, example }) => [target.field, example]));
    if (portals[portal].values.safeParse(example).success) {
      return { portal, path, fields: demoFields, submit: action };
    }
  }
  throw new RequestError(422, "The recording must contain one complete demo form followed by submission.");
}

export function demoWorkflow(portal: PortalId, overrides?: { title?: string; intent?: string; staticOverrides?: Record<string, string> }): Workflow {
  const definition = portals[portal];
  const steps: Workflow["steps"] = [{ action: "navigate", path: portalPath(portal) }];
  for (const field of definition.fields) {
    const expected = expectedTagAndType(field.type);
    const staticOverride = overrides?.staticOverrides?.[field.key];
    steps.push({
      action: expected.action,
      target: { id: elementId(portal, field.key, "original"), name: field.label, field: field.key, tag: expected.tag, type: field.type },
      binding: staticOverride !== undefined
        ? { source: "static", value: staticOverride }
        : field.key === definition.staticField
          ? { source: "static", value: definition.example[field.key] }
          : { source: "csv", column: field.key },
    });
  }
  steps.push({
    action: "click",
    target: { id: elementId(portal, "submit", "original"), name: definition.originalButton, field: "submit", tag: "button", type: "submit" },
  }, { action: "verify", condition: "persisted-receipt" });
  return workflowSchema.parse({
    version: 1,
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    source: "demo",
    portal,
    title: overrides?.title ?? (definition.title + " · demo workflow"),
    intent: overrides?.intent ?? definition.description,
    steps,
  });
}
