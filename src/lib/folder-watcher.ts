import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { basename, extname, relative, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { parseDataset, validateRows } from "./datasets";
import { dataDirectory, getDb } from "./db";
import { emitEvent } from "./events";
import { RequestError } from "./http";
import { createNotification } from "./reports";
import type { Workflow } from "./workflow";

export interface WatchedFileRecord {
  id: string;
  automationId: string;
  filePath: string;
  fileHash: string;
  fileSize: number;
  status: "processed" | "quarantined" | "skipped";
  datasetId?: string;
  detail?: string;
  processedAt: string;
}

const SUPPORTED_EXTENSIONS = new Set([".csv", ".xlsx", ".json"]);

export function watchRootDirectory(): string {
  return resolve(dataDirectory(), "watch");
}

/**
 * Confinement check: authorized watch folders live strictly inside INTENTOS_DATA_DIR/watch.
 * Prevents path traversal, symlink breakout, and access to OS or credential files.
 */
export function resolveAuthorizedWatchFolder(requestedFolder?: string): { folderName: string; fullPath: string } {
  const root = watchRootDirectory();
  const rawName = (requestedFolder || "default").trim();
  if (!rawName || rawName.includes("..") || rawName.includes("/") || rawName.includes("\\") || rawName.includes("\0")) {
    throw new RequestError(400, "Authorized watch folder must be a simple folder name under local watch storage.");
  }
  const cleanName = rawName.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!cleanName || cleanName !== rawName) {
    throw new RequestError(400, "Folder name may contain letters, numbers, hyphens, and underscores only.");
  }
  const fullPath = resolve(root, cleanName);
  const rel = relative(root, fullPath);
  if (!rel || rel.startsWith("..") || rel.includes(":")) {
    throw new RequestError(403, "Watch folder escapes authorized storage boundaries.");
  }
  return { folderName: cleanName, fullPath };
}

export async function ensureWatchFolder(folderName?: string) {
  const resolved = resolveAuthorizedWatchFolder(folderName);
  await mkdir(resolved.fullPath, { recursive: true });
  await mkdir(resolve(resolved.fullPath, "quarantine"), { recursive: true });
  return resolved;
}

async function waitUntilFileStable(filePath: string): Promise<{ size: number; ok: boolean }> {
  try {
    const first = await stat(filePath);
    if (!first.isFile() || first.size === 0 || first.size > 2_000_000) {
      return { size: first.size, ok: false };
    }
    await wait(90);
    const second = await stat(filePath);
    if (second.size !== first.size || second.mtimeMs !== first.mtimeMs) {
      await wait(120);
      const third = await stat(filePath);
      return { size: third.size, ok: third.size === second.size && third.size > 0 && third.size <= 2_000_000 };
    }
    return { size: second.size, ok: true };
  } catch {
    return { size: 0, ok: false };
  }
}

export async function writeDatasetFileToWatchFolder(params: {
  folderName?: string;
  filename: string;
  content: Buffer | string;
}): Promise<{ fullPath: string; folderName: string }> {
  const { folderName, fullPath } = await ensureWatchFolder(params.folderName);
  const base = basename(params.filename).replace(/[^a-zA-Z0-9._-]/g, "");
  const ext = extname(base).toLowerCase();
  if (!base || base.startsWith(".") || !SUPPORTED_EXTENSIONS.has(ext)) {
    throw new RequestError(400, "Watched dataset files must be .csv, .xlsx, or .json.");
  }
  const dest = resolve(fullPath, base);
  if (relative(fullPath, dest).startsWith("..")) {
    throw new RequestError(403, "Invalid filename path.");
  }
  await writeFile(dest, params.content);
  return { fullPath: dest, folderName };
}

export function listWatchedFiles(automationId?: string): WatchedFileRecord[] {
  const db = getDb();
  const rows = (automationId
    ? db.prepare("SELECT * FROM automation_watched_files WHERE automation_id = ? ORDER BY processed_at DESC LIMIT 50").all(automationId)
    : db.prepare("SELECT * FROM automation_watched_files ORDER BY processed_at DESC LIMIT 50").all()) as Array<Record<string, unknown>>;
  return rows.map((row) => ({
    id: String(row.id),
    automationId: String(row.automation_id),
    filePath: String(row.file_path),
    fileHash: String(row.file_hash),
    fileSize: Number(row.file_size),
    status: row.status as WatchedFileRecord["status"],
    ...(row.dataset_id ? { datasetId: String(row.dataset_id) } : {}),
    ...(row.detail ? { detail: String(row.detail) } : {}),
    processedAt: String(row.processed_at),
  }));
}

async function quarantineFile(filePath: string, folderPath: string) {
  const quarantineDir = resolve(folderPath, "quarantine");
  await mkdir(quarantineDir, { recursive: true });
  const target = resolve(quarantineDir, `${Date.now()}-${basename(filePath)}`);
  await rename(filePath, target).catch(() => {});
}

export async function scanAuthorizedFolder(params: {
  automationId: string;
  watchFolder?: string;
  workflow: Workflow;
}): Promise<{
  detectedDatasets: Array<{ id: string; filename: string; rowCount: number }>;
  quarantinedFiles: Array<{ filename: string; reason: string }>;
  skippedCount: number;
}> {
  const { fullPath } = await ensureWatchFolder(params.watchFolder);
  const db = getDb();
  const entries = (await readdir(/* turbopackIgnore: true */ fullPath, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
    .sort((a, b) => a.name.localeCompare(b.name));

  const detectedDatasets: Array<{ id: string; filename: string; rowCount: number }> = [];
  const quarantinedFiles: Array<{ filename: string; reason: string }> = [];
  let skippedCount = 0;

  for (const entry of entries) {
    const ext = extname(entry.name).toLowerCase();
    const filePath = resolve(fullPath, entry.name);
    if (!SUPPORTED_EXTENSIONS.has(ext)) {
      await quarantineFile(filePath, fullPath);
      const reason = `Unsupported file extension "${ext || "unknown"}" quarantined.`;
      quarantinedFiles.push({ filename: entry.name, reason });
      emitEvent("dataset.quarantined", `Quarantined ${entry.name}: ${reason}`, { severity: "warn" });
      continue;
    }

    const stability = await waitUntilFileStable(filePath);
    if (!stability.ok) {
      if (stability.size > 2_000_000 || stability.size === 0) {
        const reason = stability.size === 0 ? "Empty file quarantined." : "Oversized file (>2 MB) quarantined.";
        await quarantineFile(filePath, fullPath);
        quarantinedFiles.push({ filename: entry.name, reason });
        db.prepare(`
          INSERT OR IGNORE INTO automation_watched_files (id, automation_id, file_path, file_hash, file_size, status, detail, processed_at)
          VALUES (?, ?, ?, ?, ?, 'quarantined', ?, ?)
        `).run(randomUUID(), params.automationId, entry.name, `${entry.name}-${stability.size}-${Date.now()}`, stability.size, reason, new Date().toISOString());
        emitEvent("dataset.quarantined", `Quarantined ${entry.name}: ${reason}`, { severity: "warn" });
      }
      continue;
    }

    const bytes = await readFile(filePath);
    const hash = createHash("sha256").update(bytes).digest("hex");
    const alreadySeen = db
      .prepare("SELECT id, status FROM automation_watched_files WHERE automation_id = ? AND file_hash = ? LIMIT 1")
      .get(params.automationId, hash) as { id: string; status: string } | undefined;
    if (alreadySeen) {
      skippedCount++;
      continue;
    }

    try {
      const parsed = await parseDataset(
        ext === ".xlsx"
          ? { filename: entry.name, base64: bytes.toString("base64") }
          : { filename: entry.name, csv: bytes.toString("utf8") },
      );
      const report = validateRows(params.workflow, parsed.rows, parsed.columns);
      if (report.validRows.length === 0 || report.invalidRows.length > 0) {
        const reason = report.invalidRows[0]?.message ?? "No valid compatible rows match the approved workflow schema.";
        throw new RequestError(400, reason);
      }

      const datasetId = randomUUID();
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO datasets (id, filename, format, selected_sheet, sheets_json, columns_json, row_count, rows_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        datasetId,
        parsed.filename,
        parsed.format,
        parsed.selectedSheet,
        JSON.stringify(parsed.sheets),
        JSON.stringify(parsed.columns),
        parsed.rowCount,
        JSON.stringify(parsed.rows),
        now,
      );

      db.prepare(`
        INSERT INTO automation_watched_files (
          id, automation_id, file_path, file_hash, file_size, status, dataset_id, detail, processed_at
        ) VALUES (?, ?, ?, ?, ?, 'processed', ?, ?, ?)
      `).run(
        randomUUID(),
        params.automationId,
        entry.name,
        hash,
        bytes.length,
        datasetId,
        `Detected ${parsed.rowCount} rows (${report.validRows.length} valid, ${report.invalidRows.length} invalid).`,
        now,
      );

      detectedDatasets.push({ id: datasetId, filename: parsed.filename, rowCount: parsed.rowCount });
      emitEvent("dataset.detected", `Detected new dataset "${parsed.filename}" (${parsed.rowCount} rows) in watch folder "${basename(fullPath)}".`);
    } catch (error) {
      const reason = error instanceof Error ? error.message.slice(0, 180) : "Dataset failed validation.";
      await quarantineFile(filePath, fullPath);
      db.prepare(`
        INSERT OR IGNORE INTO automation_watched_files (
          id, automation_id, file_path, file_hash, file_size, status, detail, processed_at
        ) VALUES (?, ?, ?, ?, ?, 'quarantined', ?, ?)
      `).run(randomUUID(), params.automationId, entry.name, hash, bytes.length, reason, new Date().toISOString());

      quarantinedFiles.push({ filename: entry.name, reason });
      emitEvent("dataset.quarantined", `Quarantined ${entry.name}: ${reason}`, { severity: "warn" });
      createNotification({
        automationId: params.automationId,
        channel: "in_app",
        title: `Quarantined invalid dataset · ${entry.name}`,
        body: reason,
      });
    }
  }

  return { detectedDatasets, quarantinedFiles, skippedCount };
}
