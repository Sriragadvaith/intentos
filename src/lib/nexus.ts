import { googleFormsOrigin, responderPath } from "./registration";
import { z } from "zod";
import { randomUUID, createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { getDb } from "./db";
import { safeText, hasSecretDescriptor } from "./privacy";
import { RequestError } from "./http";
import { completeJson } from "./nebius";
import { parseDataset } from "./datasets";

export function requireSafe(
  ok: unknown,
  reason = "Invalid or unauthorized operation.",
): asserts ok {
  if (!ok) throw new RequestError(400, reason);
}
export const clean = (s: string) =>
  !!s &&
  safeText(s, 300) === s &&
  !hasSecretDescriptor(s) &&
  !/cookie|sessionid|cvv|credit.card|card.number|captcha|bearer|authorization|csrf|private.key|^(__proto__|constructor|prototype)$/i.test(
    s,
  );
export const label = z.string().trim().min(1).max(100).refine(clean);
export const path = z
  .string()
  .regex(/^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]*$/)
  .max(120)
  .refine(clean)
  .refine((s) => !/[A-Za-z0-9_-]{32}/.test(s));
export const siteSchema = z.strictObject({
  name: label,
  origin: z.string().max(220),
  paths: z
    .array(z.union([path, z.string().regex(responderPath)]))
    .min(1)
    .max(12),
  login: path.optional(),
  consent: z.literal(true),
});
export type Site = z.infer<typeof siteSchema>;
const fixture = "http://127.0.0.1:3197";
function lab(origin: string) {
  return (
    origin === fixture &&
    process.env.DEMO_ORIGIN === "http://127.0.0.1:3185" &&
    process.env.INTENTOS_NEXUS_LAB === "true"
  );
}
export function authorized(origin: string) {
  return (
    origin !== googleFormsOrigin &&
    (lab(origin) ||
      (process.env.INTENTOS_ENABLE_EXTERNAL_PROFILES === "true" &&
        process.env.INTENTOS_NEXUS_ORIGINS?.split(",")
          .map((x) => x.trim())
          .includes(origin) === true))
  );
}
export function validateSite(site: Site) {
  requireSafe(
    site.paths.every((value) =>
      site.origin === googleFormsOrigin
        ? responderPath.test(value)
        : path.safeParse(value).success,
    ),
    "Use a valid responder link on Google Forms or a simple authorized path on other websites.",
  );
  requireSafe(
    lab(site.origin) ||
      (/^https:\/\/(?:[a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,24}$/.test(
        site.origin,
      ) &&
        new URL(site.origin).origin === site.origin &&
        !/\.(?:local|internal|localhost|home|lan|onion|arpa)$/.test(
          site.origin,
        )),
    "Use a public HTTPS origin without credentials, query, port or path.",
  );
  requireSafe(
    site.paths.every(
      (p) =>
        !/(?:login|signin|oauth|logout|signout|reset-password|session)/i.test(
          p,
        ),
    ),
    "Keep authentication pages outside automated scope.",
  );
  requireSafe(
    !site.login || !site.paths.includes(site.login),
    "Login must be separate from automated pages.",
  );
  return site;
}
export function publicV4(ip: string) {
  const [a, b] = ip.split(".").map(Number);
  return (
    /^\d+\.\d+\.\d+\.\d+$/.test(ip) &&
    a > 0 &&
    a < 224 &&
    ![10, 127].includes(a) &&
    !(a === 100 && b >= 64 && b < 128) &&
    !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b < 32) &&
    !(a === 192 && [0, 88, 168].includes(b)) &&
    !(a === 198 && [18, 19, 51].includes(b)) &&
    !(a === 203 && b === 0)
  );
}
export async function pin(site: Site) {
  validateSite(site);
  requireSafe(
    authorized(site.origin),
    "Execution is disabled for this origin.",
  );
  if (lab(site.origin)) return "127.0.0.1";
  const addresses = await lookup(new URL(site.origin).hostname, {
    all: true,
    family: 4,
  });
  requireSafe(
    addresses.length && addresses.every((a) => publicV4(a.address)),
    "Blocked network address.",
  );
  return addresses[0].address;
}
const field = z.strictObject({
  id: label.optional(),
  name: label.optional(),
  label,
  kind: z.enum([
    "text",
    "email",
    "number",
    "date",
    "textarea",
    "select",
    "checkbox",
    "radio",
  ]),
  option: label.optional(),
});
const action = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("navigate"), path }),
  z.strictObject({ action: z.literal("field"), target: field }),
  z.strictObject({ action: z.literal("submit"), label, path }),
]);
export const recording = z.strictObject({
  version: z.literal(2),
  origin: z.string(),
  actions: z.array(action).min(1).max(60),
});
export const plan = z.strictObject({
  name: label,
  siteId: z.uuid(),
  recording,
  bindings: z.array(label).max(50),
  result: label,
  extract: z.boolean(),
});
export type Plan = z.infer<typeof plan>;
export function fields(p: Plan) {
  return p.recording.actions
    .filter((a) => a.action === "field")
    .map((a) => a.target);
}
export function validatePlan(p: Plan, site: Site) {
  const steps = p.recording.actions;
  requireSafe(
    p.recording.origin === site.origin && steps[0].action === "navigate",
    "Recording origin or entry page mismatch.",
  );
  const seen = new Set<string>();
  for (const [i, a] of steps.entries()) {
    if (a.action !== "field")
      requireSafe(
        site.paths.includes(a.path),
        "Page is outside approved scope.",
      );
    if (a.action === "submit")
      requireSafe(
        i === steps.length - 1 && seen.size,
        "Only one final form submission is supported.",
      );
    if (a.action === "navigate")
      requireSafe(!seen.size, "Navigate before entering form fields.");
    if (a.action === "field") {
      requireSafe(site.origin===googleFormsOrigin || !!a.target.name, "Only named form fields can be replayed.");
      requireSafe(
        !seen.has(a.target.label),
        "Use unique accessible field names.",
      );
      seen.add(a.target.label);
    }
  }
  requireSafe(
    !seen.size || steps.at(-1)?.action === "submit",
    "Recorded inputs require a final form submission.",
  );
  requireSafe(p.bindings.length === seen.size, "Map every field.");
  return p;
}
export function database() {
  const db = getDb();
  db.exec(
    "CREATE TABLE IF NOT EXISTS nexus_items(id TEXT PRIMARY KEY,kind TEXT NOT NULL,data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS nexus_claims(digest TEXT PRIMARY KEY,state TEXT NOT NULL,created INTEGER NOT NULL)",
  );
  return db;
}
export function items(kind: "site" | "plan") {
  return (
    database()
      .prepare(
        "SELECT id,data FROM nexus_items WHERE kind=? ORDER BY rowid DESC",
      )
      .all(kind) as { id: string; data: string }[]
  ).map((r) => ({ id: r.id, ...JSON.parse(r.data) }));
}
export function siteFor(id: string) {
  const row = database()
    .prepare("SELECT data FROM nexus_items WHERE kind='site' AND id=?")
    .get(id);
  requireSafe(row, "Website permission was revoked.");
  return validateSite(siteSchema.parse(JSON.parse(String(row.data))));
}
export function save(
  kind: "site" | "plan",
  value: Site | Plan,
  id: string = randomUUID(),
) {
  database()
    .prepare(
      "INSERT INTO nexus_items VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE kind=excluded.kind",
    )
    .run(id, kind, JSON.stringify(value));
  return id;
}
export const dataset = z.strictObject({
  filename: z.string().max(180),
  csv: z.string().optional(),
  base64: z.string().optional(),
});
export async function rowsFor(p: Plan, file?: z.infer<typeof dataset>) {
  if (!p.bindings.length) return [{}];
  requireSafe(file, "Upload a dataset.");
  const data = await parseDataset(file);
  requireSafe(
    data.rows.length > 0 &&
      data.rows.length <= 25 &&
      data.columns.every((c) => label.safeParse(c).success),
    "Use 1–25 valid rows with safe headings.",
  );
  return data.rows.map((row) =>
    Object.fromEntries(
      fields(p).map((f, i) => {
        const column = p.bindings[i];
        requireSafe(
          Object.hasOwn(row, column) && clean(row[column]),
          "Missing or sensitive mapped value.",
        );
        const v = row[column];
        if (f.kind === "checkbox")
          requireSafe(
            /^(true|false)$/i.test(v),
            "Use true or false for checkboxes.",
          );
        return [f.label, v];
      }),
    ),
  );
}
export async function generate(
  p: Plan,
  columns: string[],
  instruction: string,
) {
  const targets = fields(p).map((f) => f.label);
  const out = await completeJson(
    "Name the demonstrated task and bind each field in order to one exact supplied column. Use the instruction only to clarify mapping. Return {name:string,bindings:string[]} with no other keys. Never add actions.",
    { instruction, targets, columns },
    z.strictObject({
      name: label,
      bindings: z.array(label).length(targets.length),
    }),
  );
  requireSafe(
    out.bindings.every((c) => columns.includes(c)),
    "AI mapping referenced an unknown column.",
  );
  return validatePlan({ ...p, ...out }, siteFor(p.siteId));
}
export function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
