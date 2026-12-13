import { randomUUID } from "node:crypto";
import { getDb } from "./db";
import type { SemanticFingerprint } from "./observer";
import type { PortalId } from "./portals";
import type { Binding, Workflow } from "./workflow";

export interface WorkflowVersionRecord {
  id: string;
  workflowId: string;
  revision: number;
  title: string;
  intent: string;
  steps: Workflow["steps"];
  note: string;
  createdAt: string;
}

export interface RecoveryMemoryRecord {
  id: string;
  portal: PortalId;
  workflowId?: string;
  originalId: string;
  fieldKey: string;
  actionType: string;
  replacementId: string;
  fingerprint?: SemanticFingerprint;
  strategy: string;
  confidence?: number;
  model?: string;
  reuseCount: number;
  createdAt: string;
  updatedAt: string;
}

function headerSignature(columns: string[]): string {
  return [...columns].map((c) => c.trim().toLowerCase()).sort().join("|");
}

export function saveApprovedMapping(portal: PortalId, columns: string[], mappings: Record<string, Binding>) {
  if (!columns.length) return;
  const db = getDb();
  const sig = headerSignature(columns);
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO column_mappings (id, portal, header_signature, mappings_json, approved_by_user, updated_at)
    VALUES (?, ?, ?, ?, 1, ?)
    ON CONFLICT(portal, header_signature) DO UPDATE SET
      mappings_json = excluded.mappings_json,
      approved_by_user = 1,
      updated_at = excluded.updated_at
  `).run(randomUUID(), portal, sig, JSON.stringify(mappings), now);
}

export function getApprovedMapping(portal: PortalId, columns: string[]): Record<string, Binding> | undefined {
  if (!columns.length) return undefined;
  const db = getDb();
  const row = db.prepare(`
    SELECT mappings_json FROM column_mappings WHERE portal = ? AND header_signature = ? AND approved_by_user = 1
  `).get(portal, headerSignature(columns)) as { mappings_json: string } | undefined;
  return row ? (JSON.parse(row.mappings_json) as Record<string, Binding>) : undefined;
}

export function saveRecoveryMemory(entry: {
  portal: PortalId;
  workflowId?: string;
  originalId: string;
  fieldKey: string;
  actionType: string;
  replacementId: string;
  fingerprint?: SemanticFingerprint;
  strategy: string;
  confidence?: number;
  model?: string;
}) {
  const db = getDb();
  const now = new Date().toISOString();
  const existing = db.prepare(`
    SELECT id FROM recovery_decisions
    WHERE portal = ? AND original_id = ? AND field_key = ? AND action_type = ? AND replacement_id = ?
    LIMIT 1
  `).get(entry.portal, entry.originalId, entry.fieldKey, entry.actionType, entry.replacementId) as { id: string } | undefined;

  if (existing) {
    db.prepare(`
      UPDATE recovery_decisions
      SET strategy = ?, confidence = ?, model = ?, fingerprint_json = ?, validated = 1, updated_at = ?
      WHERE id = ?
    `).run(
      entry.strategy,
      entry.confidence ?? null,
      entry.model ?? null,
      entry.fingerprint ? JSON.stringify(entry.fingerprint) : null,
      now,
      existing.id,
    );
    return existing.id;
  }

  const id = randomUUID();
  db.prepare(`
    INSERT INTO recovery_decisions (
      id, portal, workflow_id, original_id, field_key, action_type, replacement_id,
      fingerprint_json, strategy, confidence, model, validated, reuse_count, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)
  `).run(
    id,
    entry.portal,
    entry.workflowId ?? null,
    entry.originalId,
    entry.fieldKey,
    entry.actionType,
    entry.replacementId,
    entry.fingerprint ? JSON.stringify(entry.fingerprint) : null,
    entry.strategy,
    entry.confidence ?? null,
    entry.model ?? null,
    now,
    now,
  );
  return id;
}

export function findRecoveryMemory(portal: PortalId, originalId: string, fieldKey: string, actionType: string): RecoveryMemoryRecord[] {
  const db = getDb();
  const rows = db.prepare(`
    SELECT id, portal, workflow_id, original_id, field_key, action_type, replacement_id,
           fingerprint_json, strategy, confidence, model, reuse_count, created_at, updated_at
    FROM recovery_decisions
    WHERE portal = ? AND field_key = ? AND action_type = ? AND validated = 1
      AND (original_id = ? OR original_id != '')
    ORDER BY (original_id = ?) DESC, updated_at DESC
    LIMIT 10
  `).all(portal, fieldKey, actionType, originalId, originalId) as Array<{
    id: string; portal: PortalId; workflow_id: string | null; original_id: string; field_key: string;
    action_type: string; replacement_id: string; fingerprint_json: string | null; strategy: string;
    confidence: number | null; model: string | null; reuse_count: number; created_at: string; updated_at: string;
  }>;
  return rows.map((row) => ({
    id: row.id,
    portal: row.portal,
    ...(row.workflow_id ? { workflowId: row.workflow_id } : {}),
    originalId: row.original_id,
    fieldKey: row.field_key,
    actionType: row.action_type,
    replacementId: row.replacement_id,
    ...(row.fingerprint_json ? { fingerprint: JSON.parse(row.fingerprint_json) } : {}),
    strategy: row.strategy,
    ...(row.confidence !== null ? { confidence: row.confidence } : {}),
    ...(row.model ? { model: row.model } : {}),
    reuseCount: row.reuse_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export function markRecoveryReused(id: string) {
  const db = getDb();
  db.prepare("UPDATE recovery_decisions SET reuse_count = reuse_count + 1, updated_at = ? WHERE id = ?")
    .run(new Date().toISOString(), id);
}

export function listRecoveryMemory(portal?: PortalId): RecoveryMemoryRecord[] {
  const db = getDb();
  const rows = (portal
    ? db.prepare("SELECT * FROM recovery_decisions WHERE portal = ? ORDER BY updated_at DESC LIMIT 50").all(portal)
    : db.prepare("SELECT * FROM recovery_decisions ORDER BY updated_at DESC LIMIT 50").all()) as Array<{
    id: string; portal: PortalId; workflow_id: string | null; original_id: string; field_key: string;
    action_type: string; replacement_id: string; fingerprint_json: string | null; strategy: string;
    confidence: number | null; model: string | null; reuse_count: number; created_at: string; updated_at: string;
  }>;
  return rows.map((row) => ({
    id: row.id,
    portal: row.portal,
    ...(row.workflow_id ? { workflowId: row.workflow_id } : {}),
    originalId: row.original_id,
    fieldKey: row.field_key,
    actionType: row.action_type,
    replacementId: row.replacement_id,
    ...(row.fingerprint_json ? { fingerprint: JSON.parse(row.fingerprint_json) } : {}),
    strategy: row.strategy,
    ...(row.confidence !== null ? { confidence: row.confidence } : {}),
    ...(row.model ? { model: row.model } : {}),
    reuseCount: row.reuse_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export function listWorkflowVersions(workflowId: string): WorkflowVersionRecord[] {
  const db = getDb();
  const rows = db.prepare(`
    SELECT id, workflow_id, revision, title, intent, steps_json, note, created_at
    FROM workflow_versions WHERE workflow_id = ? ORDER BY revision DESC
  `).all(workflowId) as Array<{
    id: string; workflow_id: string; revision: number; title: string; intent: string;
    steps_json: string; note: string; created_at: string;
  }>;
  return rows.map((row) => ({
    id: row.id,
    workflowId: row.workflow_id,
    revision: row.revision,
    title: row.title,
    intent: row.intent,
    steps: JSON.parse(row.steps_json),
    note: row.note,
    createdAt: row.created_at,
  }));
}

export function compareWorkflowVersions(workflowId: string, fromRevision: number, toRevision: number) {
  const versions = listWorkflowVersions(workflowId);
  const from = versions.find((v) => v.revision === fromRevision);
  const to = versions.find((v) => v.revision === toRevision);
  if (!from || !to) return undefined;
  const changes: Array<{ step: number; field: string; before: string; after: string }> = [];
  const maxLen = Math.max(from.steps.length, to.steps.length);
  for (let i = 0; i < maxLen; i++) {
    const a = JSON.stringify(from.steps[i] ?? null);
    const b = JSON.stringify(to.steps[i] ?? null);
    if (a !== b) {
      const stepObj = to.steps[i] ?? from.steps[i];
      const field = stepObj && "target" in stepObj ? stepObj.target.field : stepObj?.action ?? `step-${i + 1}`;
      changes.push({ step: i + 1, field, before: a, after: b });
    }
  }
  return { workflowId, fromRevision, toRevision, changes };
}

export function restoreWorkflowVersion(workflowId: string, revision: number): Workflow | undefined {
  const db = getDb();
  const target = db.prepare(`
    SELECT title, intent, steps_json FROM workflow_versions WHERE workflow_id = ? AND revision = ?
  `).get(workflowId, revision) as { title: string; intent: string; steps_json: string } | undefined;
  const wf = db.prepare("SELECT * FROM workflows WHERE id = ?").get(workflowId) as {
    id: string; version: number; current_revision: number; source: Workflow["source"];
    recording_id: string | null; portal: PortalId; created_at: string;
  } | undefined;
  if (!target || !wf) return undefined;

  const now = new Date().toISOString();
  const nextRevision = wf.current_revision + 1;
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(`
      UPDATE workflows SET current_revision = ?, title = ?, intent = ?, steps_json = ?, updated_at = ? WHERE id = ?
    `).run(nextRevision, target.title, target.intent, target.steps_json, now, workflowId);
    db.prepare(`
      INSERT INTO workflow_versions (id, workflow_id, revision, title, intent, steps_json, note, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(randomUUID(), workflowId, nextRevision, target.title, target.intent, target.steps_json, `Restored from revision ${revision}`, now);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  return {
    version: 1,
    id: wf.id,
    createdAt: wf.created_at,
    source: wf.source,
    ...(wf.recording_id ? { recordingId: wf.recording_id } : {}),
    portal: wf.portal,
    title: target.title,
    intent: target.intent,
    steps: JSON.parse(target.steps_json),
  };
}
