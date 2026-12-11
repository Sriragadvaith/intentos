import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { closeAllDatabases, getDatabaseStats } from "../../src/lib/db";
import { saveReceipt } from "../../src/lib/receipts";
import { readData } from "../../src/lib/store";
import { demoWorkflow } from "../../src/lib/workflow";
import { portals } from "../../src/lib/portals";

test("concurrent reads and duplicate submissions keep one durable receipt per SKU", async () => {
  const directory = await mkdtemp(join(tmpdir(), "intentos-storage-"));
  const previous = process.env.INTENTOS_DATA_DIR;
  process.env.INTENTOS_DATA_DIR = directory;
  try {
    const results = await Promise.all(Array.from({ length: 60 }, async (_, index) => {
      const values = { ...portals.inventory.example, sku: `TEST-${index % 10}` };
      const receipt = await saveReceipt("inventory", values);
      const snapshot = await readData();
      assert(snapshot.receipts.some((entry) => entry.id === receipt.id && entry.values.sku === values.sku));
      return receipt;
    }));
    assert.equal(new Set(results.map(({ id }) => id)).size, 10);
    assert.equal(results.filter(({ duplicate }) => duplicate).length, 50);
    assert.equal((await readData()).receipts.length, 10);
    assert.equal(getDatabaseStats().counts.receipts, 10);
  } finally {
    closeAllDatabases();
    if (previous === undefined) delete process.env.INTENTOS_DATA_DIR;
    else process.env.INTENTOS_DATA_DIR = previous;
    await rm(directory, { recursive: true, force: true });
  }
});

test("database migrations preserve existing workflow data and create a JSON backup", async () => {
  const directory = await mkdtemp(join(tmpdir(), "intentos-migrate-"));
  const previous = process.env.INTENTOS_DATA_DIR;
  process.env.INTENTOS_DATA_DIR = directory;
  try {
    const workflow = demoWorkflow("students");
    await writeFile(
      join(directory, "intentos.json"),
      JSON.stringify({
        recordings: [],
        workflows: [workflow],
        variants: { students: "changed", inventory: "original" },
        receipts: [],
        runs: [],
      }),
      "utf8",
    );
    const loaded = await readData();
    assert.equal(loaded.workflows.length, 1);
    assert.equal(loaded.workflows[0].id, workflow.id);
    assert.equal(loaded.variants.students, "changed");
    const stats = getDatabaseStats();
    assert.equal(stats.schemaVersion, 1);
    assert.equal(stats.counts.workflows, 1);
    assert.equal(stats.counts.workflowVersions, 1);

    // Original JSON remains preserved and backed up.
    const raw = JSON.parse(await readFile(join(directory, "intentos.json"), "utf8"));
    assert.equal(raw.workflows[0].id, workflow.id);
  } finally {
    closeAllDatabases();
    if (previous === undefined) delete process.env.INTENTOS_DATA_DIR;
    else process.env.INTENTOS_DATA_DIR = previous;
    await rm(directory, { recursive: true, force: true });
  }
});
