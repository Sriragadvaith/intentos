import { randomBytes } from "node:crypto";
import { sameValues } from "./csv";
import type { PortalId } from "./portals";

export const approvalHeader = "x-intentos-approval";
interface Permit { portal: PortalId; values: Record<string, string>; expires: number }
const server = globalThis as typeof globalThis & { intentOSPermits?: Map<string, Permit> };
const permits = server.intentOSPermits ??= new Map<string, Permit>();

export function authorizeSubmission(portal: PortalId, values: Record<string, string>) {
  const token = randomBytes(32).toString("hex");
  permits.set(token, { portal, values, expires: Date.now() + 20_000 });
  return { token, close: () => permits.delete(token) };
}

export function consumeSubmission(token: string, portal: PortalId, values: Record<string, string>) {
  const permit = permits.get(token);
  if (!permit || permit.expires <= Date.now() || permit.portal !== portal || !sameValues(permit.values, values)) return false;
  permits.delete(token);
  return true;
}
