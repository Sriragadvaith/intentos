import assert from "node:assert/strict";
import { mkdtemp, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { saveReceipt } from "../../src/lib/receipts";
import { readData } from "../../src/lib/store";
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
  } finally {
    if (previous === undefined) delete process.env.INTENTOS_DATA_DIR;
    else process.env.INTENTOS_DATA_DIR = previous;
    await unlink(join(directory, "intentos.json")).catch(() => {});
    await rmdir(directory);
  }
});
