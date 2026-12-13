import { randomUUID } from "node:crypto";
import { deflateRawSync } from "node:zlib";
import { getDb } from "./db";
import { toSafeCsv } from "./datasets";
import { emitEvent } from "./events";
import { RequestError } from "./http";
import type { PortalId } from "./portals";
import type { RunView } from "./run-model";

export interface AutomationReport {
  id: string;
  automationId?: string;
  jobId: string;
  workflowName: string;
  portal: PortalId;
  executionDate: string;
  sourceDataset: string;
  totalRecords: number;
  verifiedCount: number;
  failedCount: number;
  skippedDuplicates: number;
  updatedCount: number;
  unconfirmedCount: number;
  recoveryAttempts: number;
  durationMs: number;
  nextRunAt?: string;
  createdAt: string;
}

export interface AutomationNotification {
  id: string;
  automationId?: string;
  jobId?: string;
  channel: "in_app" | "email_queued";
  recipient?: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function colRef(index: number): string {
  let n = index;
  let result = "";
  do {
    result = String.fromCharCode(65 + (n % 26)) + result;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return result;
}

export function buildXlsxReportBuffer(sheets: Array<{ name: string; rows: Array<Array<string | number>> }>): Buffer {
  const entries: Array<{ name: string; data: Buffer }> = [];
  const addXml = (name: string, xml: string) => entries.push({ name, data: Buffer.from(xml, "utf8") });

  addXml(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  ${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}
</Types>`,
  );
  addXml(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
  );
  addXml(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${sheets.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}
  </sheets>
</workbook>`,
  );
  addXml(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}
</Relationships>`,
  );

  sheets.forEach((sheet, idx) => {
    const rowsXml = sheet.rows
      .map((row, rIdx) => {
        const cells = row
          .map((cell, cIdx) => {
            const ref = `${colRef(cIdx)}${rIdx + 1}`;
            if (typeof cell === "number" && Number.isFinite(cell)) {
              return `<c r="${ref}"><v>${cell}</v></c>`;
            }
            const raw = String(cell ?? "");
            const sanitized = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
            return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(sanitized)}</t></is></c>`;
          })
          .join("");
        return `<row r="${rIdx + 1}">${cells}</row>`;
      })
      .join("");
    addXml(
      `xl/worksheets/sheet${idx + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowsXml}</sheetData>
</worksheet>`,
    );
  });

  // Minimal deterministic ZIP builder using Node zlib
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const compressed = deflateRawSync(entry.data);
    const crc = crc32(entry.data);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(entry.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(entry.data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    centralParts.push(centralHeader, nameBuf);

    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function escapePdfText(text: string): string {
  return text.replace(/[^\x20-\x7e]/g, "?").replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
}

export function buildPdfReportBuffer(report: AutomationReport): Buffer {
  const lines = [
    "IntentOS Chronos - Execution Verification Report",
    `Report ID: ${report.id}`,
    `Workflow: ${report.workflowName} (${report.portal})`,
    `Execution Date: ${report.executionDate}`,
    `Source Dataset: ${report.sourceDataset}`,
    `Total Records: ${report.totalRecords}`,
    `Verified Successful Records: ${report.verifiedCount}`,
    `Updated Records: ${report.updatedCount}`,
    `Failed Records: ${report.failedCount}`,
    `Skipped Duplicates: ${report.skippedDuplicates}`,
    `Unconfirmed Operations: ${report.unconfirmedCount}`,
    `Recovery Attempts: ${report.recoveryAttempts}`,
    `Execution Duration (ms): ${report.durationMs}`,
    `Next Scheduled Execution: ${report.nextRunAt ?? "Not scheduled"}`,
  ];

  const streamOps = [
    "BT",
    "/F1 14 Tf",
    "48 760 Td",
    `(${escapePdfText(lines[0])}) Tj`,
    "/F1 10 Tf",
    "0 -26 Td",
    ...lines.slice(1).flatMap((line) => [`(${escapePdfText(line)}) Tj`, "0 -18 Td"]),
    "ET",
  ].join("\n");

  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj\n",
    "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    `5 0 obj << /Length ${Buffer.byteLength(streamOps, "utf8")} >> stream\n${streamOps}\nendstream endobj\n`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}

function mapReport(row: Record<string, unknown>): AutomationReport {
  return {
    id: String(row.id),
    ...(row.automation_id ? { automationId: String(row.automation_id) } : {}),
    jobId: String(row.job_id),
    workflowName: String(row.workflow_name),
    portal: row.portal as PortalId,
    executionDate: String(row.execution_date),
    sourceDataset: String(row.source_dataset),
    totalRecords: Number(row.total_records),
    verifiedCount: Number(row.verified_count),
    failedCount: Number(row.failed_count),
    skippedDuplicates: Number(row.skipped_duplicates),
    updatedCount: Number(row.updated_count ?? 0),
    unconfirmedCount: Number(row.unconfirmed_count),
    recoveryAttempts: Number(row.recovery_attempts),
    durationMs: Number(row.duration_ms),
    ...(row.next_run_at ? { nextRunAt: String(row.next_run_at) } : {}),
    createdAt: String(row.created_at),
  };
}

export function createNotification(entry: {
  automationId?: string;
  jobId?: string;
  channel: "in_app" | "email_queued";
  recipient?: string;
  title: string;
  body: string;
}) {
  const db = getDb();
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO automation_notifications (id, automation_id, job_id, channel, recipient, title, body, read_flag, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(id, entry.automationId ?? null, entry.jobId ?? null, entry.channel, entry.recipient ?? null, entry.title, entry.body, now);
}

export function listNotifications(limit = 30): AutomationNotification[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM automation_notifications ORDER BY created_at DESC LIMIT ?")
    .all(limit) as Array<Record<string, unknown>>;
  return rows.map((row) => ({
    id: String(row.id),
    ...(row.automation_id ? { automationId: String(row.automation_id) } : {}),
    ...(row.job_id ? { jobId: String(row.job_id) } : {}),
    channel: row.channel as AutomationNotification["channel"],
    ...(row.recipient ? { recipient: String(row.recipient) } : {}),
    title: String(row.title),
    body: String(row.body),
    read: Number(row.read_flag) === 1,
    createdAt: String(row.created_at),
  }));
}

export function markNotificationsRead(): number {
  const db = getDb();
  const res = db.prepare("UPDATE automation_notifications SET read_flag = 1 WHERE read_flag = 0").run();
  return Number(res.changes ?? 0);
}

export function generateExecutionReport(params: {
  run: RunView;
  automationId?: string;
  nextRunAt?: string;
  emailNotifyTo?: string;
}): AutomationReport {
  const { run, automationId, nextRunAt, emailNotifyTo } = params;
  const db = getDb();
  const id = randomUUID();
  const now = new Date().toISOString();
  const processed = run.verified + run.skipped + run.failed;
  const unconfirmed =
    run.status === "paused" || run.status === "interrupted" ? Math.max(1, run.total - processed) : Math.max(0, run.total - processed);
  const report: AutomationReport = {
    id,
    ...(automationId ? { automationId } : {}),
    jobId: run.id,
    workflowName: run.title,
    portal: run.portal,
    executionDate: run.createdAt || now,
    sourceDataset: run.sourceDataset || "manual-batch",
    totalRecords: run.total,
    verifiedCount: run.verified,
    failedCount: run.failed,
    skippedDuplicates: run.skipped,
    updatedCount: run.updated ?? 0,
    unconfirmedCount: unconfirmed,
    recoveryAttempts: run.recoveries.length,
    durationMs: run.durationMs ?? 0,
    ...(nextRunAt ? { nextRunAt } : {}),
    createdAt: now,
  };

  db.prepare(`
    INSERT INTO automation_reports (
      id, automation_id, job_id, workflow_name, portal, execution_date, source_dataset,
      total_records, verified_count, failed_count, skipped_duplicates, updated_count,
      unconfirmed_count, recovery_attempts, duration_ms, next_run_at, summary_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(job_id) DO UPDATE SET
      verified_count = excluded.verified_count,
      failed_count = excluded.failed_count,
      skipped_duplicates = excluded.skipped_duplicates,
      updated_count = excluded.updated_count,
      unconfirmed_count = excluded.unconfirmed_count,
      recovery_attempts = excluded.recovery_attempts,
      duration_ms = excluded.duration_ms,
      next_run_at = excluded.next_run_at,
      summary_json = excluded.summary_json
  `).run(
    report.id,
    automationId ?? null,
    report.jobId,
    report.workflowName,
    report.portal,
    report.executionDate,
    report.sourceDataset,
    report.totalRecords,
    report.verifiedCount,
    report.failedCount,
    report.skippedDuplicates,
    report.updatedCount,
    report.unconfirmedCount,
    report.recoveryAttempts,
    report.durationMs,
    report.nextRunAt ?? null,
    JSON.stringify(report),
    now,
  );

  const savedRow = db.prepare("SELECT * FROM automation_reports WHERE job_id = ?").get(run.id) as Record<string, unknown>;
  const saved = mapReport(savedRow);

  createNotification({
    automationId,
    jobId: run.id,
    channel: "in_app",
    title: `Execution report · ${run.title}`,
    body: `${run.verified} verified, ${run.skipped} duplicates skipped, ${run.failed} failed, ${unconfirmed} unconfirmed (${report.durationMs} ms).`,
  });

  if (emailNotifyTo) {
    const smtpConfigured = Boolean(process.env.CHRONOS_SMTP_URL);
    createNotification({
      automationId,
      jobId: run.id,
      channel: "email_queued",
      recipient: emailNotifyTo,
      title: smtpConfigured ? `Email dispatched to ${emailNotifyTo}` : `Email logged locally (SMTP not configured)`,
      body: `Report ${saved.id} ready for ${emailNotifyTo}: ${run.verified}/${run.total} verified.`,
    });
  }

  emitEvent("report.generated", `Generated execution report ${saved.id} for "${run.title}".`, { jobId: run.id });
  return saved;
}

export function listAutomationReports(limit = 30): AutomationReport[] {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM automation_reports ORDER BY created_at DESC LIMIT ?").all(limit) as Array<Record<string, unknown>>;
  return rows.map(mapReport);
}

export function getAutomationReport(idOrJobId: string): AutomationReport | undefined {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM automation_reports WHERE id = ? OR job_id = ? LIMIT 1")
    .get(idOrJobId, idOrJobId) as Record<string, unknown> | undefined;
  return row ? mapReport(row) : undefined;
}

export function exportAutomationReport(idOrJobId: string, format: "csv" | "xlsx" | "pdf") {
  const report = getAutomationReport(idOrJobId);
  if (!report) throw new RequestError(404, "Execution report was not found.");

  const safeSlug = report.workflowName.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "report";
  if (format === "csv") {
    const columns = [
      "report_id",
      "workflow_name",
      "portal",
      "execution_date",
      "source_dataset",
      "total_records",
      "verified_count",
      "updated_count",
      "failed_count",
      "skipped_duplicates",
      "unconfirmed_count",
      "recovery_attempts",
      "duration_ms",
      "next_run_at",
    ];
    const row = {
      report_id: report.id,
      workflow_name: report.workflowName,
      portal: report.portal,
      execution_date: report.executionDate,
      source_dataset: report.sourceDataset,
      total_records: String(report.totalRecords),
      verified_count: String(report.verifiedCount),
      updated_count: String(report.updatedCount),
      failed_count: String(report.failedCount),
      skipped_duplicates: String(report.skippedDuplicates),
      unconfirmed_count: String(report.unconfirmedCount),
      recovery_attempts: String(report.recoveryAttempts),
      duration_ms: String(report.durationMs),
      next_run_at: report.nextRunAt ?? "",
    };
    return {
      filename: `intentos-${safeSlug}-${report.id.slice(0, 8)}.csv`,
      contentType: "text/csv; charset=utf-8",
      body: Buffer.from(toSafeCsv(columns, [row]), "utf8"),
    };
  }

  if (format === "xlsx") {
    const body = buildXlsxReportBuffer([
      {
        name: "ExecutionReport",
        rows: [
          ["Metric", "Value"],
          ["Report ID", report.id],
          ["Workflow", report.workflowName],
          ["Portal", report.portal],
          ["Execution Date", report.executionDate],
          ["Source Dataset", report.sourceDataset],
          ["Total Records", report.totalRecords],
          ["Verified Records", report.verifiedCount],
          ["Updated Records", report.updatedCount],
          ["Failed Records", report.failedCount],
          ["Skipped Duplicates", report.skippedDuplicates],
          ["Unconfirmed Operations", report.unconfirmedCount],
          ["Recovery Attempts", report.recoveryAttempts],
          ["Execution Duration (ms)", report.durationMs],
          ["Next Scheduled Execution", report.nextRunAt ?? ""],
        ],
      },
    ]);
    return {
      filename: `intentos-${safeSlug}-${report.id.slice(0, 8)}.xlsx`,
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      body,
    };
  }

  return {
    filename: `intentos-${safeSlug}-${report.id.slice(0, 8)}.pdf`,
    contentType: "application/pdf",
    body: buildPdfReportBuffer(report),
  };
}
