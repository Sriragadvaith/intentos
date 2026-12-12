import { randomUUID } from "node:crypto";
import { z } from "zod";
import { emitEvent } from "./events";
import { RequestError } from "./http";
import { proposeFieldMappings, type MappingProposal } from "./mapper";
import { getApprovedMapping } from "./memory";
import { completeJson, hasNebiusKey } from "./nebius";
import { demoPortalIds, elementId, portalPath, portals, type PortalId } from "./portals";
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
  portal: z.enum([...demoPortalIds, "unsupported"]),
  title: z.string().trim().min(1).max(120),
  intent: z.string().trim().min(1).max(300),
  staticOverrides: z.record(z.string(), z.string().max(120)).optional(),
  missingDetails: z.array(z.string().max(160)).max(6).optional(),
});

const industryKeywords: Record<PortalId, string[]> = {
  students: ["student", "students", "enroll", "enrollment", "registration", "course", "program", "academic", "semester"],
  inventory: ["inventory", "stock", "sku", "warehouse", "goods", "quantities", "quantity"],
  facilities: ["facility", "facilities", "lab", "labs", "room", "booking", "reserve", "reservation", "cleanroom", "robotics"],
  ecommerce: ["ecommerce", "e-commerce", "product", "products", "catalog", "storefront", "price", "listing", "shop"],
  pharmacy: ["pharmacy", "medicine", "medicines", "batch", "expiry", "expiration", "supplier", "vault", "saline"],
  logistics: ["logistics", "shipment", "shipments", "waybill", "freight", "package", "weight", "delivery", "dispatch"],
  hr: ["hr", "employee", "employees", "onboard", "onboarding", "staff", "department", "designation", "joining"],
};

function inferPortalFromInstruction(instruction: string): PortalId | "unsupported" {
  const tokens = new Set(
    instruction
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, " ")
      .trim()
      .split(/\s+/),
  );
  let bestPortal: PortalId | undefined;
  let bestScore = 0;

  for (const id of demoPortalIds) {
    const def = portals[id];
    const keywords = new Set([
      ...industryKeywords[id],
      ...def.fields.map((f) => f.key.toLowerCase()),
      ...def.title.toLowerCase().split(/\s+/),
    ]);
    let score = 0;
    for (const kw of keywords) {
      if (tokens.has(kw)) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      bestPortal = id;
    }
  }
  return bestScore > 0 && bestPortal ? bestPortal : "unsupported";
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
        'Classify the user automation request against the supported local website profiles or "unsupported" if outside scope (external sites, passwords, CAPTCHAs, deletions, clinical prescribing, payments, or unrelated tasks). Never invent missing values. List any missing required details in missingDetails.',
        {
          instruction,
          availableColumns: columns,
          profiles: Object.entries(portals).map(([id, def]) => ({
            id,
            industry: def.industry,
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
      // Deterministic industry-agnostic keyword scoring fallback remains active.
    }
  }

  if (inferredPortal === "unsupported") {
    return {
      supported: false,
      proposals: [],
      missingDetails: [
        "Specify an authorized environment (e.g., e-commerce, pharmacy stock, logistics, HR, education, inventory, or facility booking).",
      ],
      ambiguousFields: [],
      explanation: "IntentOS only plans actions for explicitly authorized profiles and never executes unsupported external or unsafe operations.",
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
    const action = field.type === "select" ? "select" : field.type === "checkbox" ? "check" : "type";
    const tag = field.type === "select" ? "select" : field.type === "textarea" ? "textarea" : "input";
    steps.push({
      action,
      target: {
        id: elementId(portal, field.key, "original"),
        name: field.label,
        field: field.key,
        tag,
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
      ? `Drafted a ${definition.title} (${definition.industry}) workflow. Supply the missing details and review submissions before approval.`
      : `Drafted and validated a ${definition.title} (${definition.industry}) workflow. Review submissions and approve before execution.`,
    requiresApproval: true,
  };
}
