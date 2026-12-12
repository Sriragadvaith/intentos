import { buildXlsxBuffer } from "../helpers/xlsx";
import { test, expect, chromium } from "@playwright/test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
const origin = "http://127.0.0.1:3197";
test("Nexus isolated website onboarding, scoped extension and approved replay", async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(120000);
  page.setDefaultTimeout(8000);
  let changed = false,
    ambiguous = false;
  const received: string[] = [];
  const server = createServer((req, res) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    if (req.url === "/start")
      return res.end(
        '<a href="/entry">New asset</a><div role="status">Ready for assets</div>',
      );
    if (req.url === "/save" && req.method === "POST") {
      let body = "";
      req.on("data", (d) => (body += d));
      req.on("end", () => {
        received.push(body);
        res.end('<div role="status">Asset stored</div>');
      });
      return;
    }
    res.end(
      (ambiguous ? "<label>Asset title<input name=other></label>" : "") +
        '<form method="post" action="/save"><label>Asset title<input name="asset" id="' +
        (changed ? "revised" : "original") +
        '" required></label><label>Zone<select name="zone"><option>A</option><option>B</option></select></label><label>Available<input name="listed" type="checkbox"></label><button>Save asset</button></form><input type="password" aria-label="Password">',
    );
  });
  await new Promise<void>((ok, fail) =>
    server.once("error", fail).listen(3197, "127.0.0.1", ok),
  );
  const ext = resolve("extension");
  try {
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      headless: true,
      args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext],
    });
    try {
      const [tab] = context.pages();
      await tab.goto(origin + "/start");
      const worker =
        context.serviceWorkers()[0] ??
        (await context.waitForEvent("serviceworker"));
      const popup = await context.newPage();
      await popup.goto(new URL("/popup.html", worker.url()).href);
      await popup.getByText("My Websites", {exact:true}).click();
      await popup.locator("#urls").fill(origin + "/entry");
      await tab.bringToFront();
      const grant = () =>
        popup.locator("#grant").evaluate((b: HTMLButtonElement) => b.click());
      await grant();
      await expect(popup.locator("#error")).not.toBeEmpty();
      await popup
        .locator("#urls")
        .evaluate(
          (e: HTMLTextAreaElement, value) => (e.value = value),
          ["/start", "/entry", "/save"].map((p) => origin + p).join("\n"),
        );
      await grant();
      await expect(popup.getByRole("status")).toContainText("Recording");
      await tab.getByText("New asset").click();
      await expect(popup.getByRole("status")).toContainText("2 actions");
      await tab.getByLabel("Password").fill("sensitive-sample");
      await tab.getByLabel("Asset title").fill("Private demo");
      await tab.getByLabel("Zone").press("ArrowDown");
      await tab.getByLabel("Available").check();
      await tab.getByText("Save asset").click();
      await expect(popup.getByRole("status")).toContainText("Stopped");
      const [dl] = await Promise.all([
        popup.waitForEvent("download"),
        popup.locator("#export").click(),
      ]);
      const raw = await readFile(await dl.path(), "utf8");
      expect(raw).not.toMatch(/Private demo|sensitive-sample|Password/i);
      const recording = JSON.parse(raw);
      expect(
        recording.actions.map((a: { action: string }) => a.action),
      ).toEqual(["navigate", "navigate", "field", "field", "field", "submit"]);

      const api = (data: object) =>
        request.post("/api/nexus", { headers: { origin: baseURL! }, data });
      const site = {
        origin,
        name: "Asset lab",
        paths: ["/start", "/entry", "/save"],
        consent: true,
      };
      expect(
        (
          await api({ op: "register", site: { ...site, consent: false } })
        ).status(),
      ).toBe(400);

      await page.goto("/websites");
      await page.getByLabel("Website name").fill(site.name);
      await page
        .getByLabel("Allowed URLs")
        .fill(site.paths.map((p) => origin + p).join("\n"));
      await page.getByLabel("I have permission").check();
      await page.getByRole("button", { name: "Register website" }).click();
      await expect(page.getByText(/Operator allowlist active/)).toBeVisible();
      const siteId = await page
        .getByRole("combobox", { name: "Authorized website", exact: true })
        .inputValue();
      await page.getByLabel("Import website recording").setInputFiles({
        name: "demo.json",
        mimeType: "application/json",
        buffer: Buffer.from(raw),
      });
      await page.getByLabel("Website dataset").setInputFiles({
        name: "demo.json",
        mimeType: "application/json",
        buffer: Buffer.from(
          JSON.stringify([
            { "Asset title": "Bench", Zone: "B", Available: "true" },
          ]),
        ),
      });
      await expect(page.getByLabel("Asset title · text")).toHaveValue(
        "Asset title",
      );
      await page
        .getByLabel("Workflow name", { exact: true })
        .fill("Register equipment");
      await page.getByLabel("Expected status").fill("Asset stored");
      await page.getByRole("button", { name: "Save workflow" }).click();
      await expect(page.getByText("Workflow saved.")).toBeVisible();
      await page.getByRole("button", { name: "Duplicate workflow" }).click();
      await expect(
        page.getByLabel("Workflow name", { exact: true }),
      ).toHaveValue("Register equipment copy");
      await page.getByRole("button", { name: "Dry run" }).click();
      await expect(
        page.getByText("Review exact actions and rows"),
      ).toBeVisible();
      expect(received).toHaveLength(1);
      await page.getByRole("button", { name: /Approve and execute/ }).click();
      await expect(page.getByText(/Row 1 · verified/)).toBeVisible({
        timeout: 15000,
      });
      expect(received.pop()).toEqual("asset=Bench&zone=B&listed=on");
      await page.setViewportSize({ width: 390, height: 844 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: ".test-data/nexus-mobile.png",
        fullPage: true,
      });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.screenshot({
        path: ".test-data/nexus-desktop.png",
        fullPage: true,
      });
      await page.goto("/command-prompt");
      await page
        .getByRole("combobox", { name: "Authorized website", exact: true })
        .selectOption(siteId);
      await page
        .getByLabel("Saved website workflow")
        .selectOption({ label: "Register equipment" });
      await expect(page.getByLabel("Website instruction")).toBeVisible();

      expect(siteId).toBeTruthy();
      let workflow = {
        siteId,
        name: "Add assets",
        recording,
        bindings: ["Title", "Area", "Ready"],
        result: "Asset stored",
        extract: true,
      };
      const file = {
        filename: "assets.csv",
        csv: "Title,Area,Ready\nDesk,B,true\nTable,A,false",
      };
      const workbook = buildXlsxBuffer([
        {
          name: "Assets",
          rows: [
            ["Title", "Area", "Ready"],
            ["Desk", "B", "true"],
            ["Table", "A", "false"],
          ],
        },
      ]);
      await page
        .getByLabel("Website dataset")
        .setInputFiles({
          name: "equipment.xlsx",
          mimeType:
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          buffer: workbook,
        });
      await expect(
        page
          .getByLabel("Asset title · text")
          .locator("option", { hasText: /^Title$/ }),
      ).toHaveCount(1);
      if (process.env.NEXUS_LIVE === "1") {
        await page
          .getByLabel("Website instruction")
          .fill(
            "Register assets using Title for Asset title, Area for Zone and Ready for Available.",
          );
        const [answer] = await Promise.all([
          page.waitForResponse(
            (r) =>
              r.url().endsWith("/api/nexus") &&
              r.request().method() === "POST" &&
              r.request().postDataJSON().op === "generate",
            { timeout: 45000 },
          ),
          page.getByRole("button", { name: "Generate with Nebius" }).click(),
        ]);
        expect(answer.ok()).toBeTruthy();
        const proposal = await answer.json();
        expect(proposal.bindings).toEqual(workflow.bindings);
        await expect(page.getByLabel("Asset title · text")).toHaveValue(
          "Title",
        );
        workflow = { ...proposal, extract: true };
      }
      const mapped = await api({
        op: "preview",
        workflow,
        file: {
          filename: "equipment.xlsx",
          base64: workbook.toString("base64"),
        },
      });
      expect((await mapped.json()).rows).toHaveLength(2);
      expect((await api({ op: "save", workflow })).ok()).toBeTruthy();
      const preview = async () => {
        const response = await api({ op: "preview", workflow, file });
        expect(response.ok()).toBeTruthy();
        return response.json();
      };
      const { ticket, rows } = await preview();
      expect(rows).toHaveLength(2);
      expect(received).toHaveLength(1);
      expect(
        (await api({ op: "execute", ticket, approved: false })).status(),
      ).toBe(400);
      changed = true;
      const execute = async (ticket: string) =>
        (await api({ op: "execute", ticket, approved: true })).json();
      const run = await execute(ticket);
      expect(run.results).toEqual(
        Array(2).fill({
          state: "verified",
          repairs: 1,
          output: "Asset stored",
        }),
      );
      expect(received.slice(1)).toEqual([
        "asset=Desk&zone=B&listed=on",
        "asset=Table&zone=A",
      ]);
      expect((await execute(ticket)).error).toBeTruthy();
      expect(
        (await execute((await preview()).ticket)).results.map(
          (r: { state: string }) => r.state,
        ),
      ).toEqual(["skipped", "skipped"]);
      expect(received).toHaveLength(3);

      file.csv = "Title,Area,Ready\nShelf,B,true";
      ambiguous = true;
      expect((await execute((await preview()).ticket)).results[0].state).toBe(
        "paused",
      );
      expect(received).toHaveLength(3);
      ambiguous = false;
      workflow.result = "Different confirmation";
      expect((await execute((await preview()).ticket)).results[0].state).toBe(
        "paused",
      );
      expect((await execute((await preview()).ticket)).results[0].state).toBe(
        "skipped",
      );
      expect(received).toHaveLength(4);
      const readOnly = {
        ...workflow,
        recording: {
          version: 2,
          origin,
          actions: [{ action: "navigate", path: "/start" }],
        },
        bindings: [],
        result: "Ready",
      };
      const readPreview = await (
        await api({ op: "preview", workflow: readOnly })
      ).json();
      expect((await execute(readPreview.ticket)).results[0]).toMatchObject({
        state: "verified",
        output: "Ready for assets",
      });

      const revoked = await preview();
      await api({ op: "revoke", id: siteId });
      expect((await execute(revoked.ticket)).error).toBeTruthy();

      expect((await api({ op: "preview", workflow, file })).status()).toBe(400);
    } finally {
      await context.close();
    }
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("Nexus ephemeral manual session keeps the test cookie inside one browser", async () => {
  const { isolated } = await import("../../src/lib/nexus-runner");
  const env = { ...process.env };
  process.env.DEMO_ORIGIN = "http://127.0.0.1:3185";
  process.env.INTENTOS_NEXUS_LAB = "true";
  const visits: string[] = [];
  const server = createServer((req, res) => {
    visits.push(req.url!);
    res.setHeader("Content-Type", "text/html");
    if (req.url === "/login" && req.method === "POST") {
      res.setHeader(
        "Set-Cookie",
        "lab=approved; HttpOnly; Path=/; SameSite=Strict",
      );
      return res.end("Signed in");
    }
    if (req.url === "/login")
      return res.end(
        '<form action="/login" method="post"><button>Confirm lab session</button></form>',
      );
    res.end(req.headers.cookie === "lab=approved" ? "Signed in" : "Guest");
  });
  await new Promise<void>((ok, fail) =>
    server.once("error", fail).listen(3197, "127.0.0.1", ok),
  );
  const site = {
    origin,
    name: "Session lab",
    consent: true as const,
    paths: ["/area"],
  };
  try {
    const first = await isolated({ ...site, login: "/login" });
    try {
      await first.page
        .getByRole("button", { name: "Confirm lab session" })
        .click();
      await expect.poll(() => first.gate.loginDone).toBe(true);
      first.gate.get = "/area";
      await first.page.goto(origin + "/area");
      await expect(first.page.locator("body")).toHaveText("Signed in");
      await expect(first.page.goto(origin + "/other")).rejects.toThrow();
      expect(visits).not.toContain("/other");
    } finally {
      await first.browser.close();
    }
    const second = await isolated(site);
    try {
      second.gate.get = "/area";
      await second.page.goto(origin + "/area");
      await expect(second.page.locator("body")).toHaveText("Guest");
    } finally {
      await second.browser.close();
    }
  } finally {
    server.closeAllConnections();
    server.close();
    for (const name of ["DEMO_ORIGIN", "INTENTOS_NEXUS_LAB"]) {
      if (env[name] === undefined) delete process.env[name];
      else process.env[name] = env[name];
    }
  }
});
