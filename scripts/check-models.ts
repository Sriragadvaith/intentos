import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { RequestError } from "../src/lib/http";
import { checkNebius, listModels, modelName, TokenFactoryError } from "../src/lib/nebius";

interface Check {
  check: string;
  model?: string;
  elapsedMs: number;
  ok: boolean;
  status?: number;
  error?: string;
}

const checks: Check[] = [];

async function measure<T>(check: string, action: () => Promise<T>, model?: string) {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  try {
    const result = await action();
    checks.push({ check, model, elapsedMs: elapsed(), ok: true });
    return result;
  } catch (error) {
    checks.push({
      check, model, elapsedMs: elapsed(), ok: false,
      status: error instanceof TokenFactoryError ? error.providerStatus : undefined,
      error: error instanceof RequestError ? error.message : "Provider response unreadable.",
    });
  }
}

async function verify() {
  const beam = "reflection/beam";
  const catalog = await measure("Authenticated model catalog", listModels);
  const candidates = new Set([beam, modelName(), "openai/gpt-oss-120b", "Qwen/Qwen3-30B-A3B-Instruct-2507", "zai-org/GLM-5.3-Flash"]);
  let selected: string | undefined;
  for (const model of candidates) {
    if (model !== beam && !catalog?.includes(model)) continue;
    const schema = await measure("Native JSON schema", () => checkNebius(model, true), model);
    if (checks.at(-1)?.status === 401) break;
    const normal = await measure("IntentOS JSON with Zod", () => checkNebius(model), model);
    if (normal && (schema || !selected)) selected = model;
    if (normal && schema) break;
    if (checks.at(-1)?.status === 401) break;
  }
  const report = {
    checkedAt: new Date().toISOString(),
    beamInCatalog: catalog?.includes(beam) ?? null,
    selectedModel: selected ?? null,
    checks,
  };
  const directory = process.env.INTENTOS_EVIDENCE_DIR;
  if (directory) {
    await mkdir(directory, { recursive: true });
    await writeFile(resolve(directory, "model-checks.json"), JSON.stringify(report, null, 2));
  }
  console.log(JSON.stringify(report, null, 2));
  if (!selected) process.exitCode = 1;
}

void verify();
