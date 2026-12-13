import { randomBytes } from "node:crypto";
import { sameValues } from "./csv";
import type { PortalId } from "./portals";

export const approvalHeader = "x-intentos-approval";
interface Permit { portal: PortalId; values: Record<string, string>; allowUpdate: boolean; expires: number }
const server = globalThis as typeof globalThis & { intentOSPermits?: Map<string, Permit> };
const permits = server.intentOSPermits ??= new Map<string, Permit>();

export function authorizeSubmission(portal: PortalId, values: Record<string, string>, allowUpdate = false) {
  const token = randomBytes(32).toString("hex");
  permits.set(token, { portal, values, allowUpdate, expires: Date.now() + 20_000 });
  return { token, close: () => permits.delete(token) };
}

export function consumeSubmissionPermit(token: string, portal: PortalId, values: Record<string, string>): { valid: boolean; allowUpdate: boolean } {
  const permit = permits.get(token);
  if (!permit || permit.expires <= Date.now() || permit.portal !== portal || !sameValues(permit.values, values)) {
    return { valid: false, allowUpdate: false };
  }
  permits.delete(token);
  return { valid: true, allowUpdate: permit.allowUpdate };
}

export function consumeSubmission(token: string, portal: PortalId, values: Record<string, string>) {
  return consumeSubmissionPermit(token, portal, values).valid;
}
