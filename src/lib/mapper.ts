import { z } from "zod";
import { completeJson, hasNebiusKey } from "./nebius";
import { getApprovedMapping } from "./memory";
import { portals, type Field, type PortalId } from "./portals";
import type { Binding, Workflow } from "./workflow";

export interface MappingProposal {
  field: string;
  label: string;
  binding: Binding;
  confidence: number;
  source: "memory" | "exact" | "normalized" | "semantic" | "nebius" | "demonstration" | "unmapped";
  explanation: string;
}

export interface AutoMappingResult {
  mappings: Record<string, Binding>;
  proposals: MappingProposal[];
  ambiguousFields: string[];
  missingRequiredFields: string[];
  valid: boolean;
}

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "");

const semanticSynonyms: Record<string, string[]> = {
  // Education
  name: ["fullname", "studentname", "studentfullname", "applicantname", "person", "candidate", "learner"],
  email: ["emailaddress", "studentemail", "mail", "contactemail", "emailid"],
  program: ["course", "courseofstudy", "major", "degree", "programname", "track", "discipline", "stream"],
  term: ["academicterm", "entryterm", "semester", "intake", "session", "cohort"],
  // Warehouse / Operations
  sku: ["stockcode", "itemcode", "productcode", "skuid", "partnumber", "barcode"],
  product: ["productname", "itemtitle", "itemname", "title", "goods", "merchandise"],
  quantity: ["qty", "units", "unitsonhand", "availableunits", "count", "stock", "amount", "onhand"],
  category: ["stockcategory", "department", "dept", "group", "classification", "class", "storedepartment"],
  warehouse: ["storagesite", "site", "location", "depot", "facility", "hub"],
  // E-commerce
  product_id: ["productidentifier", "catalogsku", "itemid", "listingid", "sku", "asin"],
  product_name: ["listingtitle", "itemname", "producttitle", "title", "name"],
  price: ["unitprice", "unitpriceusd", "cost", "amount", "retailprice", "mrp"],
  description: ["catalogsummary", "summary", "details", "productdescription", "specs"],
  // Pharmacy Administration
  batch_number: ["batchno", "lotnumber", "lotidentifier", "lotid", "batchid", "batch"],
  medicine_name: ["medicinename", "formulationtitle", "drugname", "medication", "itemname"],
  expiry_date: ["expirationdate", "expdate", "expiry", "bestbefore", "validuntil"],
  stock_quantity: ["unitsinvault", "stockqty", "quantity", "qty", "onhand"],
  supplier: ["distributor", "vendor", "manufacturer", "wholesaler"],
  // Logistics
  shipment_id: ["shipmentidentifier", "waybillcode", "waybill", "trackingnumber", "trackingid", "consignmentid"],
  destination: ["deliveryhub", "destinationhub", "city", "targetlocation", "shipto"],
  package_weight: ["grossweight", "grossweightkg", "weight", "weightkg", "mass"],
  delivery_status: ["dispatchstate", "status", "shipmentstatus", "deliverystate"],
  // Human Resources
  employee_id: ["employeeidentifier", "staffid", "empid", "badgeid", "workerid"],
  employee_name: ["fulllegalname", "staffname", "workername", "fullname", "name"],
  department: ["businessunit", "division", "team", "orgunit", "dept"],
  designation: ["jobtitle", "role", "position", "title"],
  joining_date: ["startdate", "hiredate", "onboardingdate", "dateofjoining"],
};

function scoreColumnForField(field: Field, column: string): { score: number; tier: "exact" | "normalized" | "semantic"; reason: string } | undefined {
  const lowerCol = column.trim().toLowerCase();
  const normCol = normalize(column);
  if (!normCol) return undefined;

  if (lowerCol === field.key.toLowerCase() || lowerCol === field.label.toLowerCase() || lowerCol === field.changedLabel.toLowerCase()) {
    return { score: 0.98, tier: "exact", reason: `Exact match between "${column}" and "${field.label}".` };
  }

  const keyNorm = normalize(field.key);
  const labelNorm = normalize(field.label);
  const changedNorm = normalize(field.changedLabel);
  if (normCol === keyNorm || normCol === labelNorm || normCol === changedNorm) {
    return { score: 0.94, tier: "normalized", reason: `Normalized match between "${column}" and "${field.label}".` };
  }

  const aliases = semanticSynonyms[field.key] ?? [];
  if (aliases.includes(normCol)) {
    return { score: 0.88, tier: "semantic", reason: `Semantic synonym match: "${column}" corresponds to ${field.label} (${field.type}).` };
  }

  if (normCol.includes(keyNorm) || (labelNorm.length >= 4 && normCol.includes(labelNorm))) {
    return { score: 0.78, tier: "semantic", reason: `Partial semantic match: "${column}" references ${field.label}.` };
  }

  return undefined;
}

export async function proposeFieldMappings(options: {
  portal: PortalId;
  columns: string[];
  workflow?: Workflow;
  rememberedMappings?: Record<string, Binding>;
  useNebiusFallback?: boolean;
}): Promise<AutoMappingResult> {
  const { portal, columns, workflow, useNebiusFallback = true } = options;
  const rememberedMappings = options.rememberedMappings ?? getApprovedMapping(portal, columns);
  const definition = portals[portal];
  const proposals: MappingProposal[] = [];
  const ambiguousFields: string[] = [];
  const missingRequiredFields: string[] = [];
  const usedColumns = new Set<string>();
  const unresolvedFields: Field[] = [];

  const existingBindings = Object.fromEntries(
    (workflow?.steps ?? []).flatMap((step) => ("binding" in step ? [[step.target.field, step.binding]] : [])),
  );

  for (const field of definition.fields) {
    const remembered = rememberedMappings?.[field.key];
    if (remembered && (remembered.source !== "csv" || columns.includes(remembered.column))) {
      if (remembered.source === "csv") usedColumns.add(remembered.column);
      proposals.push({
        field: field.key,
        label: field.label,
        binding: remembered,
        confidence: 0.99,
        source: "memory",
        explanation: remembered.source === "csv"
          ? `Reused previously approved mapping to column "${remembered.column}".`
          : "Reused previously approved static or variable binding.",
      });
      continue;
    }

    const candidates = columns
      .filter((col) => !usedColumns.has(col))
      .map((col) => ({ col, match: scoreColumnForField(field, col) }))
      .filter((item): item is { col: string; match: NonNullable<ReturnType<typeof scoreColumnForField>> } => Boolean(item.match))
      .sort((a, b) => b.match.score - a.match.score);

    if (candidates.length > 0) {
      const top = candidates[0];
      const second = candidates[1];
      if (second && top.match.score - second.match.score < 0.06) {
        ambiguousFields.push(field.key);
      }
      usedColumns.add(top.col);
      proposals.push({
        field: field.key,
        label: field.label,
        binding: { source: "csv", column: top.col },
        confidence: top.match.score,
        source: top.match.tier,
        explanation: second && top.match.score - second.match.score < 0.06
          ? `${top.match.reason} Multiple columns matched ("${top.col}", "${second.col}"); please verify.`
          : top.match.reason,
      });
      continue;
    }

    unresolvedFields.push(field);
  }

  const remainingColumns = columns.filter((col) => !usedColumns.has(col));
  if (useNebiusFallback && unresolvedFields.length > 0 && remainingColumns.length > 0 && hasNebiusKey()) {
    try {
      const mappingShape = Object.fromEntries(
        unresolvedFields.map((field) => [field.key, z.enum(remainingColumns).nullable()]),
      );
      const schema = z.strictObject({
        mappings: z.strictObject(mappingShape),
        reasons: z.record(z.string(), z.string().max(160)).optional(),
      });
      const aiResult = await completeJson(
        "Map each unresolved target form field to the best matching dataset column header, or null if no column matches. Never invent column names. Send only column header matches.",
        {
          portal: definition.title,
          unresolvedFields: unresolvedFields.map((f) => ({ key: f.key, label: f.label, type: f.type })),
          availableColumns: remainingColumns,
        },
        schema,
      );
      for (const field of [...unresolvedFields]) {
        const chosen = aiResult.mappings[field.key];
        if (chosen && !usedColumns.has(chosen)) {
          usedColumns.add(chosen);
          const idx = unresolvedFields.findIndex((f) => f.key === field.key);
          if (idx >= 0) unresolvedFields.splice(idx, 1);
          proposals.push({
            field: field.key,
            label: field.label,
            binding: { source: "csv", column: chosen },
            confidence: 0.82,
            source: "nebius",
            explanation: aiResult.reasons?.[field.key] || `Nebius matched "${chosen}" to ${field.label}.`,
          });
        }
      }
    } catch {
      // Fall back to demonstration static values or unmapped notice.
    }
  }

  for (const field of unresolvedFields) {
    const existing = existingBindings[field.key];
    if (existing && existing.source === "static" && existing.value !== "") {
      proposals.push({
        field: field.key,
        label: field.label,
        binding: existing,
        confidence: 0.9,
        source: "demonstration",
        explanation: `Retained demonstration static value "${existing.value}".`,
      });
    } else if (field.key === definition.staticField) {
      proposals.push({
        field: field.key,
        label: field.label,
        binding: { source: "static", value: definition.example[field.key] },
        confidence: 0.75,
        source: "demonstration",
        explanation: `Defaulted ${field.label} to "${definition.example[field.key]}" because no dataset column matched.`,
      });
    } else {
      missingRequiredFields.push(field.key);
      proposals.push({
        field: field.key,
        label: field.label,
        binding: { source: "static", value: "" },
        confidence: 0,
        source: "unmapped",
        explanation: `No matching column found for required field ${field.label}.`,
      });
    }
  }

  // Sort proposals in canonical field order.
  proposals.sort((a, b) =>
    definition.fields.findIndex((f) => f.key === a.field) - definition.fields.findIndex((f) => f.key === b.field),
  );
  const mappings = Object.fromEntries(proposals.map((p) => [p.field, p.binding]));
  return {
    mappings,
    proposals,
    ambiguousFields,
    missingRequiredFields,
    valid: missingRequiredFields.length === 0,
  };
}
