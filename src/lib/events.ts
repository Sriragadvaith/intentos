import { randomUUID } from "node:crypto";
import { getDb } from "./db";

export type CortexEventType =
  | "recording.imported"
  | "workflow.generation.started"
  | "workflow.generation.completed"
  | "workflow.validation.passed"
  | "dataset.validated"
  | "mapping.proposed"
  | "approval.requested"
  | "execution.queued"
  | "execution.started"
  | "record.started"
  | "operation.completed"
  | "selector.failed"
  | "recovery.proposed"
  | "recovery.validated"
  | "recovery.failed"
  | "receipt.verified"
  | "duplicate.skipped"
  | "intervention.required"
  | "execution.completed"
  | "automation.created"
  | "automation.triggered"
  | "automation.paused"
  | "automation.completed"
  | "dataset.detected"
  | "dataset.quarantined"
  | "report.generated"
  | "workflow.chained";

export interface CortexEvent {
  seq: number;
  id: string;
  type: CortexEventType;
  jobId?: string;
  severity: "info" | "warn" | "error";
  message: string;
  payload?: Record<string, unknown>;
  at: string;
}

type Listener = (event: CortexEvent) => void;

const busGlobal = globalThis as typeof globalThis & {
  intentOSEventBus?: {
    seq: number;
    buffer: CortexEvent[];
    listeners: Set<Listener>;
  };
};

const bus = (busGlobal.intentOSEventBus ??= {
  seq: 0,
  buffer: [],
  listeners: new Set<Listener>(),
});

export function emitEvent(
  type: CortexEventType,
  message: string,
  options: { jobId?: string; severity?: "info" | "warn" | "error"; payload?: Record<string, unknown>; persist?: boolean } = {},
): CortexEvent {
  const event: CortexEvent = {
    seq: ++bus.seq,
    id: randomUUID(),
    type,
    ...(options.jobId ? { jobId: options.jobId } : {}),
    severity: options.severity ?? "info",
    message,
    ...(options.payload ? { payload: options.payload } : {}),
    at: new Date().toISOString(),
  };

  bus.buffer.push(event);
  if (bus.buffer.length > 500) bus.buffer.shift();

  if (options.persist !== false) {
    try {
      const db = getDb();
      db.prepare(`
        INSERT INTO audit_events (id, event_type, job_id, severity, message, payload_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        event.id,
        event.type,
        event.jobId ?? null,
        event.severity,
        event.message,
        event.payload ? JSON.stringify(event.payload) : null,
        event.at,
      );
    } catch {
      // Never fail execution if audit persistence is transiently locked.
    }
  }

  for (const listener of bus.listeners) {
    try {
      listener(event);
    } catch {
      // Isolate failing subscribers.
    }
  }
  return event;
}

export function listEventsSince(lastSeq = 0): CortexEvent[] {
  return bus.buffer.filter((event) => event.seq > lastSeq);
}

export function listRecentAuditEvents(limit = 40): Array<{ id: string; type: string; jobId?: string; severity: string; message: string; at: string }> {
  const db = getDb();
  const rows = db.prepare(`
    SELECT id, event_type, job_id, severity, message, created_at
    FROM audit_events
    ORDER BY created_at DESC
    LIMIT ?
  `).all(limit) as Array<{ id: string; event_type: string; job_id: string | null; severity: string; message: string; created_at: string }>;
  return rows.map((row) => ({
    id: row.id,
    type: row.event_type,
    ...(row.job_id ? { jobId: row.job_id } : {}),
    severity: row.severity,
    message: row.message,
    at: row.created_at,
  }));
}

export function subscribeEvents(listener: Listener): () => void {
  bus.listeners.add(listener);
  return () => {
    bus.listeners.delete(listener);
  };
}
