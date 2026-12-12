import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import {
  calculateNextRunAt,
  controlAutomation,
  enableFutureAutomation,
  executeAutomation,
  listAutomations,
  previewIncrementalDiff,
  tickChronos,
  updateAutomationConfig,
} from "../../src/lib/chronos";
import { parseDataset } from "../../src/lib/datasets";
import { closeAllDatabases, getDatabaseStats } from "../../src/lib/db";
import {
  resolveAuthorizedWatchFolder,
  scanAuthorizedFolder,
  writeDatasetFileToWatchFolder,
} from "../../src/lib/folder-watcher";
import { saveReceipt } from "../../src/lib/receipts";
import { exportAutomationReport, generateExecutionReport, listNotifications } from "../../src/lib/reports";
import { prepareRun } from "../../src/lib/runs";
import { createSchedule, listSchedules, tickDueSchedules } from "../../src/lib/scheduler";
import { readData, updateData } from "../../src/lib/store";
import { demoWorkflow } from "../../src/lib/workflow";

async function withChronosEnv(fn: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), "intentos-chronos-"));
  const previous = process.env.INTENTOS_DATA_DIR;
  const prevAcc = process.env.INTENTOS_TEST_ACCELERATE;
  process.env.INTENTOS_DATA_DIR = dir;
  process.env.INTENTOS_TEST_ACCELERATE = "1";
  try {
    await fn(dir);
  } finally {
    closeAllDatabases();
    if (previous === undefined) delete process.env.INTENTOS_DATA_DIR;
    else process.env.INTENTOS_DATA_DIR = previous;
    if (prevAcc === undefined) delete process.env.INTENTOS_TEST_ACCELERATE;
    else process.env.INTENTOS_TEST_ACCELERATE = prevAcc;
    await rm(dir, { recursive: true, force: true });
  }
}

test("Chronos enables all five modes, validates timezones, and calculates recurrences cleanly", async () => {
  await withChronosEnv(async () => {
    const wf = demoWorkflow("pharmacy");
    await updateData((d) => { d.workflows.unshift(wf); });

    const tzInstant = calculateNextRunAt({ mode: "daily", timezone: "Asia/Kolkata" });
    assert.ok(tzInstant);
    const weekly = calculateNextRunAt({ mode: "weekly", timezone: "Asia/Kolkata" });
    const monthly = calculateNextRunAt({ mode: "monthly", timezone: "Asia/Kolkata" });
    assert.ok(new Date(weekly!).getTime() > new Date(tzInstant!).getTime());
    assert.ok(new Date(monthly!).getTime() > new Date(weekly!).getTime());

    await assert.rejects(
      () => enableFutureAutomation({ workflowId: wf.id, name: "Bad TZ", mode: "daily", timezone: "Mars/Olympus", approved: true }),
      /Unsupported timezone/,
    );

    const chainParent = demoWorkflow("students");
    await updateData((d) => { d.workflows.unshift(chainParent); });

    const createdManual = await enableFutureAutomation({ workflowId: wf.id, name: "Manual pharmacy", mode: "manual", approved: true });
    const createdOnce = await enableFutureAutomation({ workflowId: wf.id, name: "Once pharmacy", mode: "once", runAt: new Date(Date.now() + 60_000).toISOString(), approved: true });
    const createdDaily = await enableFutureAutomation({ workflowId: wf.id, name: "Daily pharmacy", mode: "daily", timezone: "Asia/Kolkata", approved: true });
    const createdWatch = await enableFutureAutomation({ workflowId: wf.id, name: "Watch pharmacy", mode: "dataset_watch", watchFolder: "pharm-watch", approved: true });
    const createdChain = await enableFutureAutomation({ workflowId: wf.id, name: "Chained pharmacy", mode: "workflow_chain", triggerWorkflowId: chainParent.id, approved: true });

    assert.equal(createdManual.mode, "manual");
    assert.equal(createdOnce.mode, "once");
    assert.equal(createdDaily.timezone, "Asia/Kolkata");
    assert.equal(createdWatch.watchFolder, "pharm-watch");
    assert.equal(createdChain.triggerWorkflowId, chainParent.id);

    const paused = await controlAutomation(createdDaily.id, "pause");
    assert.equal(paused.status, "paused");
    const resumed = await controlAutomation(createdDaily.id, "resume");
    assert.equal(resumed.status, "active");

    const updated = await updateAutomationConfig(createdDaily.id, { mode: "interval", intervalMinutes: 5, operationPolicy: "create_and_update" });
    assert.equal(updated.mode, "interval");
    assert.equal(updated.operationPolicy, "create_and_update");

    const dbStats = getDatabaseStats();
    assert.equal(dbStats.schemaVersion, 3);
    assert.equal(dbStats.counts.automations, 5);
  });
});

test("Authorized watch folder confines paths, deduplicates hashes, and quarantines invalid datasets", async () => {
  await withChronosEnv(async (dir) => {
    assert.throws(() => resolveAuthorizedWatchFolder("../outside"), /simple folder name/);
    assert.throws(() => resolveAuthorizedWatchFolder("C:/Windows"), /simple folder name/);

    const wf = demoWorkflow("pharmacy");
    await updateData((d) => { d.workflows.unshift(wf); });
    const auto = await enableFutureAutomation({
      workflowId: wf.id,
      name: "Pharmacy Watch",
      mode: "dataset_watch",
      watchFolder: "pharm-inbox",
      approved: true,
    });

    const validCsv = [
      "batch_number,medicine_name,expiry_date,stock_quantity,supplier",
      "LOT-901,Amoxicillin 500mg,2027-09-01,50,MedSupply Corp",
    ].join("\n");
    await writeDatasetFileToWatchFolder({ folderName: "pharm-inbox", filename: "batch1.csv", content: validCsv });
    await writeDatasetFileToWatchFolder({
      folderName: "pharm-inbox",
      filename: "formula-bad.csv",
      content: "batch_number,medicine_name,expiry_date,stock_quantity,supplier\nLOT-BAD,=CMD(),2027-09-01,10,MedSupply Corp",
    });

    const scan1 = await scanAuthorizedFolder({ automationId: auto.id, watchFolder: "pharm-inbox", workflow: wf });
    assert.equal(scan1.detectedDatasets.length, 1);
    assert.equal(scan1.quarantinedFiles.length, 1);
    assert.ok(existsSync(resolve(dir, "watch", "pharm-inbox", "quarantine")));

    // Second scan of identical batch1.csv must skip hash cleanly
    const scan2 = await scanAuthorizedFolder({ automationId: auto.id, watchFolder: "pharm-inbox", workflow: wf });
    assert.equal(scan2.detectedDatasets.length, 0);
    assert.equal(scan2.skippedCount, 1);
  });
});

test("Incremental execution diff and create_and_update receipt policy distinguish duplicates vs updates", async () => {
  await withChronosEnv(async () => {
    const wf = demoWorkflow("pharmacy");
    const base = { batch_number: "LOT-777", medicine_name: "Saline 500ml", expiry_date: "2027-06-30", stock_quantity: "80", supplier: "MedSupply Corp" };
    const r1 = await saveReceipt("pharmacy", base, false);
    assert.equal(r1.duplicate, false);

    // Same values -> duplicate skipped
    const rDup = await saveReceipt("pharmacy", base, false);
    assert.equal(rDup.duplicate, true);

    // Changed quantity with create_only -> 409 conflict
    const changed = { ...base, stock_quantity: "95" };
    await assert.rejects(() => saveReceipt("pharmacy", changed, false), /different details/);

    // Changed quantity with explicit create_and_update -> updates persisted SQLite receipt
    const rUpd = await saveReceipt("pharmacy", changed, true);
    assert.equal(rUpd.id, r1.id);
    assert.equal(rUpd.updated, true);
    const data = await readData();
    const persisted = data.receipts.find((r) => r.id === r1.id);
    assert.equal(persisted?.values.stock_quantity, "95");

    const other = { ...base, batch_number: "LOT-776" };
    await saveReceipt("pharmacy", other, false);

    const diff = await previewIncrementalDiff(
      wf,
      [
        other, // unchanged duplicate
        { ...changed, stock_quantity: "110" }, // updated quantity for LOT-777
        { batch_number: "LOT-778", medicine_name: "Heparin", expiry_date: "2027-10-01", stock_quantity: "25", supplier: "BioCare Pharma" }, // new
      ],
      ["batch_number", "medicine_name", "expiry_date", "stock_quantity", "supplier"],
    );
    assert.equal(diff.unchangedDuplicateCount, 1);
    assert.equal(diff.updatedCount, 1);
    assert.equal(diff.newCount, 1);
  });
});

test("Security boundaries enforce expiry, workflow drift, max records, and overlapping ticks", async () => {
  await withChronosEnv(async () => {
    const wf = demoWorkflow("pharmacy");
    await updateData((d) => { d.workflows.unshift(wf); });

    const expired = await enableFutureAutomation({
      workflowId: wf.id,
      name: "Expired scope",
      mode: "interval",
      intervalMinutes: 0.02,
      expiresInHours: -1,
      approved: true,
    });
    await assert.rejects(() => executeAutomation(expired.id), /expired/);
    assert.equal((await listAutomations()).find((a) => a.id === expired.id)?.status, "expired");

    const strict = await enableFutureAutomation({
      workflowId: wf.id,
      name: "Scope guard",
      mode: "manual",
      maxRecordsPerRun: 5,
      approved: true,
    });
    await controlAutomation(strict.id, "disable");
    await assert.rejects(() => executeAutomation(strict.id), /revoked/);

    // Overlapping scheduler ticks return skippedOverlap or no double execution
    const sched = await createSchedule({
      workflowId: wf.id,
      name: "Concurrent guard check",
      scheduleType: "recurring",
      intervalMinutes: 1,
      approved: true,
    });
    const [t1, t2] = await Promise.all([tickDueSchedules(), tickDueSchedules()]);
    assert.ok(t1.skippedOverlap || t2.skippedOverlap || (t1.executed === 0 && t2.executed === 0));
    const currentSched = listSchedules().find((s) => s.id === sched.id);
    assert.equal(currentSched?.runsCompleted, 0);
    // Confirm production bounds cannot be bypassed merely by naming INTENTOS_DATA_DIR with .test-data
    delete process.env.INTENTOS_TEST_ACCELERATE;
    try {
      await assert.rejects(
        () => enableFutureAutomation({ workflowId: wf.id, name: "Bypass try", mode: "interval", intervalMinutes: 0.05, approved: true }),
        /Minimum recurring interval/,
      );
      await assert.rejects(
        () => enableFutureAutomation({ workflowId: wf.id, name: "Expiry bypass try", mode: "manual", expiresInHours: 0.01, approved: true }),
        /Minimum production approval window/,
      );
    } finally {
      process.env.INTENTOS_TEST_ACCELERATE = "1";
    }
  });
});

test("Automated reporting exports valid CSV, XLSX, and PDF and creates in-app/email logs", async () => {
  await withChronosEnv(async () => {
    const wf = demoWorkflow("pharmacy");
    const prep = prepareRun(wf, "batch_number,medicine_name,expiry_date,stock_quantity,supplier\nLOT-R1,Bandage,2027-05-01,40,MedSupply Corp");
    const report = generateExecutionReport({
      run: {
        id: prep.id,
        workflowId: wf.id,
        title: wf.title,
        portal: "pharmacy",
        status: "completed",
        createdAt: new Date().toISOString(),
        total: 10,
        verified: 7,
        skipped: 2,
        failed: 1,
        updated: 1,
        durationMs: 2450,
        sourceDataset: "pharmacy-oct.xlsx",
        logs: [],
        recoveries: [{ row: 1, step: 2, target: "Batch", attempt: 1, result: "repaired", detail: "Matched label" }],
      },
      emailNotifyTo: "alerts@pharmacy.example.test",
    });

    const csvOut = exportAutomationReport(report.id, "csv");
    assert.match(csvOut.body.toString("utf8"), /pharmacy-oct\.xlsx/);

    const xlsxOut = exportAutomationReport(report.id, "xlsx");
    assert.equal(xlsxOut.body.subarray(0, 2).toString(), "PK");
    const parsedBack = await parseDataset({ filename: xlsxOut.filename, base64: xlsxOut.body.toString("base64") });
    assert.equal(parsedBack.selectedSheet, "ExecutionReport");
    assert.ok(parsedBack.rows.some((r) => r.Metric === "Verified Records" && r.Value === "7"));

    const pdfOut = exportAutomationReport(report.id, "pdf");
    assert.equal(pdfOut.body.subarray(0, 8).toString("utf8"), "%PDF-1.4");

    const notes = listNotifications();
    assert.equal(notes.length, 2);
    assert.ok(notes.some((n) => n.channel === "in_app"));
    assert.ok(notes.some((n) => n.channel === "email_queued"));

    // Confirm tickChronos completes cleanly without throwing
    const tickRes = await tickChronos();
    assert.equal(tickRes.triggered, 0);
  });
});
