import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { portals } from "../../src/lib/portals";
import { post, runState, screenshot, storeSnapshot } from "./helpers";
import { recorderSession } from "./recorder-session";

async function stopServer(proc: ReturnType<typeof spawn> | undefined) {
  if (!proc || proc.exitCode !== null) return;
  await new Promise<void>((resolve) => {
    proc.once("close", () => resolve());
    proc.kill();
    setTimeout(resolve, 4000).unref?.();
  });
}

async function waitForServer(url: string, timeoutMs = 25_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* Server still starting */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

test("Project Chronos Pharmacy lifecycle: record, Enable Future Automation, auto-detect watch folder, incremental updates, self-healing, report exports & real restart persistence", async ({
  request,
  page,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const origin = baseURL!;
  await request.post("/api/demo/pharmacy/variant", { headers: { origin }, data: { variant: "original" } });

  // 1-2: Record one Pharmacy medicine operation with Chrome MV3 extension & import it
  const session = await recorderSession(origin, "pharmacy");
  let recordedRaw: string;
  try {
    const { tab } = session;
    await session.start();
    const def = portals.pharmacy;
    for (const field of def.fields) {
      const control = tab.getByLabel(field.label, { exact: true });
      if (field.type === "select") {
        await control.focus();
        await control.press(def.example[field.key][0]);
        await expect(control).toHaveValue(def.example[field.key]);
      } else if (field.type === "date") {
        const wanted = def.example[field.key];
        const [year, month, day] = wanted.split("-");
        const box = await control.boundingBox();
        if (box) await tab.mouse.click(box.x + 14, box.y + box.height / 2);
        else await control.focus();
        await tab.keyboard.type(`${month}${day}${year}`);
        if ((await control.inputValue()) !== wanted) {
          await control.fill(wanted);
          await control.focus();
          await control.press("ArrowUp");
          await control.press("ArrowDown");
        }
        await expect(control).toHaveValue(wanted);
      } else {
        await control.click();
        await control.fill(def.example[field.key]);
      }
    }
    await tab.getByRole("button", { name: def.originalButton }).click();
    await expect(tab.getByRole("status")).toContainText("Saved inventory receipt");
    recordedRaw = (await session.exportRecording()).raw;
  } finally {
    await session.context.close();
  }

  // 3-5: Upload 10-row pharmacy XLSX, import recording & load workflow template + Auto-map columns, approve & verify 10 receipts
  await page.goto("/dashboard");
  await page.getByLabel("Import extension JSON").setInputFiles({
    name: "pharmacy-rec.json",
    mimeType: "application/json",
    buffer: Buffer.from(recordedRaw),
  });
  await expect(page.getByText("Recording imported.")).toBeVisible();

  await page.getByLabel("Demo template portal").selectOption("pharmacy");
  await page.getByRole("button", { name: "Load demo template" }).click();
  await page.getByLabel("Upload CSV").setInputFiles("public/samples/pharmacy.xlsx");
  await expect(page.getByText("pharmacy.xlsx · 10 rows", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Auto-map columns" }).click();
  await expect(page.getByText("Automatic mapping summary", { exact: false })).toBeVisible();

  await page.getByRole("button", { name: "Review submissions" }).click();
  await page.getByLabel("I approve submitting these records to the local portal.").check();
  await page.getByRole("button", { name: "Approve and run" }).click();

  const afterPrepare = await (await request.get("/api/intentos")).json();
  const initialRunId = afterPrepare.runs[0].id as string;
  const firstRun = await runState(request, initialRunId, "completed", 60_000);
  expect(firstRun.verified).toBe(10);

  // 6: Click "Enable Future Automation" on completed Dashboard run (reusing workflow + mappings + profile + receipts)
  await page.reload();
  const enableBtn = page.getByRole("button", { name: "Enable Future Automation" }).first();
  await expect(enableBtn).toBeVisible();
  await enableBtn.click();

  await page.getByLabel("Name", { exact: true }).fill("Pharmacy Persistent Stock Sync");
  await page.getByLabel("Mode", { exact: true }).selectOption("dataset_watch");
  await page.getByLabel("Timezone", { exact: true }).fill("Asia/Kolkata");
  await page.getByLabel("Operation policy", { exact: true }).selectOption("create_and_update");
  await page.getByLabel("Watch folder", { exact: true }).fill("pharmacy-auto");
  await page.getByLabel(/Approve bounded future execution/).check();
  await page.getByRole("button", { name: "Confirm Future Automation" }).click();
  await expect(page.getByText(/Future Automation enabled/)).toBeVisible();

  await page.getByRole("link", { name: "Automations", exact: true }).click();
  await expect(page).toHaveURL(/\/automations$/);
  await expect(page.getByRole("heading", { name: "Automations", exact: true })).toBeVisible();

  // 7-11: Drop fresh CSV containing 2 exact duplicates + 1 changed-quantity update + 3 new lots + 1 unsafe formula file
  // WITHOUT calling tick-chronos or clicking Run — wait for background autonomous Chronos loop!
  const freshCsv = [
    "batch_number,medicine_name,expiry_date,stock_quantity,supplier",
    "LOT-301,Sterile Saline 500ml,2027-06-30,120,MedSupply Corp", // exact duplicate -> skip
    "LOT-302,Electrolyte Oral Solution,2027-09-15,240,BioLogistics", // exact duplicate -> skip
    "LOT-303,Antiseptic Prep Pads,2028-01-20,625,Apex Pharma Distribution", // updated qty (was 500 -> 625)
    "LOT-391,Cefazolin Injection 1g,2027-11-30,45,MedSupply Corp", // new
    "LOT-392,Ondansetron Ampoule,2027-12-10,80,BioLogistics", // new
    "LOT-393,Epinephrine Auto 0.3mg,2027-12-22,30,Apex Pharma Distribution", // new
  ].join("\n");

  expect(
    (await post(request, origin, "add-watch-file", { folderName: "pharmacy-auto", filename: "pharmacy-delta.csv", csv: freshCsv })).status(),
  ).toBe(201);
  expect(
    (
      await post(request, origin, "add-watch-file", {
        folderName: "pharmacy-auto",
        filename: "poison-formula.csv",
        csv: "batch_number,medicine_name,expiry_date,stock_quantity,supplier\nLOT-BAD,=HYPERLINK(\"http://bad\"),2027-12-01,10,MedSupply Corp",
      })
    ).status(),
  ).toBe(201);

  // Poll until background Chronos loop automatically detects and launches the run (no manual Run/Tick!)
  let watchJobId = "";
  const autoDeadline = Date.now() + 20_000;
  while (Date.now() < autoDeadline && !watchJobId) {
    const snap = await (await request.get("/api/intentos")).json();
    const a = snap.automations?.find((x: { name: string }) => x.name === "Pharmacy Persistent Stock Sync");
    if (a?.lastRunId) watchJobId = a.lastRunId;
    else await new Promise((r) => setTimeout(r, 400));
  }
  expect(watchJobId).toBeTruthy();

  const watchRun = await runState(request, watchJobId, "completed", 60_000);
  expect(watchRun.verified).toBe(4); // 3 new + 1 updated
  expect(watchRun.updated).toBe(1);
  expect(watchRun.skipped).toBe(2); // 2 duplicates skipped

  const receiptLot303 = (await storeSnapshot()).receipts.find(
    (r: { portal: string; values: Record<string, string> }) => r.portal === "pharmacy" && r.values.batch_number === "LOT-303",
  );
  expect(receiptLot303?.values.stock_quantity).toBe("625");

  // 12-13: Change Pharmacy portal layout, drop another CSV, and verify automatic self-healing execution
  await request.post("/api/demo/pharmacy/variant", { headers: { origin }, data: { variant: "changed" } });
  const healedCsv = [
    "batch_number,medicine_name,expiry_date,stock_quantity,supplier",
    "LOT-391,Cefazolin Injection 1g,2027-11-30,45,MedSupply Corp", // duplicate -> skip
    "LOT-394,Dexamethasone 4mg/ml,2028-01-15,65,BioLogistics", // new on changed layout
    "LOT-395,Potassium Chloride 20mEq,2028-02-01,110,MedSupply Corp", // new on changed layout
  ].join("\n");
  await post(request, origin, "add-watch-file", { folderName: "pharmacy-auto", filename: "pharmacy-changed.csv", csv: healedCsv });

  let healJobId = "";
  const healDeadline = Date.now() + 20_000;
  while (Date.now() < healDeadline && !healJobId) {
    const snap = await (await request.get("/api/intentos")).json();
    const a = snap.automations?.find((x: { name: string }) => x.name === "Pharmacy Persistent Stock Sync");
    if (a?.lastRunId && a.lastRunId !== watchJobId) healJobId = a.lastRunId;
    else await new Promise((r) => setTimeout(r, 400));
  }
  expect(healJobId).toBeTruthy();

  const healRun = await runState(request, healJobId, "completed", 60_000);
  expect(healRun.verified).toBe(2);
  expect(healRun.skipped).toBe(1);
  expect(healRun.recoveries.filter((r: { result: string }) => r.result === "repaired").length).toBeGreaterThanOrEqual(
    portals.pharmacy.fields.length + 1,
  );

  // 14: Verify UI controls, quarantined bad file, and CSV/XLSX/PDF report downloads
  await page.reload();
  await expect(page.getByText(/\[QUARANTINED\] poison-formula\.csv/)).toBeVisible();
  await expect(page.getByText(/\[in_app\] Quarantined invalid.*poison-formula\.csv/)).toBeVisible();
  await expect(page.getByText(/Runs 2\/50/)).toBeVisible();

  await page.getByRole("button", { name: "Edit", exact: true }).first().click();
  await page.getByLabel("Edit timezone").fill("Asia/Kolkata");
  await page.getByRole("button", { name: "Save schedule changes" }).click();
  await expect(page.getByText("Automation configuration updated.")).toBeVisible();

  const autoCard = page.locator("article").filter({ hasText: "Pharmacy Persistent Stock Sync" });
  await autoCard.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(autoCard.getByText("paused", { exact: true })).toBeVisible();
  await autoCard.getByRole("button", { name: "Resume", exact: true }).click();
  await expect(autoCard.getByText("active", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: /View results/ }).first().click();
  const reportId = (await (await request.get("/api/intentos")).json()).automationReports[0].id as string;
  for (const [fmt, magic] of [
    ["csv", "report_id"],
    ["xlsx", "PK"],
    ["pdf", "%PDF-1.4"],
  ] as const) {
    const dl = await page.request.get(`/api/intentos/reports?id=${reportId}&format=${fmt}`);
    expect(dl.status()).toBe(200);
    const bytes = await dl.body();
    expect(bytes.toString("utf8").startsWith(magic) || bytes.subarray(0, 2).toString() === magic).toBe(true);
  }

  await screenshot(page, "chronos-automations-desktop.png");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await screenshot(page, "chronos-automations-mobile.png");
});

test("Project Chronos true server restart recovery: persistent scheduled run, duplicate prevention across restarts, and approval expiration", async () => {
  test.setTimeout(150_000);
  const restartDir = await mkdtemp(join(tmpdir(), "intentos-restart-"));
  const port1 = 3193;
  const origin = `http://127.0.0.1:${port1}`;
  const env = { ...process.env, DEMO_ORIGIN: origin, INTENTOS_DATA_DIR: restartDir, INTENTOS_TEST_ACCELERATE: "1", NEBIUS_API_KEY: " " };

  let srv1 = spawn("node", ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port1)], { env });
  let srv2: ReturnType<typeof spawn> | undefined;
  try {
    await waitForServer(origin);
    // Create workflow + dataset + accelerated interval automation on Server Process #1
    const wf = await (
      await fetch(`${origin}/api/intentos`, {
        method: "POST",
        headers: { origin, "Content-Type": "application/json" },
        body: JSON.stringify({ operation: "demo-workflow", portal: "pharmacy" }),
      })
    ).json();
    const ds = await (
      await fetch(`${origin}/api/intentos`, {
        method: "POST",
        headers: { origin, "Content-Type": "application/json" },
        body: JSON.stringify({
          operation: "parse-dataset",
          filename: "restart-batch.csv",
          csv: "batch_number,medicine_name,expiry_date,stock_quantity,supplier\nLOT-RST1,Heparin 1L,2028-03-01,55,MedSupply Corp",
        }),
      })
    ).json();
    const auto = await (
      await fetch(`${origin}/api/intentos`, {
        method: "POST",
        headers: { origin, "Content-Type": "application/json" },
        body: JSON.stringify({
          operation: "enable-future-automation",
          name: "Restart Recovery Pharmacy",
          workflowId: wf.id,
          datasetId: ds.id,
          mode: "interval",
          intervalMinutes: 0.02, // due in 1.2s (survives restart as missed/due run!)
          timezone: "Asia/Kolkata",
          maxRuns: 3,
          approved: true,
        }),
      })
    ).json();
    expect(auto.id).toBeTruthy();

    // Wait briefly so nextRunAt becomes due, stop Server Process #1 cleanly BEFORE boots of Server #2
    await stopServer(srv1);

    // Boot Server Process #2 against the EXACT SAME SQLite database directory
    srv2 = spawn("node", ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port1)], { env });
    await waitForServer(origin);

    // Instrumentation + background loop on Server #2 automatically executes due automation & verifies receipt without re-recording
    const deadline = Date.now() + 25_000;
    let finishedRuns = 0;
    while (Date.now() < deadline && finishedRuns < 2) {
      const snap = await (await fetch(`${origin}/api/intentos`)).json();
      const found = snap.automations.find((a: { id: string }) => a.id === auto.id);
      finishedRuns = found?.runsCompleted ?? 0;
      if (finishedRuns < 2) await new Promise((r) => setTimeout(r, 600));
    }
    expect(finishedRuns).toBeGreaterThanOrEqual(2);

    const postRestartSnap = await (await fetch(`${origin}/api/intentos`)).json();
    const persistedAuto = postRestartSnap.automations.find((a: { id: string }) => a.id === auto.id);
    // Run 1 verifies 1 receipt; Run 2 skips duplicate (0 new receipts, 1 skipped) across persistent restart!
    expect(persistedAuto.totalVerified).toBe(1);
    expect(persistedAuto.totalSkipped).toBeGreaterThanOrEqual(1);

    // Approval expiration test via API: create automation with expired approval window -> server enforces pause/expired
    const expiredAuto = await (
      await fetch(`${origin}/api/intentos`, {
        method: "POST",
        headers: { origin, "Content-Type": "application/json" },
        body: JSON.stringify({
          operation: "enable-future-automation",
          name: "Expired Approval Test",
          workflowId: wf.id,
          datasetId: ds.id,
          mode: "manual",
          expiresInHours: 0.0001, // expires in 0.36s
          approved: true,
        }),
      })
    ).json();
    await new Promise((r) => setTimeout(r, 500));
    const expiredExec = await fetch(`${origin}/api/intentos`, {
      method: "POST",
      headers: { origin, "Content-Type": "application/json" },
      body: JSON.stringify({ operation: "automation-action", id: expiredAuto.id, action: "run-now" }),
    });
    expect(expiredExec.status).toBe(409);

    // Cancelling an automation prevents any subsequent execution or scheduled tick
    await fetch(`${origin}/api/intentos`, {
      method: "POST",
      headers: { origin, "Content-Type": "application/json" },
      body: JSON.stringify({ operation: "automation-action", id: persistedAuto.id, action: "cancel" }),
    });
    const afterCancelTick = await (
      await fetch(`${origin}/api/intentos`, {
        method: "POST",
        headers: { origin, "Content-Type": "application/json" },
        body: JSON.stringify({ operation: "automation-action", id: persistedAuto.id, action: "run-now" }),
      })
    ).json();
    expect(afterCancelTick.started).toBe(false);
    expect(afterCancelTick.skippedReason).toMatch(/cancelled/);
  } finally {
    await stopServer(srv1);
    await stopServer(srv2);
    await rm(restartDir, { recursive: true, force: true }).catch(() => {});
  }
});
