import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, type APIRequestContext, type Page } from "@playwright/test";
import type { RunView } from "../../src/lib/run-model";

export function post(request: APIRequestContext, origin: string, operation: string, data: object = {}) {
  return request.post("/api/intentos", { headers: { origin }, data: { operation, ...data } });
}

export async function runState(request: APIRequestContext, id: string, status: RunView["status"], timeout = 25_000) {
  let run: RunView | undefined;
  await expect.poll(async () => {
    const response = await request.get("/api/intentos");
    if (!response.ok()) return false;
    const { runs } = await response.json() as { runs: RunView[] };
    run = runs.find((entry) => entry.id === id);
    return Boolean(run && run.status !== "running" && run.status !== "prepared" && run.status !== "queued");
  }, { timeout }).toBe(true);
  expect(run!.status, run!.logs.at(-1)?.message).toBe(status);
  return run!;
}

export async function evidence(filename: string, value: unknown) {
  const root = process.env.INTENTOS_EVIDENCE_DIR;
  if (!root) return;
  await mkdir(root, { recursive: true });
  await writeFile(resolve(root, filename), JSON.stringify(value, null, 2));
}

export async function screenshot(page: Page, filename: string) {
  const root = process.env.INTENTOS_EVIDENCE_DIR;
  if (!root) return;
  await mkdir(root, { recursive: true });
  await page.screenshot({ path: resolve(root, filename), fullPage: true, animations: "disabled" });
}

export async function storeSnapshot() {
  return JSON.parse(await readFile(resolve(process.env.INTENTOS_TEST_DATA_DIR!, "intentos.json"), "utf8"));
}
