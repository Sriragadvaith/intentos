import { parse } from "csv-parse/sync";
import { RequestError } from "./http";
import { looksLikeSecret } from "./privacy";
import { portals } from "./portals";
import { csvColumn, isInputStep, type Workflow } from "./workflow";

export function parseCsv(content: string) {
  if (content.length > 250_000) throw new RequestError(413, "CSV exceeds the 250,000-character limit.");
  let records: string[][];
  try {
    records = parse(content, { bom: true, skip_empty_lines: true, max_record_size: 10_000, to: 252 });
  } catch {
    throw new RequestError(400, "CSV contains malformed quoting or inconsistent column counts.");
  }
  const [header, ...rows] = records;
  const columns = header?.map((value) => value.trim()) ?? [];
  if (columns.length < 1 || columns.length > 32 || new Set(columns).size !== columns.length || columns.some((value) => !csvColumn.safeParse(value).success)) {
    throw new RequestError(400, "CSV needs 1–32 unique, non-sensitive column names.");
  }
  if (rows.length < 1 || rows.length > 250) throw new RequestError(400, "CSV needs 1–250 data rows.");
  if (rows.some((row) => row.some((value) => looksLikeSecret(value.trim())))) {
    throw new RequestError(400, "CSV contains a value that resembles a credential.");
  }
  return { columns, rows: rows.map((row) => Object.fromEntries(columns.map((column, index) => [column, row[index].trim()]))) };
}

export function prepareRows(workflow: Workflow, content?: string) {
  const inputs = workflow.steps.filter(isInputStep);
  if (content === undefined && inputs.some(({ binding }) => binding.source === "csv")) {
    throw new RequestError(400, "Upload a CSV or set every mapped field to a static value.");
  }
  const parsed = content === undefined ? { columns: [], rows: [{}] as Record<string, string>[] } : parseCsv(content);
  for (const { binding } of inputs) {
    if (binding.source === "csv" && !parsed.columns.includes(binding.column)) {
      throw new RequestError(400, `CSV column “${binding.column}” is missing.`);
    }
  }
  const definition = portals[workflow.portal];
  const identities = new Map<string, Record<string, string>>();
  return parsed.rows.map((row, index) => {
    const rawValues = Object.fromEntries(inputs.map(({ binding, target }) => [
      target.field, binding.source === "csv" ? row[binding.column] : binding.value,
    ]));
    const result = definition.values.safeParse(rawValues);
    if (!result.success) {
      throw new RequestError(422, `Data row ${index + 1} has invalid fields: ${result.error.issues.map((issue) => issue.path.join(".")).join(", ")}.`);
    }
    const identity = result.data[definition.primary];
    const previous = identities.get(identity);
    if (previous && !sameValues(previous, result.data)) {
      throw new RequestError(422, `Data row ${index + 1} conflicts with an earlier row for the same ${definition.primary}.`);
    }
    identities.set(identity, result.data);
    return result.data;
  });
}

export function sameValues(first: Record<string, string>, second: Record<string, string>) {
  return Object.keys(first).length === Object.keys(second).length
    && Object.entries(first).every(([key, value]) => second[key] === value);
}
