import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, expect } from "@playwright/test";
import { recordingImport } from "../../src/lib/workflow";

export async function recorderSession(origin: string, portal = "students") {
  const path = resolve("extension");
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium", headless: true,
    args: [`--disable-extensions-except=${path}`, `--load-extension=${path}`],
  });
  try {
    const [tab] = context.pages();
    await tab.goto(`${origin}/demo/${portal}`);
    await expect(tab.locator("form[data-ready=true]")).toBeVisible();
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
    const popup = await context.newPage();
    await popup.goto(new URL("/popup.html", worker.url()).href);
    const status = popup.getByRole("status");
    await expect(status).toContainText("Idle");

    return {
      context, tab, popup, status,
      async start() {
        await tab.bringToFront();
        await popup.locator("#start").evaluate((button: HTMLButtonElement) => button.click());
        await expect(status).toContainText("Recording");
      },
      async exportRecording() {
        await popup.locator("#stop").evaluate((button: HTMLButtonElement) => button.click());
        await expect(status).toContainText("Stopped");
        const [download] = await Promise.all([popup.waitForEvent("download"), popup.getByRole("button", { name: "Export JSON" }).click()]);
        const raw = await readFile(await download.path(), "utf8");
        return { raw, recording: recordingImport.parse(JSON.parse(raw)) };
      },
    };
  } catch (error) {
    await context.close();
    throw error;
  }
}
