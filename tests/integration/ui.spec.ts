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
