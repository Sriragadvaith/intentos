import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { portals, type PortalId } from "../../src/lib/portals";
import { parseCsv } from "../../src/lib/csv";
import { workflowSchema, type Workflow } from "../../src/lib/workflow";
import type { Receipt } from "../../src/lib/store";
import type { RunView } from "../../src/lib/run-model";
import { evidence, post, runState, screenshot, storeSnapshot } from "./helpers";
import { recorderSession } from "./recorder-session";

const elapsed = (started: number) => Math.round(performance.now() - started);

async function changeLayout(tab: Page, workflow: Workflow) {
  const targets = workflow.steps.flatMap((step) => "target" in step ? [step.target] : []);
  for (const target of targets) await expect(tab.locator(`#${target.id}`)).toBeVisible();
  await tab.getByRole("button", { name: "Change portal layout" }).click();
  for (const target of targets) await expect(tab.locator(`#${target.id}`)).toHaveCount(0);
  await expect(tab.getByRole("button", { name: portals[workflow.portal].changedButton })).toBeVisible();
  await screenshot(tab, `${workflow.portal}-changed-form.png`);
}

async function executeBatch(
  request: APIRequestContext, origin: string, workflow: Workflow, csv: string,
  phase: "original" | "changed" | "replay" | "recovery-probe",
) {
  const started = performance.now();
  const portal = workflow.portal;
  const definition = portals[portal];
  const prepared = await post(request, origin, "prepare-run", { workflowId: workflow.id, csv });
  expect(prepared.status()).toBe(201);
  const { id, total, rows } = await prepared.json();
  expect(total).toBe(phase === "recovery-probe" ? 1 : 10);
  const expectedValues = parseCsv(csv).rows.map((row) => definition.values.parse({
    ...row, [definition.staticField]: definition.example[definition.staticField],
  }));
  expect(rows).toEqual(expectedValues);
  const expectedKeys = new Set(expectedValues.map((row) => row[definition.primary]));
  expect(expectedKeys.size).toBe(total);
  expect((await post(request, origin, "approve-run", { id, approved: true })).status()).toBe(202);
  let run: RunView;
  let receipts: Receipt[];
  try {
    run = await runState(request, id, "completed", 380_000);
  } finally {
    const elapsedMs = elapsed(started);
    const { runs } = await (await request.get("/api/intentos")).json() as { runs: RunView[] };
    const stored = await storeSnapshot() as { receipts: Receipt[] };
    receipts = stored.receipts.filter((receipt) => receipt.portal === portal && expectedKeys.has(receipt.values[definition.primary]));
    await evidence(`${portal}-${phase}.json`, {
      workflowSource: workflow.source, elapsedMs, run: runs.find((entry) => entry.id === id), receipts,
    });
  }
  expect(receipts).toHaveLength(total);
  expect(new Set(receipts.map((receipt) => receipt.id)).size).toBe(total);
  expect(receipts.map((receipt) => receipt.values)).toEqual(expect.arrayContaining(expectedValues));
  for (const receipt of receipts) expect(run.logs.some(({ message }) => message.includes(receipt.id))).toBe(true);
  expect(run).toMatchObject({
    verified: phase === "replay" ? 0 : total, skipped: phase === "replay" ? total : 0, failed: 0,
  });
  if (phase === "changed" || phase === "recovery-probe") {
    expect(run.recoveries.filter(({ result }) => result === "repaired")).toHaveLength(definition.fields.length + 1);
    expect(run.recoveries.every(({ attempt, result }) => attempt <= 2 && result !== "manual")).toBe(true);
    expect(run.logs.some(({ message }) => message.includes("did not match the expected control"))).toBe(true);
  } else expect(run.recoveries).toHaveLength(0);
  return receipts.map(({ id }) => id).sort();
}

async function captureRecovery(page: Page, portal: PortalId) {
  await page.goto("/dashboard");
  const details = page.locator("details").filter({ hasText: "did not match the expected control" }).first();
  await expect(details).toBeVisible();
  await screenshot(page, `${portal}-recovery-dashboard.png`);
}

for (const portal of ["students", "inventory"] satisfies PortalId[]) {
  const definition = portals[portal];

  test(`live Nebius generates and repairs a recorded ${portal} workflow for ten CSV rows`, async ({ request, page, baseURL }) => {
    const origin = baseURL!;
    const session = await recorderSession(origin, portal);
    try {
      const { tab } = session;
      const recordingStarted = performance.now();
      await session.start();
      for (const field of definition.fields) {
        const control = tab.getByLabel(field.label, { exact: true });
        if (field.type === "select") {
          // Native keyboard input exercises the same trusted events as a user.
          await control.press(definition.example[field.key][0]);
          await expect(control).toHaveValue(definition.example[field.key]);
        }
        else {
          await control.click();
          await control.fill(definition.example[field.key]);
        }
      }
      await screenshot(tab, `${portal}-recorded-form.png`);
      await tab.getByRole("button", { name: definition.originalButton }).click();
      await expect(tab.getByRole("status")).toContainText(`Saved ${definition.entity}`);
      const { raw, recording } = await session.exportRecording();
      const recordingMs = elapsed(recordingStarted);
      const actionTypes = [...new Set(recording.actions.map(({ action }) => action))];
      expect(actionTypes).toEqual(expect.arrayContaining(["navigate", "click", "type", "select"]));
      await evidence(`${portal}-recording.json`, recording);
      await evidence(`${portal}-capture.json`, {
        recordingMs, actionTypes, actions: recording.actions.length,
        receipt: await tab.getByRole("status").getAttribute("data-receipt"),
      });
      await screenshot(tab, `${portal}-demonstration-receipt.png`);
      await screenshot(session.popup, `${portal}-recorder-export.png`);

      const file = `public/samples/${portal}.csv`;
      const csv = await readFile(file, "utf8");
      await page.goto("/dashboard");
      if (portal === "students") {
        await page.getByRole("button", { name: "Check Nebius connection" }).click();
        await expect(page.getByRole("status").filter({ hasText: "Token Factory returned a validated completion" })).toBeVisible({ timeout: 35_000 });
      }
      await page.getByLabel("Import extension JSON").setInputFiles({
        name: `${portal}-recording.json`, mimeType: "application/json", buffer: Buffer.from(raw),
      });
      await expect(page.getByText("Recording imported.")).toBeVisible();
      await page.getByLabel("Upload CSV").setInputFiles(file);
      await expect(page.getByText(`${portal}.csv · 10 rows`, { exact: false })).toBeVisible();
      const generate = page.getByRole("button", { name: "Generate from recording" });
      const recordingId = await page.getByLabel("Recording", { exact: true }).inputValue();
      await expect(generate, "Configure a Token Factory key on the server").toBeEnabled();
      const genStarted = performance.now();
      const [generated] = await Promise.all([
        page.waitForResponse((response) => response.url().endsWith("/api/intentos")
          && response.request().method() === "POST" && response.request().postDataJSON().operation === "generate", { timeout: 35_000 }),
        generate.click(),
      ]);
      const generationMs = elapsed(genStarted);
      const response = await generated.json();
      const { nebius } = await (await request.get("/api/intentos")).json();
      await evidence(`${portal}-generation.json`, { model: nebius.model, generationMs, status: generated.status(), response });
      if (!generated.ok()) {
        await expect(page.getByRole("alert").filter({ hasText: response.error })).toBeVisible();
        await screenshot(page, `${portal}-generation-blocked.png`);
        throw new Error(`Live generation failed. ${response.error}`);
      }
      const workflow = workflowSchema.parse(response);
      expect(workflow).toMatchObject({ source: "nebius", portal, recordingId });
      await expect(page.getByLabel("Saved workflow")).toHaveValue(workflow.id);
      for (const field of definition.fields) {
        if (field.key === definition.staticField) {
          await expect(page.getByLabel(`${field.label} static value`)).toHaveValue(definition.example[field.key]);
        } else await expect(page.getByLabel(`${field.label} source`)).toHaveValue(`csv:${field.key}`);
      }
      await screenshot(page, `${portal}-nebius-field-mapping.png`);
      const originalCsv = portal === "students"
        ? csv.replaceAll("@example.test", "@original.example.test")
        : csv.replaceAll("LAB-", "ORIG-");
      await executeBatch(request, origin, workflow, originalCsv, "original");
      await changeLayout(tab, workflow);
      let ids: string[];
      try {
        ids = await executeBatch(request, origin, workflow, csv, "changed");
      } finally {
        await captureRecovery(page, portal);
      }
      expect(await executeBatch(request, origin, workflow, csv, "replay")).toEqual(ids);
    } finally {
      await session.context.close();
    }
  });

  test(`independent live ${portal} recovery probe`, async ({ request, page, baseURL }) => {
    const origin = baseURL!;
    const { runs } = await (await request.get("/api/intentos")).json() as { runs: RunView[] };
    test.skip(runs.some((run) => run.portal === portal && run.status === "completed" && run.recoveries.length > 0),
      "The generated workflow already verified recovery for this portal.");
    const workflow = workflowSchema.parse(await (await post(request, origin, "demo-workflow", { portal })).json());
    const csv = portal === "students"
      ? "name,email,program\nRecovery Probe,recovery-probe@example.test,Design"
      : "sku,product,quantity,category\nPROBE-1,Recovery Probe,6,Lab";
    await request.post(`/api/demo/${portal}/variant`, { headers: { origin }, data: { variant: "original" } });
    await page.goto(`/demo/${portal}`);
    await expect(page.locator("form[data-ready=true]")).toBeVisible();
    await changeLayout(page, workflow);
    try {
      await executeBatch(request, origin, workflow, csv, "recovery-probe");
    } finally {
      await captureRecovery(page, portal);
    }
  });
}
