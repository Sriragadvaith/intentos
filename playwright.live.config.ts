import { defineConfig } from "@playwright/test";
import { integrationConfig } from "./playwright.config";

export default defineConfig(integrationConfig(true));
