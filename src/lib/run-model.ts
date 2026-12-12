import type { PortalId } from "./portals";

export interface LogEntry {
  at: string;
  level: "info" | "warn" | "error";
  message: string;
}

export interface Recovery {
  row: number;
  step: number;
  target: string;
  attempt: number;
  result: "rejected" | "repaired" | "manual";
  strategy?: string;
  replacement?: string;
  detail: string;
  model?: string;
  elapsedMs?: number;
  confidence?: number;
  originalId?: string;
}

export interface Candidate {
  id: string;
  name: string;
  type: string;
}

export interface Intervention {
  row: number;
  step: number;
  target: string;
  reason: string;
  candidates: Candidate[];
  canResume: boolean;
}

export interface RunView {
  id: string;
  workflowId: string;
  title: string;
  portal: PortalId;
  status: "prepared" | "queued" | "running" | "paused" | "completed" | "failed" | "cancelled" | "interrupted";
  createdAt: string;
  total: number;
  verified: number;
  skipped: number;
  failed: number;
  updated?: number;
  durationMs?: number;
  automationId?: string;
  sourceDataset?: string;
  operationPolicy?: "create_only" | "create_and_update";
  logs: LogEntry[];
  recoveries: Recovery[];
  intervention?: Intervention;
}
