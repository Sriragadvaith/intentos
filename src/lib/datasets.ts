import { parse } from "csv-parse/sync";
import readXlsxFile from "read-excel-file/node";
import { RequestError } from "./http";
import { looksLikeSecret } from "./privacy";
import { portals } from "./portals";
import { csvColumn, isInputStep, type Binding, type Workflow } from "./workflow";

export type DatasetFormat = "csv" | "xlsx" | "json";

export interface DatasetInvalidRow {
  rowNumber: number;
  fields: string[];
  message: string;
}

export interface ParsedDataset {
  id?: string;
  filename: string;
  format: DatasetFormat;
  sheets: string[];
  selectedSheet: string;
  columns: string[];
  rowCount: number;
  rows: Record<string, string>[];
  previewRows: Record<string, string>[];
}

const MAX_TEXT_BYTES = 250_000;
const MAX_XLSX_BYTES = 2_000_000;
const MAX_COLUMNS = 32;
const MAX_ROWS = 250;
const MAX_SHEETS = 12;

function normalizeDateIso(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const slash = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
  if (slash) {
    const [, first, second, year] = slash;
    const a = Number(first);
    const b = Number(second);
    const month = a > 12 ? b : a;
    const day = a > 12 ? a : b;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime()) && /\d{4}/.test(trimmed)) {
    return parsed.toISOString().slice(0, 10);
  }
  return trimmed;
}

export function applyTransform(value: string, transform?: "none" | "trim" | "upper" | "lower" | "date-iso") {
  const base = value.trim();
  switch (transform) {
    case "upper": return base.toUpperCase();
    case "lower": return base.toLowerCase();
    case "date-iso": return normalizeDateIso(base);
    default: return base;
  }
}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  if (typeof value === "object") throw new RequestError(400, "Nested objects or complex values are not supported in dataset cells.");
  const text = String(value).replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  if (/^=\s*[A-Za-z_][A-Za-z0-9_.]*\s*\(/.test(text)) {
    throw new RequestError(400, "Spreadsheet formulas are not permitted in cell values.");
  }
  return text;
}

function finalizeRows(
  filename: string,
  format: DatasetFormat,
  sheets: string[],
  selectedSheet: string,
  rawHeader: unknown[],
  rawRows: unknown[][],
): ParsedDataset {
  const columns = rawHeader.map((value) => cellToString(value));
  if (columns.length < 1 || columns.length > MAX_COLUMNS || new Set(columns).size !== columns.length
    || columns.some((value) => !csvColumn.safeParse(value).success)) {
    throw new RequestError(400, `Dataset needs 1–${MAX_COLUMNS} unique, non-sensitive column names.`);
  }
  const nonEmpty = rawRows.filter((row) => row.some((cell) => cellToString(cell) !== ""));
  if (nonEmpty.length < 1 || nonEmpty.length > MAX_ROWS) {
    throw new RequestError(400, `Dataset needs 1–${MAX_ROWS} non-empty data rows.`);
  }
  const rows = nonEmpty.map((row, rowIndex) => {
    if (row.length > columns.length) {
      throw new RequestError(400, `Row ${rowIndex + 1} contains more columns than the header.`);
    }
    const record: Record<string, string> = {};
    for (let i = 0; i < columns.length; i++) {
      const value = cellToString(row[i]);
      if (looksLikeSecret(value)) {
        throw new RequestError(400, "Dataset contains a value that resembles a credential.");
      }
      record[columns[i]] = value;
    }
    return record;
  });
  return {
    filename,
    format,
    sheets,
    selectedSheet,
    columns,
    rowCount: rows.length,
    rows,
    previewRows: rows.slice(0, 25),
  };
}

export function detectDatasetFormat(filename: string, content?: string, base64?: string): DatasetFormat {
  const lower = filename.trim().toLowerCase();
  if (lower.endsWith(".xls")) {
    throw new RequestError(400, "Legacy .xls files are rejected for security. Save the workbook as .xlsx or .csv.");
  }
  if (lower.endsWith(".xlsm")) {
    throw new RequestError(400, "Macro-enabled .xlsm files are not permitted. Export a macro-free .xlsx or .csv.");
  }
  if (lower.endsWith(".xlsx") || base64 !== undefined) return "xlsx";
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) return "csv";
  const trimmed = content?.trimStart() ?? "";
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) return "json";
  return "csv";
}

export async function parseDataset(input: {
  filename?: string;
  csv?: string;
  base64?: string;
  sheet?: string;
}): Promise<ParsedDataset> {
  const filename = (input.filename || "dataset.csv").trim();
  const format = detectDatasetFormat(filename, input.csv, input.base64);

  if (format === "xlsx") {
    if (!input.base64) throw new RequestError(400, "Expected binary workbook content for .xlsx upload.");
    if (input.base64.length > 2_800_000) throw new RequestError(413, "Workbook exceeds the 2 MB upload limit.");
    const buffer = Buffer.from(input.base64, "base64");
    if (buffer.length < 4 || buffer.length > MAX_XLSX_BYTES) {
      throw new RequestError(413, "Workbook is empty or exceeds the 2 MB upload limit.");
    }
    if (buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0) {
      throw new RequestError(400, "Legacy OLE2 .xls workbooks are not permitted. Use .xlsx or .csv.");
    }
    if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
      throw new RequestError(400, "Malformed .xlsx workbook archive.");
    }
    if (buffer.includes("xl/vbaProject.bin")) {
      throw new RequestError(400, "Workbooks containing VBA macros are blocked.");
    }
    if (buffer.includes("xl/externalLinks")) {
      throw new RequestError(400, "Workbooks containing external links are blocked.");
    }
    let sheetsData;
    try {
      sheetsData = await readXlsxFile(buffer);
    } catch {
      throw new RequestError(400, "Could not read .xlsx workbook. Ensure it is a valid, unencrypted spreadsheet.");
    }
    if (!sheetsData.length || sheetsData.length > MAX_SHEETS) {
      throw new RequestError(400, `Workbook must contain 1–${MAX_SHEETS} worksheets.`);
    }
    const sheetNames = sheetsData.map((entry) => entry.sheet);
    const chosen = input.sheet
      ? sheetsData.find((entry) => entry.sheet === input.sheet)
      : sheetsData.find((entry) => entry.data.length >= 2) ?? sheetsData[0];
    if (!chosen) throw new RequestError(400, `Worksheet “${input.sheet}” was not found.`);
    const [header, ...rows] = chosen.data;
    if (!header?.length) throw new RequestError(400, "Selected worksheet has no header row.");
    return finalizeRows(filename, "xlsx", sheetNames, chosen.sheet, header, rows);
  }

  const text = input.csv ?? "";
  if (text.length > MAX_TEXT_BYTES) {
    throw new RequestError(413, "Dataset exceeds the 250,000-character limit.");
  }

  if (format === "json") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new RequestError(400, "Dataset JSON is malformed.");
    }
    const items = Array.isArray(parsed) ? parsed : (parsed && typeof parsed === "object" && Array.isArray((parsed as { rows?: unknown }).rows))
      ? (parsed as { rows: unknown[] }).rows
      : null;
    if (!items || items.length < 1 || items.length > MAX_ROWS) {
      throw new RequestError(400, `JSON dataset must be an array of 1–${MAX_ROWS} flat record objects.`);
    }
    const headerSet = new Set<string>();
    for (const item of items) {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw new RequestError(400, "Each JSON dataset record must be a flat object.");
      }
      for (const key of Object.keys(item)) {
        if (["__proto__", "constructor", "prototype"].includes(key)) {
          throw new RequestError(400, "Unsupported property name in JSON dataset.");
        }
        headerSet.add(key);
      }
    }
    const headers = [...headerSet];
    const rows = items.map((item) => headers.map((key) => (item as Record<string, unknown>)[key] ?? ""));
    return finalizeRows(filename, "json", ["JSON"], "JSON", headers, rows);
  }

  let records: string[][];
  try {
    records = parse(text, { bom: true, skip_empty_lines: true, max_record_size: 10_000, to: 252 });
  } catch {
    throw new RequestError(400, "CSV contains malformed quoting or inconsistent column counts.");
  }
  const [header, ...rows] = records;
  if (!header?.length) throw new RequestError(400, "CSV needs a header row and at least 1 data row.");
  return finalizeRows(filename, "csv", ["CSV"], "CSV", header, rows);
}

export function parseCsv(content: string) {
  if (content.length > MAX_TEXT_BYTES) throw new RequestError(413, "CSV exceeds the 250,000-character limit.");
  let records: string[][];
  try {
    records = parse(content, { bom: true, skip_empty_lines: true, max_record_size: 10_000, to: 252 });
  } catch {
    throw new RequestError(400, "CSV contains malformed quoting or inconsistent column counts.");
  }
  const [header, ...rows] = records;
  const columns = header?.map((value) => value.trim()) ?? [];
  if (columns.length < 1 || columns.length > MAX_COLUMNS || new Set(columns).size !== columns.length
    || columns.some((value) => !csvColumn.safeParse(value).success)) {
    throw new RequestError(400, "CSV needs 1–32 unique, non-sensitive column names.");
  }
  if (rows.length < 1 || rows.length > MAX_ROWS) throw new RequestError(400, "CSV needs 1–250 data rows.");
  if (rows.some((row) => row.some((value) => looksLikeSecret(value.trim())))) {
    throw new RequestError(400, "CSV contains a value that resembles a credential.");
  }
  return { columns, rows: rows.map((row) => Object.fromEntries(columns.map((column, index) => [column, row[index]?.trim() ?? ""]))) };
}

function resolveBindingValue(binding: Binding, row: Record<string, string>, rowIndex: number): string {
  if (binding.source === "variable") {
    const now = new Date();
    if (binding.name === "today") return now.toISOString().slice(0, 10);
    if (binding.name === "timestamp") return now.toISOString();
    return String(rowIndex + 1);
  }
  if (binding.source === "static") {
    return applyTransform(binding.value, binding.transform);
  }
  const raw = row[binding.column] ?? "";
  const chosen = raw === "" && binding.defaultValue !== undefined ? binding.defaultValue : raw;
  return applyTransform(chosen, binding.transform);
}

export function validateRows(
  workflow: Workflow,
  sourceRows: Record<string, string>[],
  availableColumns: string[],
) {
  const inputs = workflow.steps.filter(isInputStep);
  for (const { binding } of inputs) {
    if (binding.source === "csv" && !availableColumns.includes(binding.column)) {
      throw new RequestError(400, `Dataset column “${binding.column}” is missing.`);
    }
  }
  const definition = portals[workflow.portal];
  const identities = new Map<string, { rowNumber: number; values: Record<string, string> }>();
  const validRows: Record<string, string>[] = [];
  const invalidRows: DatasetInvalidRow[] = [];
  const duplicates: Array<{ rowNumber: number; primaryValue: string; conflict: boolean }> = [];

  sourceRows.forEach((row, index) => {
    const rowNumber = index + 1;
    const rawValues = Object.fromEntries(inputs.map(({ binding, target }) => [
      target.field, resolveBindingValue(binding, row, index),
    ]));
    const result = definition.values.safeParse(rawValues);
    if (!result.success) {
      const fields = result.error.issues.map((issue) => issue.path.join(".") || "row");
      invalidRows.push({ rowNumber, fields, message: `Data row ${rowNumber} has invalid fields: ${fields.join(", ")}.` });
      return;
    }
    const identity = result.data[definition.primary];
    const previous = identities.get(identity);
    if (previous) {
      const conflict = !sameValues(previous.values, result.data);
      duplicates.push({ rowNumber, primaryValue: identity, conflict });
      if (conflict) {
        invalidRows.push({
          rowNumber,
          fields: [definition.primary],
          message: `Data row ${rowNumber} conflicts with an earlier row for the same ${definition.primary}.`,
        });
        return;
      }
    } else {
      identities.set(identity, { rowNumber, values: result.data });
    }
    validRows.push(result.data);
  });

  return { validRows, invalidRows, duplicates };
}

export function prepareRowsFromDataset(workflow: Workflow, dataset?: { columns: string[]; rows: Record<string, string>[] }) {
  const inputs = workflow.steps.filter(isInputStep);
  if (!dataset && inputs.some(({ binding }) => binding.source === "csv")) {
    throw new RequestError(400, "Upload a dataset or set every mapped field to a static or variable value.");
  }
  const rows = dataset ? dataset.rows : [{} as Record<string, string>];
  const columns = dataset ? dataset.columns : [];
  const check = validateRows(workflow, rows, columns);
  if (check.invalidRows.length > 0) {
    throw new RequestError(422, check.invalidRows[0].message);
  }
  return check.validRows;
}

export function prepareRows(workflow: Workflow, content?: string) {
  const parsed = content === undefined ? undefined : parseCsv(content);
  return prepareRowsFromDataset(workflow, parsed);
}

export function sameValues(first: Record<string, string>, second: Record<string, string>) {
  return Object.keys(first).length === Object.keys(second).length
    && Object.entries(first).every(([key, value]) => second[key] === value);
}

export function toSafeCsv(columns: string[], rows: Record<string, string>[]): string {
  const escapeCell = (value: string) => {
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return [
    columns.map(escapeCell).join(","),
    ...rows.map((row) => columns.map((column) => escapeCell(row[column] ?? "")).join(",")),
  ].join("\n");
}
