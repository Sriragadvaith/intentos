import { createReadStream } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { parse } from "csv-parse";
import { label, clean } from "../src/lib/nexus";

async function prepare(files: string[]) {
  if (!files.length || files.length > 100)
    throw Error("Supply 1–100 CSV files with matching column headings.");
  const root = resolve(".data", "prepared");
  await mkdir(root, { recursive: true });
  const folder = await mkdtemp(join(root, "batch-"));
  const hashes = new Set<string>();
  let header: string[] | undefined,
    total = 0,
    valid = 0,
    duplicates = 0,
    invalid = 0,
    index = 0;
  let batch: Record<string, string>[] = [];
  const errors: { file: number; row: number; reason: string }[] = [];
  const flush = async () => {
    if (batch.length) {
      await writeFile(
        join(folder, `rows-${++index}.json`),
        JSON.stringify(batch),
      );
      batch = [];
    }
  };
  for (const [fileIndex, filename] of files.entries()) {
    let row = 0;
    const stream = createReadStream(filename);
    const parser = parse({
      bom: true,
      skip_empty_lines: true,
      max_record_size: 65536,
      relax_column_count: true,
    });
    stream.on("error", (e) => parser.destroy(e));
    stream.pipe(parser);
    try {
      for await (const cells of parser as AsyncIterable<string[]>) {
        row++;
        if (row === 1) {
          const names = cells.map((s) => s.trim());
          if (
            names.length > 32 ||
            new Set(names).size !== names.length ||
            names.some((n) => !label.safeParse(n).success)
          )
            throw Error("Invalid headings.");
          if (header && JSON.stringify(names) !== JSON.stringify(header))
            throw Error("Column headings differ between files.");
          header = names;
          continue;
        }
        if (++total > 100000) throw Error("Preparation limit is 100,000 rows.");
        const values = cells.map((s) => s.trim());
        if (
          !header ||
          values.length !== header.length ||
          values.some(
            (v) => !clean(v) || /^[=+@]/.test(v) || /^-[^0-9]/.test(v),
          )
        ) {
          invalid++;
          errors.push({
            file: fileIndex + 1,
            row,
            reason: "Missing, unsafe or mismatched field",
          });
          continue;
        }
        const hash = createHash("sha256")
          .update(JSON.stringify(values))
          .digest("hex");
        if (hashes.has(hash)) {
          duplicates++;
          continue;
        }
        hashes.add(hash);
        batch.push(Object.fromEntries(header.map((h, i) => [h, values[i]])));
        valid++;
        if (batch.length === 25) await flush();
      }
      if (!row) throw Error("Empty file.");
    } finally {
      stream.destroy();
      parser.destroy();
    }
  }
  await flush();
  const report = {
    files: files.length,
    total,
    valid,
    duplicates,
    invalid,
    batches: index,
  };
  await writeFile(join(folder, "errors.json"), JSON.stringify(errors));
  await writeFile(join(folder, "manifest.json"), JSON.stringify(report));
  console.log(JSON.stringify({ ...report, folder }));
}
prepare(process.argv.slice(2)).catch(() => {
  console.error(
    "Preparation failed. Check files, headings, record sizes and limits. Only directories containing a manifest are complete.",
  );
  process.exitCode = 1;
});
