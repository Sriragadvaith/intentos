import { defineConfig } from "@playwright/test";
import { integrationConfig } from "./playwright.config";

const base = integrationConfig(true);
export default defineConfig({
  ...base,
  testMatch: "**/live-universal.spec.ts",
  timeout: 600_000,
});
