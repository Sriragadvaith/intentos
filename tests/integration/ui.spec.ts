import { expect, test } from "@playwright/test";
import { screenshot } from "./helpers";
import { demoWorkflow } from "../../src/lib/workflow";

test("redesigned dashboard and portals work across desktop and mobile with zero console errors", async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1280, height: 800 });
  const response = await page.goto("/dashboard");
  expect(response?.headers()["x-frame-options"]).toBe("DENY");
  expect(response?.headers()["content-security-policy"]).toBe("frame-ancestors 'none'");
  expect(response?.headers()["x-content-type-options"]).toBe("nosniff");
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  for (const path of ["/demo/students", "/demo/inventory", "/api/intentos"]) {
    const result = await page.request.get(path);
    expect(result.status()).toBe(200);
    for (const key of ["x-frame-options", "content-security-policy", "x-content-type-options", "referrer-policy"]) {
      expect(result.headers()[key]).toBe(response?.headers()[key]);
    }
    expect(result.headers()["x-powered-by"]).toBeUndefined();
  }
  await expect(page.getByRole("heading", { name: "Teach once. Automate forever." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Website", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Command Center", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Demo Portals" })).toBeVisible();

  const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(desktopOverflow).toBe(false);

  // Import recording JSON and verify Export recording button
  const workflow = demoWorkflow("students");
  const recordingPayload = {
    version: 1,
    actions: workflow.steps
      .filter((s) => s.action !== "verify")
      .map((s) => (s.action === "type" || s.action === "select" ? { action: s.action, target: s.target, value: "Demo" } : s)),
  };
  await page.getByLabel("Import extension JSON").setInputFiles({
    name: "recording.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(recordingPayload)),
  });
  await expect(page.getByText("Recording imported.")).toBeVisible();
  const [recDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export recording" }).click(),
  ]);
  expect(recDownload.suggestedFilename()).toBe("intentos-recording.json");

  // Upload CSV and test Remove CSV
  await page.getByLabel("Upload CSV").setInputFiles("public/samples/students.csv");
  await expect(page.getByText("students.csv · 10 rows", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Remove CSV" }).click();
  await expect(page.getByText("students.csv · 10 rows", { exact: false })).toHaveCount(0);

  // Re-upload CSV, load demo template, save mapping, export workflow JSON, review & cancel preview
  await page.getByLabel("Upload CSV").setInputFiles("public/samples/students.csv");
  await page.getByRole("button", { name: "Load demo template" }).click();
  await expect(page.getByRole("button", { name: "Save mapping" })).toBeVisible();
  await page.getByLabel("Academic term static value").selectOption("Spring 2027");
  await expect(page.getByRole("button", { name: "Export workflow JSON" })).toBeDisabled();
  await page.getByRole("button", { name: "Save mapping" }).click();
  await expect(page.getByText("Mapping saved.")).toBeVisible();

  const [wfDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export workflow JSON" }).click(),
  ]);
  expect(wfDownload.suggestedFilename()).toBe("intentos-workflow.json");

  await screenshot(page, "redesigned-dashboard-desktop.png");

  await page.getByRole("button", { name: "Review submissions" }).click();
  await expect(page.getByRole("heading", { name: /Approve \d+ submissions/ })).toBeVisible();
  await page.getByRole("button", { name: "Cancel preview" }).click();
  await expect(page.getByRole("heading", { name: /Approve \d+ submissions/ })).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));

  // Mobile responsiveness on Dashboard
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { name: "Teach once. Automate forever." })).toBeVisible();
  const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(mobileOverflow).toBe(false);
  await screenshot(page, "redesigned-dashboard-mobile.png");
  await page.setViewportSize({ width: 320, height: 720 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);

  // Portals desktop & mobile
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/demo/students");
  await expect(page.getByRole("heading", { name: "Student registration" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await screenshot(page, "redesigned-students-portal.png");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await screenshot(page, "students-mobile.png");
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.goto("/demo/inventory");
  await expect(page.getByRole("heading", { name: "Inventory management" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await screenshot(page, "redesigned-inventory-portal.png");

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await screenshot(page, "inventory-mobile.png");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("cinematic website, workspace routes and lightweight fallback remain usable", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /TEACH ONCE/ })).toBeVisible();
  await page.screenshot({ path: ".test-data/cinematic-website-desktop.png", fullPage: true, animations: "disabled" });
  await page.getByRole("link", { name: /Launch IntentOS/ }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  for (const path of ["recorder","intelligence","workflows","datasets","execution","self-healing","approvals","history","analytics","demos","system","docs","settings","presentation"]) {
    const response = await page.goto("/" + path);
    expect(response?.status(), path).toBe(200);
    await expect(page.locator(".operation-heading h1")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), path).toBe(false);
    await page.screenshot({ path: `.test-data/cinematic-${path}.png`, animations: "disabled" });
  }
  await page.goto("/settings");
  await page.getByRole("button", { name: "light", exact: true }).click();
  await expect(page.getByRole("button", { name: "light", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "lightweight" }).click();
  await expect(page.getByRole("button", { name: "lightweight" })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-appearance", "light");
  await expect(page.locator(".core-fallback").first()).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await page.screenshot({ path: ".test-data/cinematic-website-mobile.png", fullPage: true, animations: "disabled" });
  expect(errors).toEqual([]);
});

test("CSV and workflow selections survive dedicated route navigation", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByLabel("Upload CSV").setInputFiles("public/samples/students.csv");
  await expect(page.getByText("students.csv · 10 rows", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Load demo template" }).click();
  const selected = await page.getByLabel("Saved workflow").inputValue();
  expect(selected).toBeTruthy();
  await page.goto("/datasets");
  await expect(page.getByText("students.csv · 10 rows", { exact: false })).toBeVisible();
  await page.goto("/workflows");
  await expect(page.getByLabel("Saved workflow")).toHaveValue(selected);
  await expect(page.getByLabel("Full name source")).toHaveValue("csv:name");
});

test("feature explorer controls explain without submitting a run", async ({ page }) => {
  await page.goto("/self-healing");
  const scene = page.getByRole("region", { name: "Interactive feature explanation" });
  await expect(scene.getByRole("heading", { name: "Selector recovery" })).toBeVisible();
  await scene.getByRole("button", { name: "Next stage" }).click();
  await expect(scene.getByText("Current stage · Inspect safe controls")).toBeVisible();
  await scene.getByRole("button", { name: "Intent recognition" }).click();
  await expect(scene.getByText("Concept illustration.", { exact: false })).toBeVisible();
  await scene.getByRole("button", { name: "Play", exact: true }).click();
  await expect(scene.getByRole("button", { name: "Pause" })).toBeVisible();
  await scene.getByRole("button", { name: "Pause" }).click();
  await scene.getByRole("button", { name: "Replay" }).click();
  await expect(scene.getByText("Current stage · Observe command")).toBeVisible();
  await page.screenshot({ path: ".test-data/omega-feature-explorer.png", animations: "disabled" });
});

test("Command Prompt and Docs retain controls with reduced motion and no WebGL", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args) {
      if (String(args[0]).startsWith("webgl")) return null;
      return original.apply(this, args as Parameters<typeof original>);
    } as typeof original;
  });
  const before = (await (await page.request.get("/api/intentos")).json()).runs.length;
  await page.goto("/command-prompt");
  await expect(page.getByLabel("Natural language automation instruction")).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: ".test-data/omega-command-prompt-top.png", animations: "disabled" });
  const terminal = page.getByRole("region", { name: "Interactive feature explanation" });
  await terminal.getByRole("button", { name: "Next stage" }).click();
  await expect(terminal.getByText("Current stage · Identify intent")).toBeVisible();
  expect((await (await page.request.get("/api/intentos")).json()).runs.length).toBe(before);
  await page.screenshot({ path: ".test-data/omega-command-prompt.png", animations: "disabled" });
  await page.goto("/dashboard");
  await expect(page.locator(".core-fallback").first()).toBeVisible();
  await page.goto("/docs");
  await expect(page.getByRole("heading", { name: "Field Notes" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Interactive feature explanation" })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ["/command-prompt", "/execution", "/self-healing", "/docs"]) {
    await page.goto(route);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), route).toBe(false);
  }
  expect(errors).toEqual([]);
});

test("file errors clear stale data and keep untrusted excerpts out of alerts", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByLabel("Import extension JSON").setInputFiles({
    name: "broken.json", mimeType: "application/json", buffer: Buffer.from("PRIVATE_EXCERPT"),
  });
  const alert = page.getByRole("alert").filter({ hasText: /\S/ });
  await expect(alert).toHaveText("Invalid recording JSON. Choose a recorder export.");
  const upload = page.getByLabel("Upload CSV");
  await upload.setInputFiles("public/samples/students.csv");
  await expect(page.getByRole("button", { name: "Remove CSV" })).toBeVisible();
  let release!: () => void;
  const hold = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/intentos", async (route) => {
    if (route.request().method() === "POST") await hold;
    await route.continue();
  });
  await upload.setInputFiles({ name: "invalid.csv", mimeType: "text/csv", buffer: Buffer.from("name,name\nA,B") });
  try {
    await expect(page.getByRole("status").filter({ hasText: "Reading CSV" })).toBeVisible();
    await expect(upload).toBeDisabled();
  } finally { release(); }
  await expect(alert).toContainText("unique");
  await expect(page.getByRole("button", { name: "Remove CSV" })).toHaveCount(0);
  await expect(upload).toBeEnabled();
});

test("all seven industry portals, navigation links, sample downloads, and templates work across desktop and mobile", async ({ page }) => {
  // This test visits every portal at four viewport widths and checks 14 downloads.
  test.setTimeout(120_000);
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  const industries = [
    { id: "ecommerce", title: "E-commerce catalog" },
    { id: "pharmacy", title: "Pharmacy stock administration" },
    { id: "logistics", title: "Shipment dispatch" },
    { id: "hr", title: "Employee onboarding" },
    { id: "students", title: "Student registration" },
    { id: "inventory", title: "Inventory management" },
    { id: "facilities", title: "Lab facility booking" },
  ];

  // Landing page #industries section + nav link
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Industries", exact: true })).toBeVisible();
  for (const item of industries) {
    await expect(page.locator("#industries").getByRole("heading", { name: item.title })).toBeVisible();
    for (const ext of ["xlsx", "csv"]) {
      const sampleRes = await page.request.get(`/samples/${item.id}.${ext}`);
      expect(sampleRes.status()).toBe(200);
    }
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await screenshot(page, "landing-industries-desktop.png");

  // Demos page shows all 7 interactive industry cards
  await page.goto("/demos");
  for (const item of industries) {
    await expect(page.getByRole("heading", { name: item.title })).toBeVisible();
  }
  await screenshot(page, "demos-all-7-industries.png");

  // Command Center shows compact industry launcher + starter template loader works
  await page.goto("/dashboard");
  for (const item of industries) {
    await expect(page.getByRole("heading", { name: item.title })).toBeVisible();
  }
  await page.getByLabel("Starter workflow template").selectOption("pharmacy-stock-entry");
  await page.getByRole("button", { name: "Load template" }).click();
  await expect(page.getByLabel("Saved workflow")).not.toHaveValue("");

  // Mobile 320px, 390px & Tablet 768px & MacBook 1440px responsiveness on / and /demos and all 7 /demo/* portals
  for (const vp of [
    { width: 1440, height: 900 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
    { width: 320, height: 720 },
  ]) {
    await page.setViewportSize(vp);
    for (const route of ["/", "/demos", "/dashboard", ...industries.map((i) => `/demo/${i.id}`)]) {
      await page.goto(route);
      expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), `${route}@${vp.width}`).toBe(false);
      if (vp.width === 1440 && route.startsWith("/demo/")) {
        await page.screenshot({ path: `.test-data/omega-${route.split("/").at(-1)}-portal.png`, animations: "disabled" });
      }
    }
  }

  // Project Omega controls: Command Center 3D Ecosystem toggle, Preferences quality & mute-by-default audio, reversible scroll
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/dashboard");
  await expect(page.getByLabel("Pipeline telemetry status")).toBeVisible();
  await page.getByRole("button", { name: "3D Ecosystem Map" }).click();
  await expect(page.getByRole("button", { name: "Hide 3D Ecosystem" })).toBeVisible();
  await screenshot(page, "omega-dashboard-ecosystem.png");

  await page.goto("/settings");
  await expect(page.getByRole("button", { name: "Muted (default)" })).toHaveAttribute("aria-pressed", "false");
  for (const tier of ["ultra", "high", "balanced", "performance", "lightweight"]) {
    await expect(page.getByRole("button", { name: tier, exact: true })).toBeVisible();
  }

  await page.goto("/");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight * 0.5));
  await page.evaluate(() => window.scrollTo(0, 0));
  await screenshot(page, "omega-landing-hero.png");

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
