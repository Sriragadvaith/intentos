import { expect, test } from "@playwright/test";
import { buildXlsxBuffer } from "../helpers/xlsx";
import { post, runState, screenshot, storeSnapshot } from "./helpers";

test("direct 10-row XLSX student and inventory uploads execute and verify 20 distinct receipts", async ({ page, request, baseURL }) => {
  const origin = baseURL!;
  await request.post("/api/demo/students/variant", { headers: { origin }, data: { variant: "original" } });
  await request.post("/api/demo/inventory/variant", { headers: { origin }, data: { variant: "original" } });

  const studentXlsx = buildXlsxBuffer([
    {
      name: "Students",
      rows: [
        ["Student Full Name", "Email Address", "Course"],
        ...Array.from({ length: 10 }, (_, i) => [
          `Excel Student ${i + 1}`,
          `excel-stu-${i + 1}@xlsx.example.test`,
          (["Computer Science", "Design", "Business"] as const)[i % 3],
        ]),
      ],
    },
  ]);

  await page.goto("/dashboard");
  await page.getByLabel("Upload CSV").setInputFiles({
    name: "students.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: studentXlsx,
  });
  await expect(page.getByText("students.xlsx · 10 rows", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Load demo template" }).click();
  await page.getByRole("button", { name: "Auto-map columns" }).click();
  await expect(page.getByText("Automatic mapping summary", { exact: false })).toBeVisible();
  await screenshot(page, "cortex-xlsx-automap.png");

  const [prepared] = await Promise.all([
    page.waitForResponse(
      (res) => res.url().endsWith("/api/intentos") && res.request().method() === "POST" && res.request().postDataJSON().operation === "prepare-run",
    ),
    page.getByRole("button", { name: "Review submissions" }).click(),
  ]);
  const { id: studentRunId } = await prepared.json();
  await page.getByRole("checkbox", { name: "I approve submitting these records to the local portal." }).check();
  await page.getByRole("button", { name: "Approve and run" }).click();
  const studentRun = await runState(request, studentRunId, "completed");
  expect(studentRun).toMatchObject({ verified: 10, skipped: 0, failed: 0 });

  const inventoryXlsx = buildXlsxBuffer([
    {
      name: "Stock",
      rows: [
        ["Stock Code", "Item Title", "Units On Hand", "Stock Category"],
        ...Array.from({ length: 10 }, (_, i) => [
          `XLSX-${100 + i}`,
          `XLSX Hardware ${i + 1}`,
          i + 2,
          (["Electronics", "Office", "Lab"] as const)[i % 3],
        ]),
      ],
    },
  ]);
  await page.getByLabel("Upload CSV").setInputFiles({
    name: "inventory.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: inventoryXlsx,
  });
  await expect(page.getByText("inventory.xlsx · 10 rows", { exact: false })).toBeVisible();
  await page.getByLabel("Demo template portal").selectOption("inventory");
  await page.getByRole("button", { name: "Load demo template" }).click();
  await page.getByRole("button", { name: "Auto-map columns" }).click();
  await expect(page.getByText("Automatic mapping summary", { exact: false })).toBeVisible();

  const [invPrepared] = await Promise.all([
    page.waitForResponse(
      (res) => res.url().endsWith("/api/intentos") && res.request().method() === "POST" && res.request().postDataJSON().operation === "prepare-run",
    ),
    page.getByRole("button", { name: "Review submissions" }).click(),
  ]);
  const { id: invRunId } = await invPrepared.json();
  await page.getByRole("checkbox", { name: "I approve submitting these records to the local portal." }).check();
  await page.getByRole("button", { name: "Approve and run" }).click();
  const invRun = await runState(request, invRunId, "completed");
  expect(invRun).toMatchObject({ verified: 10, skipped: 0, failed: 0 });
});

test("generalized third portal (/demo/facilities) runs without data-intentos attributes and recovers on changed layout", async ({ page, request, baseURL }) => {
  const origin = baseURL!;
  await request.post("/api/demo/facilities/variant", { headers: { origin }, data: { variant: "original" } });
  await page.goto("/demo/facilities");
  const form = page.locator('form[aria-label="Lab facility booking"][data-ready=true]');
  await expect(form).toBeVisible();
  // Confirm zero demo-specific semantic attributes exist on the generalized portal.
  expect(await page.locator("[data-intentos-field], [data-intentos-submit]").count()).toBe(0);

  const workflow = await (await post(request, origin, "demo-workflow", { portal: "facilities" })).json();
  const csv1 = "booking_id,requester,room,booking_date\nFAC-101,Dr. Hopper,Cleanroom A,2026-12-21\nFAC-102,Dr. Turing,Robotics Bay,2026-12-22";
  const prep1 = await (await post(request, origin, "prepare-run", { workflowId: workflow.id, csv: csv1 })).json();
  await post(request, origin, "approve-run", { id: prep1.id, approved: true });
  const run1 = await runState(request, prep1.id, "completed");
  expect(run1).toMatchObject({ verified: 2, skipped: 0, failed: 0 });

  // Switch to changed layout (labels, IDs, CSS classes, field order, misleading secondary button).
  await page.getByRole("button", { name: "Change portal layout" }).click();
  await expect(page.getByRole("button", { name: "Clear draft" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm lab reservation" })).toBeVisible();
  await screenshot(page, "cortex-facilities-changed.png");

  const csv2 = "booking_id,requester,room,booking_date\nFAC-201,Dr. Shannon,Optics Lab,2026-12-23\nFAC-202,Dr. Noether,Cleanroom A,2026-12-24";
  const prep2 = await (await post(request, origin, "prepare-run", { workflowId: workflow.id, csv: csv2 })).json();
  await post(request, origin, "approve-run", { id: prep2.id, approved: true });
  const run2 = await runState(request, prep2.id, "completed");
  expect(run2).toMatchObject({ verified: 2, skipped: 0, failed: 0 });
  expect(run2.recoveries.some((r) => r.result === "repaired")).toBe(true);

  // Run 3 on the same changed layout with fresh rows reuses recovery memory without AI calls.
  const csv3 = "booking_id,requester,room,booking_date\nFAC-301,Dr. Curie,Robotics Bay,2026-12-25";
  const prep3 = await (await post(request, origin, "prepare-run", { workflowId: workflow.id, csv: csv3 })).json();
  await post(request, origin, "approve-run", { id: prep3.id, approved: true });
  const run3 = await runState(request, prep3.id, "completed");
  expect(run3).toMatchObject({ verified: 1, skipped: 0, failed: 0 });
  expect(run3.recoveries.some((r) => r.strategy === "recovery-memory")).toBe(true);
});

test("natural language builder, SSE events, and API key non-exposure work end-to-end", async ({ page, request, baseURL }) => {
  const origin = baseURL!;
  await page.goto("/intelligence");
  await page.getByLabel("Natural language automation instruction").fill("Register all students from this Excel sheet");
  await page.getByRole("button", { name: "Plan workflow" }).click();
  await expect(page.getByRole("button", { name: "Save planned workflow" })).toBeVisible();
  await page.getByRole("button", { name: "Save planned workflow" }).click();
  await expect(page.getByText("Saved planned workflow", { exact: false })).toBeVisible();

  const snapshotRes = await request.get("/api/intentos");
  expect(snapshotRes.status()).toBe(200);
  const bodyText = await snapshotRes.text();
  expect(bodyText).not.toMatch(/v1\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/);
  expect(bodyText).not.toContain("NEBIUS_API_KEY");

  const sseRes = await request.get("/api/intentos/events?since=0", { timeout: 2000 }).catch(() => undefined);
  // Check SSE headers via fetch in page context to read streaming headers cleanly without hanging on open stream.
  const sseHeader = await page.evaluate(async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 300);
    try {
      const res = await fetch("/api/intentos/events?since=0", { signal: controller.signal });
      return res.headers.get("content-type");
    } catch {
      return "aborted";
    }
  });
  expect(sseHeader).toContain("text/event-stream");
  void sseRes;
  void origin;
  void storeSnapshot;
});
