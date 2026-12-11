import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { parseDataset } from "../../src/lib/datasets";
import { demoPortalIds, portals, type PortalId } from "../../src/lib/portals";
import type { RunView } from "../../src/lib/run-model";
import type { Receipt } from "../../src/lib/store";
import { workflowSchema, type Workflow } from "../../src/lib/workflow";
import { evidence, post, runState, screenshot, storeSnapshot } from "./helpers";
import { recorderSession } from "./recorder-session";

const elapsed = (started: number) => Math.round(performance.now() - started);

async function changeLayout(tab: Page, workflow: Workflow) {
  const targets = workflow.steps.flatMap((step) => ("target" in step ? [step.target] : []));
  for (const target of targets) await expect(tab.locator(`#${target.id}`)).toBeVisible();
  await tab.getByRole("button", { name: "Change portal layout" }).click();
  for (const target of targets) await expect(tab.locator(`#${target.id}`)).toHaveCount(0);
  await expect(tab.getByRole("button", { name: portals[workflow.portal].changedButton })).toBeVisible();
  await screenshot(tab, `universal-${workflow.portal}-changed-form.png`);
}

async function executeDatasetBatch(
  request: APIRequestContext,
  origin: string,
  workflow: Workflow,
  dataset: { columns: string[]; rows: Record<string, string>[] },
  phase: "original" | "changed" | "replay",
) {
  const started = performance.now();
  const portal = workflow.portal;
  const definition = portals[portal];
  const datasetCreated = await post(request, origin, "parse-dataset", {
    filename: `${portal}-${phase}.json`,
    csv: JSON.stringify(dataset.rows),
  });
  expect(datasetCreated.status()).toBe(201);
  const { id: datasetId } = await datasetCreated.json();

  const prepared = await post(request, origin, "prepare-run", { workflowId: workflow.id, datasetId });
  expect(prepared.status()).toBe(201);
  const { id, total, rows } = await prepared.json();
  expect(total).toBe(10);

  const expectedValues = dataset.rows.map((row) =>
    definition.values.parse({
      ...row,
      ...(definition.staticField && !(definition.staticField in row)
        ? { [definition.staticField]: definition.example[definition.staticField] }
        : {}),
    }),
  );
  expect(rows).toEqual(expectedValues);
  const expectedKeys = new Set(expectedValues.map((row) => row[definition.primary]));
  expect(expectedKeys.size).toBe(10);

  expect((await post(request, origin, "approve-run", { id, approved: true })).status()).toBe(202);
  const run = await runState(request, id, "completed", 380_000);
  const elapsedMs = elapsed(started);

  const stored = (await storeSnapshot()) as { receipts: Receipt[] };
  const receipts = stored.receipts.filter(
    (receipt) => receipt.portal === portal && expectedKeys.has(receipt.values[definition.primary]),
  );
  await evidence(`universal-${portal}-${phase}.json`, {
    portal,
    industry: definition.industry,
    phase,
    elapsedMs,
    run,
    receipts,
  });

  expect(receipts).toHaveLength(10);
  expect(new Set(receipts.map((r) => r.id)).size).toBe(10);
  expect(run).toMatchObject({
    verified: phase === "replay" ? 0 : 10,
    skipped: phase === "replay" ? 10 : 0,
    failed: 0,
  });
  if (phase === "changed") {
    expect(run.recoveries.filter((r) => r.result === "repaired").length).toBe(definition.fields.length + 1);
  }
  return receipts.map((r) => r.id).sort();
}

for (const portal of demoPortalIds satisfies readonly PortalId[]) {
  const definition = portals[portal];

  test(`universal live verification: ${portal} (${definition.industry})`, async ({ request, page, baseURL }) => {
    const origin = baseURL!;
    await request.post(`/api/demo/${portal}/variant`, { headers: { origin }, data: { variant: "original" } });

    // 1. Record a human demonstration with the Chrome MV3 extension
    const session = await recorderSession(origin, portal);
    let rawRecording: string;
    let recordingActionsCount: number;
    let recordingMs: number;
    let demoReceipt: string | null;
    try {
      const { tab } = session;
      const recStart = performance.now();
      await session.start();
      for (const field of definition.fields) {
        const control = tab.getByLabel(field.label, { exact: true });
        if (field.type === "select") {
          const wanted = definition.example[field.key];
          await control.focus();
          await control.press(wanted[0]);
          for (let tries = 0; tries < (field.options?.length ?? 8) && (await control.inputValue()) !== wanted; tries++) {
            await control.press("ArrowDown");
          }
          await expect(control).toHaveValue(wanted);
        } else if (field.type === "checkbox") {
          if (definition.example[field.key] === "true") await control.check();
        } else if (field.type === "date") {
          const wanted = definition.example[field.key];
          const [year, month, day] = wanted.split("-");
          const box = await control.boundingBox();
          if (box) {
            await tab.mouse.click(box.x + 14, box.y + box.height / 2);
          } else {
            await control.focus();
          }
          await tab.keyboard.type(`${month}${day}${year}`);
          if ((await control.inputValue()) !== wanted) {
            await control.fill(wanted);
            // Trusted click/press to trigger extension input listener for ISO locale fallback
            await control.focus();
            await control.press("ArrowUp");
            await control.press("ArrowDown");
          }
          await expect(control).toHaveValue(wanted);
        } else {
          await control.click();
          await control.fill(definition.example[field.key]);
        }
      }
      await tab.getByRole("button", { name: definition.originalButton }).click();
      await expect(tab.getByRole("status")).toContainText(`Saved ${definition.entity}`);
      demoReceipt = await tab.getByRole("status").getAttribute("data-receipt");
      const exported = await session.exportRecording();
      recordingMs = elapsed(recStart);
      rawRecording = exported.raw;
      recordingActionsCount = exported.recording.actions.length;
      await evidence(`universal-${portal}-recording.json`, {
        recordingMs,
        actions: recordingActionsCount,
        demoReceipt,
        recording: exported.recording,
      });
    } finally {
      await session.context.close();
    }

    // 2. Import recording, upload corresponding 10-row XLSX, generate live Nebius workflow, and auto-map
    const xlsxPath = `public/samples/${portal}.xlsx`;
    const xlsxBuffer = await readFile(xlsxPath);
    const parsedXlsx = await parseDataset({ filename: `${portal}.xlsx`, base64: xlsxBuffer.toString("base64") });
    expect(parsedXlsx.rowCount).toBe(10);

    await page.goto("/dashboard");
    await page.getByLabel("Import extension JSON").setInputFiles({
      name: `${portal}-recording.json`,
      mimeType: "application/json",
      buffer: Buffer.from(rawRecording),
    });
    await expect(page.getByText("Recording imported.")).toBeVisible();

    await page.getByLabel("Upload CSV").setInputFiles(xlsxPath);
    await expect(page.getByText(`${portal}.xlsx · 10 rows`, { exact: false })).toBeVisible();

    const genStarted = performance.now();
    const [generated] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().endsWith("/api/intentos") && res.request().method() === "POST" && res.request().postDataJSON().operation === "generate",
        { timeout: 45_000 },
      ),
      page.getByRole("button", { name: "Generate from recording" }).click(),
    ]);
    const generationMs = elapsed(genStarted);
    expect(generated.ok()).toBe(true);
    const workflow = workflowSchema.parse(await generated.json());
    expect(workflow.source).toBe("nebius");
    expect(workflow.portal).toBe(portal);

    await page.getByRole("button", { name: "Auto-map columns" }).click();
    await expect(page.getByText("Automatic mapping summary", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Save mapping" }).click();
    await expect(page.getByText("Mapping saved.")).toBeVisible();
    await screenshot(page, `universal-${portal}-mapping.png`);

    // Reload saved workflow after mapping
    const snap = await (await request.get("/api/intentos")).json();
    const savedWorkflow = (snap.workflows as Workflow[]).find((w) => w.id === workflow.id)!;

    // 3. Execute 10 fresh synthetic records on original layout
    const originalRows = parsedXlsx.rows.map((row) => {
      const copy = { ...row };
      const pk = definition.primary;
      copy[pk] = portal === "students" ? copy[pk].replace("@example.test", "@orig.example.test") : `O-${copy[pk]}`;
      return copy;
    });
    const originalIds = await executeDatasetBatch(
      request,
      origin,
      savedWorkflow,
      { columns: parsedXlsx.columns, rows: originalRows },
      "original",
    );

    // 4. Change portal layout & execute 10 fresh XLSX records (self-healing)
    const portalTab = await page.context().newPage();
    await portalTab.goto(`${origin}/demo/${portal}`);
    await expect(portalTab.locator("form[data-ready=true]")).toBeVisible();
    await changeLayout(portalTab, savedWorkflow);

    const changedIds = await executeDatasetBatch(
      request,
      origin,
      savedWorkflow,
      { columns: parsedXlsx.columns, rows: parsedXlsx.rows },
      "changed",
    );

    // 5. Replay same 10 records and confirm duplicate prevention (10 skipped, 0 new receipts)
    const replayIds = await executeDatasetBatch(
      request,
      origin,
      savedWorkflow,
      { columns: parsedXlsx.columns, rows: parsedXlsx.rows },
      "replay",
    );
    expect(replayIds).toEqual(changedIds);

    await evidence(`universal-${portal}-summary.json`, {
      portal,
      industry: definition.industry,
      recordingMs,
      recordingActionsCount,
      generationMs,
      originalReceipts: originalIds.length,
      changedReceipts: changedIds.length,
      replaySkipped: 10,
    });
    await portalTab.close();
  });
}
