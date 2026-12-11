import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import type { Recording, Workflow } from "./workflow";
import type { PortalId, Variant } from "./portals";
import type { RunView } from "./run-model";

export interface Receipt {
  id: string;
  portal: PortalId;
  values: Record<string, string>;
  createdAt: string;
}

interface Data {
  recordings: Recording[];
  workflows: Workflow[];
  variants: Record<PortalId, Variant>;
  receipts: Receipt[];
  runs: RunView[];
}

function location() {
  const directory = resolve(/* turbopackIgnore: true */ process.env.INTENTOS_DATA_DIR || ".data");
  return { directory, file: resolve(directory, "intentos.json") };
}

// A sync client can briefly hold the destination open during a Windows rename.
// Retry the individual filesystem call, keeping the mutation single-use.
async function retryFileAccess<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (!code || !["EPERM", "EACCES", "EBUSY"].includes(code) || attempt >= 5) throw error;
      await wait(25 * 2 ** attempt);
    }
  }
}

export async function readData(): Promise<Data> {
  try {
    const file = location().file;
    const content = await retryFileAccess(() => readFile(/* turbopackIgnore: true */ file, "utf8"));
    const value = JSON.parse(content) as Data;
    return { ...value, runs: value.runs ?? [] };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return { recordings: [], workflows: [], variants: { students: "original", inventory: "original" }, receipts: [], runs: [] };
  }
}

// Next may bundle routes separately. Share the write queue within the Node process.
const storage = globalThis as typeof globalThis & { intentOSStorageQueue?: Promise<unknown> };

export function updateData<T>(mutate: (data: Data) => T): Promise<T> {
  const operation = (storage.intentOSStorageQueue ?? Promise.resolve()).catch(() => {}).then(async () => {
    const { directory, file } = location();
    const data = await readData();
    const result = mutate(data);
    await mkdir(directory, { recursive: true });
    const temporary = `${file}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, JSON.stringify(data, null, 2), { mode: 0o600 });
      await retryFileAccess(() => rename(temporary, file));
    } finally {
      await unlink(temporary).catch(() => {});
    }
    return result;
  });
  storage.intentOSStorageQueue = operation;
  return operation;
}
