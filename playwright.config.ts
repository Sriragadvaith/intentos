import { randomUUID } from "node:crypto";
import { defineConfig, type PlaywrightTestConfig } from "@playwright/test";

const origin = "http://127.0.0.1:3185";
process.env.INTENTOS_TEST_DATA_DIR ??= `.test-data/${randomUUID()}`;

export function integrationConfig(live: boolean): PlaywrightTestConfig {
  return {
    testDir: "./tests/integration",
    ...(live ? { testMatch: "**/live.spec.ts" } : { testIgnore: ["**/live.spec.ts", "**/live-universal.spec.ts", "**/public-showcase.spec.ts"] }),
    workers: 1,
    timeout: live ? 420_000 : 45_000,
    use: { baseURL: origin, trace: "retain-on-failure" },
    webServer: {
      command: "node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3185",
      url: origin,
      timeout: 45_000,
      env: {
        DEMO_ORIGIN: origin,
        INTENTOS_NEXUS_LAB: "true",
        INTENTOS_DATA_DIR: process.env.INTENTOS_TEST_DATA_DIR!,
        INTENTOS_TEST_ACCELERATE: "1",
        ...(live || process.env.NEXUS_LIVE==="1" ? {} : { NEBIUS_API_KEY: " " }),
      },
    },
  };
}

export default defineConfig(integrationConfig(false));
