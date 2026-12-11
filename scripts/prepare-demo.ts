import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { prepareRows, sameValues } from "../src/lib/csv";
import { workflowSchema } from "../src/lib/workflow";

// Use private evidence from a successful live suite. Never restore approvals,
// receipts or execution state into a rehearsal workspace.
const changedBatch = z.object({
  workflowSource: z.literal("nebius"),
  run: z.object({
    workflowId: z.uuid(), status: z.literal("completed"), total: z.literal(10),
    verified: z.literal(10), failed: z.literal(0), skipped: z.literal(0),
  }),
  receipts: z.array(z.object({
    id: z.uuid(), portal: z.string(), values: z.record(z.string(), z.string()),
  })).length(10),
});

async function prepare() {
  const [, , source, name] = process.argv;
  if (!source || !/^jury-[a-z0-9-]{1,60}$/i.test(name ?? "")) {
    throw new Error("usage");
  }
  const workflows = [];
  for (const portal of ["students", "inventory"] as const) {
    const read = async (suffix: string) =>
      JSON.parse(await readFile(join(source, `${portal}-${suffix}.json`), "utf8"));
    const generation = z.object({ status: z.literal(201), response: workflowSchema }).parse(await read("generation"));
    const workflow = generation.response;
    const { run, receipts } = changedBatch.parse(await read("changed"));
    const rows = prepareRows(workflow, await readFile(join("public", "samples", portal + ".csv"), "utf8"));
    if (workflow.portal !== portal || workflow.source !== "nebius" || workflow.id !== run.workflowId
      || rows.length !== 10 || new Set(receipts.map(({ id }) => id)).size !== 10
      || !rows.every((row) => receipts.some((r) => r.portal === portal && sameValues(row, r.values)))) {
      throw new Error("mismatch");
    }
    workflows.push(workflow);
  }
  const folder = join(".test-data", name);
  await mkdir(".test-data", { recursive: true });
  await mkdir(folder); // Intentionally fail on reuse, including existing links.
  await writeFile(join(folder, "intentos.json"), JSON.stringify({
    recordings: [], workflows, variants: { students: "original", inventory: "original" }, receipts: [], runs: [],
  }, null, 2), { flag: "wx", mode: 0o600 });
  console.log(`Prepared ${folder} with two validated workflows and zero receipts.`);
}

prepare().catch((error) => {
  console.error(error?.code === "EEXIST"
    ? "Workspace already exists. Choose a fresh jury name."
    : "Use demo:prepare -- <successful live evidence directory> jury-<new-name>. Check the generation and changed batch evidence for both portals.");
  process.exitCode = 1;
});
