import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseDataset, toSafeCsv } from "../../src/lib/datasets";
import { closeAllDatabases } from "../../src/lib/db";
import { proposeFieldMappings } from "../../src/lib/mapper";
import {
  compareWorkflowVersions,
  listWorkflowVersions,
  restoreWorkflowVersion,
  saveApprovedMapping,
} from "../../src/lib/memory";
import { planFromInstruction } from "../../src/lib/planner";
import { registerWebsiteProfile, validateProfileOriginSafety } from "../../src/lib/profiles";
import { prepareRun, runHistory, startRun } from "../../src/lib/runs";
import { cancelSchedule, createSchedule, tickDueSchedules } from "../../src/lib/scheduler";
import { getOperationalAnalytics } from "../../src/lib/db";
import { learnFromMultipleDemonstrations } from "../../src/lib/orchestrator";
import { updateData } from "../../src/lib/store";
import { demoPortalIds, portals } from "../../src/lib/portals";
import { instantiateTemplate, workflowTemplates } from "../../src/lib/templates";
import { validateRows } from "../../src/lib/datasets";
import { readFileSync } from "node:fs";
import { demoWorkflow, recordingImport, type Recording } from "../../src/lib/workflow";
import { buildXlsxBuffer } from "../helpers/xlsx";

async function withTempDataDir(fn: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), "intentos-cortex-"));
  const previous = process.env.INTENTOS_DATA_DIR;
  process.env.INTENTOS_DATA_DIR = dir;
  try {
    await fn(dir);
  } finally {
    closeAllDatabases();
    if (previous === undefined) delete process.env.INTENTOS_DATA_DIR;
    else process.env.INTENTOS_DATA_DIR = previous;
    await rm(dir, { recursive: true, force: true });
  }
}

test("parseDataset ingests multi-sheet XLSX, JSON arrays, and rejects malformed, macro, legacy XLS, and oversized inputs", async () => {
  const xlsx = buildXlsxBuffer([
    { name: "EmptyNotes", rows: [["note"], [""]] },
    {
      name: "Students",
      rows: [
        ["Student Full Name", "Email Address", "Course"],
        ["Ada Lovelace", "ada@xlsx.example.test", "Computer Science"],
        ["Alan Turing", "alan@xlsx.example.test", "Design"],
      ],
    },
  ]);

  const parsedXlsx = await parseDataset({
    filename: "students.xlsx",
    base64: xlsx.toString("base64"),
    sheet: "Students",
  });
  assert.equal(parsedXlsx.format, "xlsx");
  assert.deepEqual(parsedXlsx.sheets, ["EmptyNotes", "Students"]);
  assert.equal(parsedXlsx.selectedSheet, "Students");
  assert.equal(parsedXlsx.rowCount, 2);
  assert.equal(parsedXlsx.rows[0]["Student Full Name"], "Ada Lovelace");

  const parsedJson = await parseDataset({
    filename: "inventory.json",
    csv: JSON.stringify([{ sku: "JSON-001", product: "Oscilloscope", quantity: 3, category: "Lab" }]),
  });
  assert.equal(parsedJson.format, "json");
  assert.equal(parsedJson.rowCount, 1);

  const safe = toSafeCsv(["col"], [{ col: "=CMD()" }]);
  assert.match(safe, /'=CMD\(\)/);

  await assert.rejects(() => parseDataset({ filename: "legacy.xls", base64: Buffer.from("d0cf11e0", "hex").toString("base64") }), /Legacy \.xls/);
  await assert.rejects(() => parseDataset({ filename: "macro.xlsm", base64: xlsx.toString("base64") }), /Macro-enabled \.xlsm/);
  await assert.rejects(() => parseDataset({ filename: "bad.xlsx", base64: Buffer.from("not-a-zip").toString("base64") }), /Malformed \.xlsx/);
  await assert.rejects(
    () =>
      parseDataset({
        filename: "formula.json",
        csv: JSON.stringify([{ name: "=SUM(A1:A2)" }]),
      }),
    /formulas/,
  );
  const tooManyRows = Array.from({ length: 251 }, (_, i) => ({ name: `S${i}` }));
  await assert.rejects(() => parseDataset({ filename: "big.json", csv: JSON.stringify(tooManyRows) }), /250/);
});

test("hybrid auto-mapper proposes semantic mappings, remembers approved mappings, and flags missing fields", async () => {
  await withTempDataDir(async () => {
    const result = await proposeFieldMappings({
      portal: "students",
      columns: ["Student Full Name", "Email Address", "Course"],
      useNebiusFallback: false,
    });
    assert.deepEqual(result.mappings.name, { source: "csv", column: "Student Full Name" });
    assert.deepEqual(result.mappings.email, { source: "csv", column: "Email Address" });
    assert.deepEqual(result.mappings.program, { source: "csv", column: "Course" });

    saveApprovedMapping("students", ["Custom Col", "Email Address", "Course"], {
      name: { source: "csv", column: "Custom Col" },
      email: { source: "csv", column: "Email Address" },
      program: { source: "csv", column: "Course" },
      term: { source: "static", value: "Spring 2027" },
    });

    const remembered = await proposeFieldMappings({
      portal: "students",
      columns: ["Custom Col", "Email Address", "Course"],
      useNebiusFallback: false,
    });
    assert.equal(remembered.proposals[0].source, "memory");
    assert.deepEqual(remembered.mappings.name, { source: "csv", column: "Custom Col" });
  });
});

test("workflow versioning creates revisions, compares diffs, and restores prior revisions", async () => {
  await withTempDataDir(async () => {
    const wf = demoWorkflow("students");
    await updateData((data) => {
      data.workflows.unshift(wf);
    });
    await updateData((data) => {
      data.workflows[0] = {
        ...data.workflows[0],
        steps: data.workflows[0].steps.map((s) =>
          s.action === "select" && s.target.field === "term" ? { ...s, binding: { source: "static", value: "Spring 2027" } } : s,
        ),
      };
    });
    const versions = listWorkflowVersions(wf.id);
    assert.equal(versions.length, 2);
    const diff = compareWorkflowVersions(wf.id, 1, 2);
    assert.ok(diff && diff.changes.length === 1);
    const restored = restoreWorkflowVersion(wf.id, 1);
    assert.ok(restored);
    assert.equal(listWorkflowVersions(wf.id).length, 3);
  });
});

test("natural language planner generates inspectable plans and identifies unsupported tasks", async () => {
  await withTempDataDir(async () => {
    const plan = await planFromInstruction({
      instruction: "Register all students from this Excel sheet",
      columns: ["Student Full Name", "Email Address", "Course"],
      useNebius: false,
    });
    assert.equal(plan.supported, true);
    assert.equal(plan.portal, "students");
    assert.equal(plan.requiresApproval, true);
    assert.ok(plan.workflow);

    const unsupported = await planFromInstruction({
      instruction: "Log into external bank and transfer funds",
      useNebius: false,
    });
    assert.equal(unsupported.supported, false);
  });
});

test("website profiles enforce consent, block external sites by default, and block SSRF/private IPs", async () => {
  await withTempDataDir(async () => {
    await assert.rejects(
      () =>
        registerWebsiteProfile({
          name: "Unauthorized",
          origin: "http://127.0.0.1:3000",
          allowedPaths: ["/demo/students"],
          userConsent: false,
        }),
      /consent/,
    );
    await assert.rejects(() => validateProfileOriginSafety("https://example.com", false), /disabled by default/);
    await assert.rejects(() => validateProfileOriginSafety("http://169.254.169.254", true), /disabled by default/);
    process.env.INTENTOS_ENABLE_EXTERNAL_PROFILES = "true";
    try {
      await assert.rejects(() => validateProfileOriginSafety("http://169.254.169.254", true), /HTTPS/);
      await assert.rejects(() => validateProfileOriginSafety("https://169.254.169.254", true), /metadata|Private/);
      await assert.rejects(() => validateProfileOriginSafety("https://10.0.0.5", true), /Private/);
    } finally {
      delete process.env.INTENTOS_ENABLE_EXTERNAL_PROFILES;
    }
  });
});

test("expired approvals are rejected and interrupted runs require fresh preparation", async () => {
  await withTempDataDir(async () => {
    const wf = demoWorkflow("students");
    const prep = prepareRun(wf, "name,email,program\nAlice,alice@exp.example.test,Design");
    const runsMap = (globalThis as { intentOSRuns?: Map<string, { expires: number }> }).intentOSRuns;
    const entry = runsMap?.get(prep.id);
    assert.ok(entry);
    entry.expires = Date.now() - 1_000;
    await assert.rejects(() => startRun(prep.id, false), /expired/);

    const interrupted = runHistory([
      {
        id: "11111111-1111-4111-8111-111111111111",
        workflowId: wf.id,
        title: wf.title,
        portal: "students",
        status: "running",
        createdAt: new Date().toISOString(),
        total: 1,
        verified: 0,
        skipped: 0,
        failed: 0,
        logs: [],
        recoveries: [],
      },
    ]);
    assert.equal(interrupted[0].status, "interrupted");
  });
});

test("scheduler requires approval, expires safely, and supports cancellation", async () => {
  await withTempDataDir(async () => {
    const wf = demoWorkflow("students");
    await updateData((data) => {
      data.workflows.unshift(wf);
    });
    await assert.rejects(
      () =>
        createSchedule({
          workflowId: wf.id,
          name: "Unapproved job",
          scheduleType: "once",
          approved: false,
        }),
      /approval/,
    );
    const created = await createSchedule({
      workflowId: wf.id,
      name: "Expired check",
      scheduleType: "once",
      expiresInHours: -1,
      approved: true,
    });
    const tick = await tickDueSchedules();
    assert.equal(tick.paused, 1);

    const active = await createSchedule({
      workflowId: wf.id,
      name: "Cancellable check",
      scheduleType: "recurring",
      intervalMinutes: 30,
      approved: true,
    });
    const cancelled = cancelSchedule(active.id);
    assert.equal(cancelled.status, "cancelled");
  });
});

test("multiple-demonstration learning distinguishes varying fields from constant fields", async () => {
  await withTempDataDir(async () => {
    const base = demoWorkflow("students");
    const makeRec = (id: string, name: string, email: string, program: string, term: string) => {
      const vals: Record<string, string> = { name, email, program, term };
      const actions = base.steps.flatMap((step): Recording["actions"] => {
        if (step.action === "verify") return [];
        if (step.action === "type" || step.action === "select") {
          return [{ action: step.action, target: step.target, value: vals[step.target.field] }];
        }
        if (step.action === "navigate" || step.action === "click") return [step];
        return [];
      });
      return { ...recordingImport.parse({ version: 1, actions }), id, createdAt: new Date().toISOString() };
    };
    const r1 = makeRec("11111111-1111-4111-8111-111111111111", "Alice", "alice@multi.test", "Design", "Fall 2026");
    const r2 = makeRec("22222222-2222-4222-8222-222222222222", "Bob", "bob@multi.test", "Business", "Fall 2026");
    const learned = await learnFromMultipleDemonstrations({
      recordings: [r1, r2],
      columns: ["Student Full Name", "Email Address", "Course"],
    });
    assert.deepEqual(learned.varyingFields, ["name", "email", "program"]);
    assert.deepEqual(learned.constantFields, ["term"]);
    const analytics = getOperationalAnalytics();
    assert.equal(typeof analytics.totalJobs, "number");
  });
});

test("durable queue transitions a second approved run to queued instead of dropping it", async () => {
  await withTempDataDir(async () => {
    const wf = demoWorkflow("students");
    const p1 = prepareRun(wf, "name,email,program\nQ1,q1@queue.test,Design");
    const p2 = prepareRun(wf, "name,email,program\nQ2,q2@queue.test,Business");
    const runsMap = (globalThis as { intentOSRuns?: Map<string, { view: { status: string } }> }).intentOSRuns;
    // Simulate an active running job in the isolated worker while approving p2.
    runsMap!.get(p1.id)!.view.status = "running";
    const queued = await startRun(p2.id, false);
    assert.equal(queued.status, "queued");
    // Clean up simulated state so no background worker launches.
    runsMap!.delete(p1.id);
    runsMap!.delete(p2.id);
  });
});

test("all 7 downloadable CSV/XLSX samples, all 7 NL industry objectives, and all 9 templates validate cleanly", async () => {
  await withTempDataDir(async () => {
    for (const portal of demoPortalIds) {
      const xlsxBuf = readFileSync(`public/samples/${portal}.xlsx`);
      const parsed = await parseDataset({ filename: `${portal}.xlsx`, base64: xlsxBuf.toString("base64") });
      assert.equal(parsed.rowCount, 10, `${portal}.xlsx should have 10 rows`);
      const wf = demoWorkflow(portal);
      const checked = validateRows(wf, parsed.rows, parsed.columns);
      assert.equal(checked.invalidRows.length, 0, `${portal}.xlsx had invalid rows: ${JSON.stringify(checked.invalidRows)}`);
      assert.equal(checked.validRows.length, 10);
    }

    const nlSamples: Array<[string, string]> = [
      ["Upload these products to my approved ecommerce website", "ecommerce"],
      ["Update medicine stock using this pharmacy spreadsheet", "pharmacy"],
      ["Register these logistics shipments", "logistics"],
      ["Complete employee onboarding records for HR", "hr"],
      ["Register all students from this Excel sheet", "students"],
      ["Update inventory warehouse stock quantities", "inventory"],
      ["Reserve campus lab facilities", "facilities"],
    ];
    for (const [instruction, expectedPortal] of nlSamples) {
      const plan = await planFromInstruction({ instruction, useNebius: false });
      assert.equal(plan.supported, true, `Expected supported for: ${instruction}`);
      assert.equal(plan.portal, expectedPortal);
    }

    assert.ok(workflowTemplates.length >= 8);
    for (const tpl of workflowTemplates) {
      const wf = instantiateTemplate(tpl.id);
      assert.equal(wf.portal, tpl.portal);
      assert.ok(portals[wf.portal]);
    }
  });
});


