import { randomUUID } from "node:crypto";
import { publicShowcase, showcaseUnavailable } from "@/lib/public-showcase";
import { z } from "zod";
import { allowRead, localJson, errorResponse } from "@/lib/http";
import {
  authorized,
  items,
  siteSchema,
  siteFor,
  validateSite,
  save,
  database,
  dataset,
  plan,
  validatePlan,
  requireSafe,
  fields,
  rowsFor,
  generate,
  label,
  type Plan,
} from "@/lib/nexus";
import { parseDataset } from "@/lib/datasets";
import { execute, login, revokeSessions } from "@/lib/nexus-runner";

const tickets = new Map<
  string,
  { workflow: Plan; rows: Record<string, string>[]; expires: number }
>();
const requestSchema = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("register"), site: siteSchema }),
  z.strictObject({ op: z.literal("revoke"), id: z.uuid() }),
  z.strictObject({ op: z.literal("login"), id: z.uuid() }),
  z.strictObject({ op: z.literal("columns"), file: dataset }),
  z.strictObject({
    op: z.literal("save"),
    workflow: plan,
    id: z.uuid().optional(),
  }),
  z.strictObject({
    op: z.literal("generate"),
    workflow: plan,
    instruction: label,
    columns: z.array(label).max(32),
  }),
  z.strictObject({
    op: z.literal("preview"),
    workflow: plan,
    file: dataset.optional(),
  }),
  z.strictObject({
    op: z.literal("execute"),
    ticket: z.uuid(),
    approved: z.literal(true),
    session: z.uuid().optional(),
  }),
]);
function json(value: unknown) {
  return Response.json(value, { headers: { "Cache-Control": "no-store" } });
}
export function GET(req: Request) {
  if (publicShowcase()) return showcaseUnavailable();
  try {
    allowRead(req);
    return json({
      sites: items("site").map((s) => ({
        ...s,
        enabled: authorized(s.origin),
      })),
      plans: items("plan"),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
export async function POST(req: Request) {
  if (publicShowcase()) return showcaseUnavailable();
  try {
    const raw = await localJson(req);
    if (
      raw &&
      typeof raw === "object" &&
      "op" in raw &&
      raw.op === "register"
    ) {
      const parsed = requestSchema.safeParse(raw);
      if (!parsed.success) {
        const key = parsed.error.issues[0]?.path[1];
        return Response.json(
          {
            error:
              key === "consent"
                ? "Confirm permission to register this website."
                : key === "paths"
                  ? "Use one to twelve exact page paths. Long identifiers are accepted only for Google Forms responder links."
                  : key === "name"
                    ? "Enter a short non-sensitive website name."
                    : key === "login"
                      ? "Use a separate, simple login path beginning with /."
                      : "Invalid website profile. Check the origin and required fields.",
          },
          { status: 400 },
        );
      }
    }
    const body = requestSchema.parse(raw);
    switch (body.op) {
      case "register":
        return json({ id: save("site", validateSite(body.site)) });
      case "revoke": {
        siteFor(body.id);
        revokeSessions(body.id);
        for (const [key, ticket] of tickets)
          if (ticket.workflow.siteId === body.id) tickets.delete(key);
        database()
          .prepare(
            "DELETE FROM nexus_items WHERE id=? OR (kind='plan' AND json_extract(data,'$.siteId')=?)",
          )
          .run(body.id, body.id);
        return json({ revoked: true });
      }
      case "login":
        return json({ session: await login(body.id) });
      case "columns":
        return json({
          columns: z
            .array(label)
            .parse((await parseDataset(body.file)).columns),
        });
      case "execute": {
        const ticket = tickets.get(body.ticket);
        tickets.delete(body.ticket);
        requireSafe(
          ticket && ticket.expires > Date.now(),
          "Approval expired or already used.",
        );
        return json({
          results: await execute(ticket.workflow, ticket.rows, body.session),
        });
      }
      default: {
        const p = validatePlan(body.workflow, siteFor(body.workflow.siteId));
        if (body.op === "generate")
          return json(await generate(p, body.columns, body.instruction));
        if (body.op === "save") return json({ id: save("plan", p, body.id) });
        const rows = await rowsFor(p, body.file);
        requireSafe(rows.length && fields(p).length === p.bindings.length);
        const ticket = randomUUID();
        requireSafe(tickets.size < 100, "Too many pending approvals.");
        tickets.set(ticket, {
          workflow: p,
          rows,
          expires: Date.now() + 180000,
        });
        setTimeout(() => tickets.delete(ticket), 180000).unref();
        return json({ ticket, workflow: p, rows });
      }
    }
  } catch (e) {
    return errorResponse(e);
  }
}
