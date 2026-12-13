import { randomUUID } from "node:crypto";
import { defineConfig } from "@playwright/test";

const origin = "http://127.0.0.1:3198";
process.env.INTENTOS_PUBLIC_TEST_DIR ??= `.test-data/public-showcase-${randomUUID()}`;

export default defineConfig({
  testDir: "./tests/integration",
  testMatch: "**/public-showcase.spec.ts",
  workers: 1,
  timeout: 120_000,
  use: { baseURL: origin },
  webServer: {
    command: "node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3198",
    url: origin,
    timeout: 45_000,
    env: {
      INTENTOS_PUBLIC_SHOWCASE: "true",
      INTENTOS_DATA_DIR: process.env.INTENTOS_PUBLIC_TEST_DIR,
      DEMO_ORIGIN: origin,
    },
  },
});
