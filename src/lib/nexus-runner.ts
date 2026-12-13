import { RequestError } from "./http";
import { chromium, type Page } from "playwright";
import { request as secure } from "node:https";
import { request as local } from "node:http";
import { randomUUID } from "node:crypto";
import {
  clean,
  database,
  digest,
  fields,
  pin,
  requireSafe,
  siteFor,
  validatePlan,
  type Site,
  type Plan,
} from "./nexus";

type Row = Record<string, string>;
export async function isolated(site: Site) {
  const address = await pin(site);
  const browser = await chromium.launch({
    headless: !site.login,
    args: [
      "--host-resolver-rules=MAP * ~NOTFOUND",
      "--disable-background-networking",
      "--disable-quic",
    ],
  });
  try {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      acceptDownloads: false,
      serviceWorkers: "block",
    });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const gate = {
      get: site.login ?? "",
      post: site.login ?? "",
      sent: false,
      loginDone: false,
    };
    await context.routeWebSocket("**/*", (socket) => socket.close());
    await context.route("**/*", async (route) => {
      try {
        const req = route.request(),
          method = req.method(),
          post = method === "POST";
        const path = post ? gate.post : gate.get;
        if (
          !path ||
          (path !== site.login && !site.paths.includes(path)) ||
          req.url() !== site.origin + path ||
          (!post && method !== "GET") ||
          !req.isNavigationRequest() ||
          req.frame() !== page.mainFrame()
        )
          return await route.abort();
        // Consume the exact request grant before yielding to another route handler.
        if (post) gate.post = "";
        else gate.get = "";
        const headers = await req.allHeaders();
        if (
          post &&
          headers["content-type"] !== "application/x-www-form-urlencoded"
        )
          return await route.abort();
        if (post) gate.sent = true;
        // Fixed-address transport only. Never follow redirects or let the page load subresources.
        const result = await new Promise<{ body: Buffer; cookies: string[] }>(
          (resolve, reject) => {
            const url = new URL(site.origin);
            const transport = url.protocol === "https:" ? secure : local;
            const incoming = transport(
              {
                hostname: address,
                port: url.port || 443,
                servername: url.hostname,
                path,
                method,
                agent: false,
                headers: {
                  host: url.host,
                  ...(headers.cookie ? { cookie: headers.cookie } : {}),
                  ...(post
                    ? {
                        "content-type": headers["content-type"],
                        origin: site.origin,
                      }
                    : {}),
                },
              },
              (response) => {
                if (
                  response.statusCode !== 200 ||
                  !/^text\/html\b/i.test(response.headers["content-type"] ?? "")
                ) {
                  response.destroy();
                  reject(Error());
                  return;
                }
                const chunks: Buffer[] = [];
                let size = 0;
                response.on("data", (chunk: Buffer) => {
                  if ((size += chunk.length) > 1048576)
                    response.destroy(Error());
                  else chunks.push(chunk);
                });
                response.on("error", reject);
                response.on("end", () =>
                  resolve({
                    body: Buffer.concat(chunks),
                    cookies: response.headers["set-cookie"] ?? [],
                  }),
                );
              },
            );
            incoming.on("error", reject);
            incoming.setTimeout(5000, () => incoming.destroy(Error()));
            incoming.end(post ? req.postDataBuffer() : undefined);
          },
        );
        await route.fulfill({
          status: 200,
          body: result.body,
          headers: {
            "content-type": "text/html; charset=utf-8",
            "content-security-policy":
              "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
            ...(result.cookies.length
              ? { "set-cookie": result.cookies.join("\n") }
              : {}),
          },
        });
        if (post && path === site.login) gate.loginDone = true;
      } catch {
        await route.abort().catch(() => {});
      }
    });
    if (site.login) await page.goto(site.origin + site.login);
    return { page, browser, gate };
  } catch (e) {
    await browser.close();
    throw e;
  }
}
type Session = Awaited<ReturnType<typeof isolated>>;
const sessions = new Map<
  string,
  { session: Session; siteId: string; timer: ReturnType<typeof setTimeout> }
>();
export async function login(siteId: string) {
  const site = siteFor(siteId);
  requireSafe(site.login && sessions.size < 3);
  const session = await isolated(site),
    key = randomUUID();
  const timer = setTimeout(() => {
    sessions.delete(key);
    void session.browser.close();
  }, 180000);
  sessions.set(key, { session, siteId, timer });
  return key;
}
export function revokeSessions(siteId: string) {
  for (const [key, entry] of sessions)
    if (entry.siteId === siteId) {
      clearTimeout(entry.timer);
      sessions.delete(key);
      void entry.session.browser.close();
    }
}
async function fill(page: Page, p: Plan, row: Row) {
  let repairs = 0;
  for (const target of fields(p)) {
    const control =
      target.kind === "select"
        ? page.getByRole("combobox", { name: target.label, exact: true })
        : page.getByLabel(target.label, { exact: true });
    requireSafe(
      (await control.count()) === 1 &&
        (await control.isVisible()) &&
        (await control.isEditable()),
      "Paused. Review missing or ambiguous field.",
    );
    const info = await control.evaluate((el) => {
      const e = el as HTMLInputElement;
      return {
        soleForm:
          !!e.form &&
          document.forms.length === 1 &&
          document.forms[0] === e.form,
        id: e.id,
        name: e.name,
        kind: e.tagName === "SELECT" ? "select" : e.type,
        descriptor: [e.id, e.name, e.autocomplete, e.placeholder]
          .join(" ")
          .trim(),
      };
    });
    requireSafe(
      info.soleForm &&
        info.kind === target.kind &&
        !!info.name &&
        clean(info.descriptor) &&
        (!target.name || target.name === info.name),
      "Field type or identity changed. Review the recording.",
    );
    if (target.id && info.id !== target.id) {
      requireSafe(
        target.name === info.name,
        "Paused. No second identifier for recovery.",
      );
      repairs++;
    }
    const value = row[target.label];
    if (target.kind === "checkbox")
      await control.setChecked(value.toLowerCase() === "true");
    else if (target.kind === "select")
      await control.selectOption({ label: value });
    else await control.fill(value);
  }
  return repairs;
}
async function status(page: Page, p: Plan) {
  const locator = page.getByRole("status");
  requireSafe(
    (await locator.count()) === 1 && (await locator.isVisible()),
    "No unique status.",
  );
  const text = (await locator.innerText()).trim();
  requireSafe(
    text === p.result ||
      (p.extract &&
        text.startsWith(p.result + " ") &&
        text.length <= 150 &&
        clean(text)),
    "Unexpected status.",
  );
  return p.extract ? text : undefined;
}
export async function execute(p: Plan, rows: Row[], key?: string) {
  const site = siteFor(p.siteId);
  validatePlan(p, site);
  const saved = key ? sessions.get(key) : undefined;
  requireSafe(
    !key || (site.login && saved?.siteId === p.siteId),
    "Session does not belong to this website.",
  );
  if (site.login) {
    requireSafe(
      saved && saved.siteId === p.siteId && saved.session.gate.loginDone,
      "Complete manual login first.",
    );
    clearTimeout(saved.timer);
    sessions.delete(key!);
  }
  const { browser, page, gate } = saved?.session ?? (await isolated(site));
  const results = [];
  try {
    for (const row of rows) {
      let claim = "",
        repairs = 0,
        phase = "navigation";
      gate.sent = false;
      gate.post = "";
      try {
        siteFor(p.siteId);
        const last = p.recording.actions.at(-1)!;
        const hash = digest([
          site.origin,
          last.action === "submit" ? last.path : "",
          fields(p)
            .map((f) => [f.name || f.label, row[f.label]])
            .sort(),
        ]);
        if (
          last.action === "submit" &&
          database()
            .prepare("SELECT 1 FROM nexus_claims WHERE digest=?")
            .get(hash)
        ) {
          results.push({
            state: "skipped",
            reason: "Already submitted or awaiting reconciliation",
          });
          continue;
        }
        for (const a of p.recording.actions)
          if (a.action === "navigate") {
            gate.get = a.path;
            const res = await page.goto(site.origin + a.path);
            requireSafe(res?.ok() && page.url() === site.origin + a.path);
            requireSafe(
              !(await page
                .locator(
                  'iframe,[name*="captcha" i],[id*="captcha" i],form input[type=password]',
                )
                .count()) &&
                !/captcha|verify you are human|access denied/i.test(
                  await page.locator("body").innerText(),
                ),
              "Restricted page.",
            );
          }
        phase = "fields";
        repairs = await fill(page, p, row);
        if (last.action === "submit") {
          phase = "submit";
          const button = page.getByRole("button", {
            name: last.label,
            exact: true,
          });
          requireSafe(
            (await button.count()) === 1 && (await button.isVisible()),
          );
          const names = await button.evaluate((el) => {
            const b = el as HTMLButtonElement,
              f = b.form;
            if (
              b.name ||
              !f ||
              f.method !== "post" ||
              b.type !== "submit" ||
              b.hasAttribute("formaction") ||
              b.hasAttribute("formmethod") ||
              f.target ||
              b.formTarget ||
              !f.checkValidity() ||
              Array.from(f.elements).some((e) =>
                e.matches(
                  "input[type=hidden],input[type=password],input[type=file],[dirname]",
                ),
              )
            )
              return null;
            return {
              url: f.action,
              fields: Array.from(f.elements)
                .filter((e) => e !== b && e.hasAttribute("name"))
                .map((e) => e.getAttribute("name"))
                .sort(),
            };
          });
          requireSafe(
            names &&
              names.url === site.origin + last.path &&
              JSON.stringify(names.fields) ===
                JSON.stringify(
                  fields(p)
                    .map((f) => f.name)
                    .sort(),
                ),
            "Review changed form destination or additional controls.",
          );
          siteFor(p.siteId);
          if (
            !database()
              .prepare("INSERT OR IGNORE INTO nexus_claims VALUES(?,?,?)")
              .run(hash, "pending", Date.now()).changes
          ) {
            results.push({ state: "skipped" });
            continue;
          }
          claim = hash;
          gate.post = last.path;
          const [response] = await Promise.all([
            page.waitForNavigation({ waitUntil: "domcontentloaded" }),
            button.click(),
          ]);
          requireSafe(
            gate.sent &&
              response?.ok() &&
              response.request().method() === "POST" &&
              page.url() === site.origin + last.path,
          );
        }
        phase = "verification";
        const output = await status(page, p);
        if (claim)
          database()
            .prepare("UPDATE nexus_claims SET state='verified' WHERE digest=?")
            .run(claim);
        results.push({ state: "verified", repairs, output });
      } catch (error) {
        if (claim && !gate.sent)
          database()
            .prepare("DELETE FROM nexus_claims WHERE digest=?")
            .run(claim);
        results.push({
          state: "paused",
          repairs,
          phase,
          reason:
            error instanceof RequestError
              ? error.message
              : gate.sent
                ? "Unconfirmed submission. Check the website before retrying."
                : "Review the website, permissions and field identities.",
        });
        break;
      }
    }
    return results;
  } finally {
    await browser.close();
  }
}
