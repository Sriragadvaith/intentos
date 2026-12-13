import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { expect, test } from "@playwright/test";
import { evidence, post, runState, screenshot, storeSnapshot } from "./helpers";

test("explicit approval saves 10 verified student receipts and a replay skips every duplicate", async ({ request, page, baseURL }) => {
  const origin = baseURL!;
  const csv = (await readFile("public/samples/students.csv", "utf8")).replaceAll("@example.test", "@baseline.example.test");
  const mappedCsv = csv.replace(/^name,/, "student_full_name,");
  await request.post("/api/demo/students/variant", { headers: { origin }, data: { variant: "original" } });
  const blockedOrigin = await request.post("/api/intentos", {
    headers: { origin: "http://localhost:3185" }, data: { operation: "demo-workflow", portal: "students" },
  });
  expect(blockedOrigin.status()).toBe(403);
  await page.goto("/dashboard");
  await page.getByLabel("Upload CSV").setInputFiles({ name: "students.csv", mimeType: "text/csv", buffer: Buffer.from(mappedCsv) });
  await expect(page.getByText("students.csv · 10 rows", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Load demo template" }).click();
  await page.getByLabel("Full name source").selectOption("csv:student_full_name");
  await page.getByLabel("Program source").selectOption("csv:program");
  const workflowId = await page.getByLabel("Saved workflow").inputValue();
  await screenshot(page, "dashboard-student-field-mapping.png");
  const [prepared] = await Promise.all([
    page.waitForResponse((response) => response.url().endsWith("/api/intentos")
      && response.request().method() === "POST" && response.request().postDataJSON().operation === "prepare-run"),
    page.getByRole("button", { name: "Review submissions" }).click(),
  ]);
  expect(prepared.status()).toBe(201);
  const { id, total } = await prepared.json();
  expect(total).toBe(10);
  await expect(page.getByRole("button", { name: "Approve and run" })).toBeDisabled();
  await screenshot(page, "dashboard-approval-preview.png");
  const denied = await post(request, origin, "approve-run", { id, approved: false });
  expect(denied.status()).toBe(400);
  expect((await storeSnapshot()).receipts.filter(({ values }: { values: { email?: string } }) => values.email?.endsWith("@baseline.example.test"))).toHaveLength(0);

  const started = performance.now();
  await page.getByRole("checkbox", { name: "I approve submitting these records to the local portal." }).check();
  await page.getByRole("button", { name: "Approve and run" }).click();
  const run = await runState(request, id, "completed");
  const elapsedMs = Math.round(performance.now() - started);
  expect(run).toMatchObject({ verified: 10, skipped: 0, failed: 0, recoveries: [] });
  expect((await post(request, origin, "approve-run", { id, approved: true })).status()).toBe(409);

  const replayStarted = performance.now();
  const replay = await (await post(request, origin, "prepare-run", { workflowId, csv: mappedCsv })).json();
  expect((await post(request, origin, "approve-run", { id: replay.id, approved: true })).status()).toBe(202);
  const duplicate = await runState(request, replay.id, "completed");
  const replayElapsedMs = Math.round(performance.now() - replayStarted);
  expect(duplicate).toMatchObject({ verified: 0, skipped: 10, failed: 0 });
  const receipts = (await storeSnapshot()).receipts.filter(({ values }: { values: { email?: string } }) => values.email?.endsWith("@baseline.example.test"));
  expect(new Set(receipts.map(({ id }: { id: string }) => id)).size).toBe(10);
  await evidence("baseline-execution.json", { workflowSource: "demo", elapsedMs, replayElapsedMs, run, duplicate, receipts });
  await expect(page.getByText("10 verified", { exact: false }).first()).toBeVisible();
  await screenshot(page, "dashboard-completed.png");
});

test("inventory automation verifies ten persisted stock receipts and skips duplicate SKUs", async ({ request, baseURL, page }) => {
  const origin = baseURL!;
  const csv = await readFile("public/samples/inventory.csv", "utf8");
  const workflow = await (await post(request, origin, "demo-workflow", { portal: "inventory" })).json();
  const prepared = await (await post(request, origin, "prepare-run", { workflowId: workflow.id, csv })).json();
  const started = performance.now();
  expect((await post(request, origin, "approve-run", { id: prepared.id, approved: true })).status()).toBe(202);
  const run = await runState(request, prepared.id, "completed");
  const elapsedMs = Math.round(performance.now() - started);
  expect(run).toMatchObject({ verified: 10, skipped: 0, failed: 0 });
  const replayStarted = performance.now();
  const replay = await (await post(request, origin, "prepare-run", { workflowId: workflow.id, csv })).json();
  expect((await post(request, origin, "approve-run", { id: replay.id, approved: true })).status()).toBe(202);
  const duplicate = await runState(request, replay.id, "completed");
  const replayElapsedMs = Math.round(performance.now() - replayStarted);
  expect(duplicate).toMatchObject({ verified: 0, skipped: 10, failed: 0 });
  const receipts = (await storeSnapshot()).receipts.filter(({ portal }: { portal: string }) => portal === "inventory");
  expect(receipts).toHaveLength(10);
  expect(new Set(receipts.map(({ id }: { id: string }) => id)).size).toBe(10);
  await evidence("inventory-execution.json", { workflowSource: workflow.source, elapsedMs, replayElapsedMs, run, duplicate, receipts });
  await page.goto("/dashboard");
  await expect(page.locator("summary").filter({ hasText: "Inventory management" }).filter({ hasText: "10 skipped" })).toBeVisible();
  await screenshot(page, "inventory-completed.png");
});

test("a changed selector fails and safely pauses with Nebius unconfigured", async ({ request, page, baseURL }) => {
  const origin = baseURL!;
  const workflow = await (await post(request, origin, "demo-workflow", { portal: "students" })).json();
  const csv = "name,email,program\nPaused Example,selector-paused@example.test,Design";
  const { id } = await (await post(request, origin, "prepare-run", { workflowId: workflow.id, csv })).json();
  await page.goto("/demo/students");
  await expect(page.locator("form[data-ready=true]")).toBeVisible();
  const original = page.locator("#students-name");
  await expect(original).toBeVisible();
  await page.getByRole("button", { name: "Change portal layout" }).click();
  await expect(original).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Confirm enrollment" })).toBeVisible();
  await screenshot(page, "selector-failure-changed-portal.png");

  const started = performance.now();
  expect((await post(request, origin, "approve-run", { id, approved: true })).status()).toBe(202);
  const paused = await runState(request, id, "paused");
  const elapsedToPauseMs = Math.round(performance.now() - started);
  expect(paused.verified).toBe(0);
  expect(paused.recoveries).toHaveLength(0);
  expect(paused.intervention?.reason).toMatch(/Nebius is not configured/);
  expect(paused.logs.some(({ message }) => message.includes("Selector #students-name did not match"))).toBe(true);
  expect((await storeSnapshot()).receipts.some(({ values }: { values: { email?: string } }) => values.email === "selector-paused@example.test")).toBe(false);
  const dashboard = await page.context().newPage();
  await dashboard.goto("/dashboard");
  await expect(dashboard.getByText("Selector #students-name did not match", { exact: false }).first()).toBeVisible();
  await screenshot(dashboard, "dashboard-paused.png");

  await page.getByRole("button", { name: "Restore original layout" }).click();
  await expect(original).toBeVisible();
  const resumeStarted = performance.now();
  const resume = dashboard.getByRole("button", { name: "Approve and resume" });
  await expect(resume).toBeDisabled();
  await dashboard.getByRole("checkbox", { name: "I approve resuming these submissions." }).check();
  await resume.click();
  await expect(resume).toHaveCount(0);
  const resumed = await runState(request, id, "completed");
  expect(resumed).toMatchObject({ verified: 1, skipped: 0, failed: 0, recoveries: [] });
  await evidence("selector-failure-and-manual-restore.json", {
    elapsedToPauseMs, resumeElapsedMs: Math.round(performance.now() - resumeStarted), paused, resumed,
  });
});
