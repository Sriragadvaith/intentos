import { randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { z } from "zod";
import { getDb } from "./db";
import { RequestError } from "./http";
import { demoOrigin } from "./origin";
import { demoPortalIds, portalPath, portals, type PortalId } from "./portals";

export const profileOperation = z.enum(["navigate", "click", "fill", "select", "check", "wait", "read_text", "extract", "verify"]);

export const websiteProfileSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{1,48}$/),
  name: z.string().trim().min(2).max(80),
  origin: z.string().url(),
  allowedPaths: z.array(z.string().startsWith("/").max(120)).min(1).max(12),
  allowedOperations: z.array(profileOperation).min(1),
  authRequired: z.boolean(),
  recordingAllowed: z.boolean(),
  maxRows: z.number().int().min(1).max(250),
  verificationMode: z.enum(["persisted-receipt", "dom-status"]),
  requireApproval: z.literal(true),
  externalEnabled: z.boolean(),
  isBuiltin: z.boolean(),
});

export type WebsiteProfile = z.infer<typeof websiteProfileSchema>;

function isPrivateOrReservedIp(ip: string): boolean {
  if (ip === "127.0.0.1" || ip === "::1") return false; // Explicit loopback is handled by origin policy.
  if (isIP(ip) === 4) {
    const parts = ip.split(".").map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // Cloud metadata / link-local
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    return false;
  }
  if (isIP(ip) === 6) {
    const lower = ip.toLowerCase();
    return lower === "::" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80") || lower.startsWith("::ffff:127.") || lower.startsWith("::ffff:10.") || lower.startsWith("::ffff:169.254.");
  }
  return true;
}

export async function validateProfileOriginSafety(rawOrigin: string, allowExternal = false): Promise<string> {
  let url: URL;
  try {
    url = new URL(rawOrigin);
  } catch {
    throw new RequestError(400, "Origin must be a valid HTTP/HTTPS URL.");
  }
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new RequestError(400, "Profile origin must not include credentials, path, query, or hash.");
  }
  const configured = demoOrigin();
  const isLoopback = url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname);
  if (isLoopback) {
    if (url.origin !== configured) {
      throw new RequestError(403, `Loopback origin must match configured DEMO_ORIGIN (${configured}).`);
    }
    return url.origin;
  }
  if (!allowExternal || process.env.INTENTOS_ENABLE_EXTERNAL_PROFILES !== "true") {
    throw new RequestError(403, "External website automation is disabled by default until security review is enabled.");
  }
  if (url.protocol !== "https:") {
    throw new RequestError(400, "External website profiles require HTTPS.");
  }
  if (isIP(url.hostname)) {
    if (isPrivateOrReservedIp(url.hostname)) {
      throw new RequestError(403, "Private, link-local, or metadata IP destinations are blocked.");
    }
    return url.origin;
  }
  try {
    const resolved = await lookup(url.hostname, { all: true });
    if (!resolved.length || resolved.some((entry) => isPrivateOrReservedIp(entry.address) || entry.address === "127.0.0.1" || entry.address === "::1")) {
      throw new RequestError(403, "Hostname resolved to a blocked local or private network address.");
    }
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError(400, "Could not resolve profile hostname safely.");
  }
  return url.origin;
}

export function builtinProfiles(): WebsiteProfile[] {
  const origin = demoOrigin();
  return ([...demoPortalIds] satisfies PortalId[]).map((id) => ({
    id,
    name: portals[id].title,
    origin,
    allowedPaths: [portalPath(id)],
    allowedOperations: ["navigate", "click", "fill", "select", "check", "wait", "read_text", "verify"],
    authRequired: false,
    recordingAllowed: true,
    maxRows: 250,
    verificationMode: "persisted-receipt",
    requireApproval: true,
    externalEnabled: false,
    isBuiltin: true,
  }));
}

export function ensureBuiltinProfiles() {
  const db = getDb();
  const count = (db.prepare("SELECT COUNT(*) AS n FROM website_profiles WHERE is_builtin = 1").get() as { n: number }).n;
  if (count >= demoPortalIds.length) return;
  const now = new Date().toISOString();
  for (const profile of builtinProfiles()) {
    db.prepare(`
      INSERT INTO website_profiles (
        id, name, origin, allowed_paths_json, allowed_operations_json,
        auth_required, recording_allowed, max_rows, verification_mode,
        require_approval, external_enabled, is_builtin, config_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        origin = excluded.origin,
        allowed_paths_json = excluded.allowed_paths_json,
        allowed_operations_json = excluded.allowed_operations_json,
        config_json = excluded.config_json,
        updated_at = excluded.updated_at
    `).run(
      profile.id,
      profile.name,
      profile.origin,
      JSON.stringify(profile.allowedPaths),
      JSON.stringify(profile.allowedOperations),
      profile.authRequired ? 1 : 0,
      profile.recordingAllowed ? 1 : 0,
      profile.maxRows,
      profile.verificationMode,
      1,
      0,
      1,
      JSON.stringify(profile),
      now,
      now,
    );
  }
}

export function listProfiles(): WebsiteProfile[] {
  ensureBuiltinProfiles();
  const db = getDb();
  const rows = db.prepare("SELECT config_json FROM website_profiles ORDER BY is_builtin DESC, name ASC").all() as Array<{
    config_json: string;
  }>;
  return rows.map((row) => JSON.parse(row.config_json) as WebsiteProfile);
}

export async function registerWebsiteProfile(input: {
  name: string;
  origin: string;
  allowedPaths: string[];
  authRequired?: boolean;
  recordingAllowed?: boolean;
  maxRows?: number;
  userConsent: boolean;
}): Promise<WebsiteProfile> {
  if (!input.userConsent) {
    throw new RequestError(400, "Explicit user consent is required to register a website profile.");
  }
  ensureBuiltinProfiles();
  const safeOrigin = await validateProfileOriginSafety(input.origin, false);
  const slug = input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 36) || `site-${randomUUID().slice(0, 8)}`;
  const profile = websiteProfileSchema.parse({
    id: `${slug}-${randomUUID().slice(0, 6)}`,
    name: input.name,
    origin: safeOrigin,
    allowedPaths: input.allowedPaths,
    allowedOperations: ["navigate", "click", "fill", "select", "check", "wait", "read_text", "extract", "verify"],
    authRequired: Boolean(input.authRequired),
    recordingAllowed: input.recordingAllowed ?? true,
    maxRows: Math.min(250, Math.max(1, input.maxRows ?? 50)),
    verificationMode: "dom-status",
    requireApproval: true,
    externalEnabled: false,
    isBuiltin: false,
  });
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO website_profiles (
      id, name, origin, allowed_paths_json, allowed_operations_json,
      auth_required, recording_allowed, max_rows, verification_mode,
      require_approval, external_enabled, is_builtin, config_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    profile.id,
    profile.name,
    profile.origin,
    JSON.stringify(profile.allowedPaths),
    JSON.stringify(profile.allowedOperations),
    profile.authRequired ? 1 : 0,
    profile.recordingAllowed ? 1 : 0,
    profile.maxRows,
    profile.verificationMode,
    1,
    0,
    0,
    JSON.stringify(profile),
    now,
    now,
  );
  return profile;
}
