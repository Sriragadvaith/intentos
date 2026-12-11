import { randomUUID } from "node:crypto";
import { z } from "zod";
import { emitEvent } from "./events";
import { RequestError } from "./http";
import { proposeFieldMappings, type MappingProposal } from "./mapper";
import { getApprovedMapping } from "./memory";
import { completeJson, hasNebiusKey } from "./nebius";
import { elementId, portalPath, portals, type PortalId } from "./portals";
import { looksLikeSecret, safeText } from "./privacy";
import { workflowSchema, type Workflow } from "./workflow";

export interface NaturalLanguagePlan {
  supported: boolean;
  portal?: PortalId;
  workflow?: Workflow;
  proposals: MappingProposal[];
  missingDetails: string[];
  ambiguousFields: string[];
  explanation: string;
  requiresApproval: true;
}

const nlIntentSchema = z.strictObject({
  portal: z.enum(["students", "inventory", "facilities", "unsupported"]),
  title: z.string().trim().min(1).max(120),
  intent: z.string().trim().min(1).max(300),
  staticOverrides: z.record(z.string(), z.string().max(120)).optional(),
  missingDetails: z.array(z.string().max(160)).max(6).optional(),
});

function inferPortalFromInstruction(instruction: string): PortalId | "unsupported" {
  const lower = instruction.toLowerCase();
  if (/\b(students?|enroll|enrollment|registration|course|program|academic|semester)\b/.test(lower)) return "students";
  if (/\b(inventory|stock|sku|warehouse|product|quantity|quantities|items?)\b/.test(lower)) return "inventory";
  if (/\b(facility|facilities|labs?|rooms?|bookings?|reserve|reservation|cleanroom|robotics)\b/.test(lower)) return "facilities";
  return "unsupported";
}

export async function planFromInstruction(options: {
  instruction: string;
  columns?: string[];
  useNebius?: boolean;
}): Promise<NaturalLanguagePlan> {
  const instruction = safeText(options.instruction, 400);
  if (!instruction || looksLikeSecret(instruction)) {
    throw new RequestError(400, "Provide a valid natural language instruction without credentials.");
  }
  const columns = options.columns ?? [];
  let inferredPortal = inferPortalFromInstruction(instruction);
  let title = "";
  let intent = instruction;
  let staticOverrides: Record<string, string> = {};
  const missingDetails: string[] = [];

  if (options.useNebius !== false && hasNebiusKey()) {
    try {
      const parsed = await completeJson(
        'Classify the user automation request against the supported local profiles (students, inventory, facilities) or "unsupported" if outside scope (external sites, passwords, CAPTCHAs, deletions, or unrelated tasks). Never invent missing values. List any missing required details in missingDetails.',
        {
          instruction,
          availableColumns: columns,
          profiles: Object.entries(portals).map(([id, def]) => ({
            id,
            title: def.title,
            description: def.description,
            fields: def.fields.map((f) => ({ key: f.key, label: f.label, type: f.type, options: f.options })),
          })),
        },
        nlIntentSchema,
      );
      inferredPortal = parsed.portal;
      title = safeText(parsed.title, 120);
      intent = safeText(parsed.intent, 280);
      if (parsed.staticOverrides) staticOverrides = parsed.staticOverrides;
      if (parsed.missingDetails?.length) missingDetails.push(...parsed.missingDetails);
    } catch {
      // Fall back to deterministic classifier below if Nebius is unavailable or returns non-matching JSON.
    }
  }

  if (inferredPortal === "unsupported") {
    return {
      supported: false,
      proposals: [],
      missingDetails: [
        "Specify one of the supported local environments: Student registration, Inventory management, or Lab facility booking.",
      ],
      ambiguousFields: [],
      explanation: "IntentOS only plans actions for explicitly authorized local profiles and never executes unsupported external tasks.",
      requiresApproval: true,
    };
  }

  const portal = inferredPortal;
  const definition = portals[portal];
  const remembered = getApprovedMapping(portal, columns);
  const mappingResult = await proposeFieldMappings({
    portal,
    columns,
    rememberedMappings: remembered,
    useNebiusFallback: options.useNebius !== false,
  });

  // Apply explicit static overrides extracted from the instruction when valid.
  for (const field of definition.fields) {
    const override = staticOverrides[field.key];
    const current = mappingResult.mappings[field.key];
    if (override && current?.source === "static" && current.value === "") {
      mappingResult.mappings[field.key] = { source: "static", value: override };
      const idx = mappingResult.missingRequiredFields.indexOf(field.key);
      if (idx >= 0) mappingResult.missingRequiredFields.splice(idx, 1);
    }
  }

  for (const missingField of mappingResult.missingRequiredFields) {
    const fieldDef = definition.fields.find((f) => f.key === missingField);
    if (fieldDef) {
      missingDetails.push(`Provide a dataset column or static value for "${fieldDef.label}".`);
    }
  }

  const steps: Workflow["steps"] = [{ action: "navigate", path: portalPath(portal) }];
  for (const field of definition.fields) {
    steps.push({
      action: field.type === "select" ? "select" : field.type === "checkbox" ? "check" : "type",
      target: {
        id: elementId(portal, field.key, "original"),
        name: field.label,
        field: field.key,
        tag: field.type === "select" ? "select" : "input",
        type: field.type,
      },
      binding: mappingResult.mappings[field.key] ?? { source: "static", value: "" },
    });
  }
  steps.push(
    {
      action: "click",
      target: {
        id: elementId(portal, "submit", "original"),
        name: definition.originalButton,
        field: "submit",
        tag: "button",
        type: "submit",
      },
    },
    { action: "verify", condition: "persisted-receipt" },
  );

  const workflow = workflowSchema.parse({
    version: 1,
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    source: hasNebiusKey() ? "nebius" : "demo",
    portal,
    title: title || `${definition.title} · planned`,
    intent: intent || definition.description,
    steps,
  });

  emitEvent("mapping.proposed", `Natural language plan generated for ${definition.title}.`, {
    payload: { portal, missingCount: missingDetails.length },
  });

  return {
    supported: true,
    portal,
    workflow,
    proposals: mappingResult.proposals,
    missingDetails: [...new Set(missingDetails)],
    ambiguousFields: mappingResult.ambiguousFields,
    explanation: missingDetails.length
      ? `Drafted a ${definition.title} workflow. Supply the missing details below and review submissions before approval.`
      : `Drafted and validated a ${definition.title} workflow. Review submissions and explicitly approve before execution.`,
    requiresApproval: true,
  };
}
