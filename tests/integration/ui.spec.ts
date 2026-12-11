import { expect, test } from "@playwright/test";
import { screenshot } from "./helpers";
import { demoWorkflow } from "../../src/lib/workflow";

test("redesigned dashboard and portals work across desktop and mobile with zero console errors", async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Teach once. Automate forever." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Student portal" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Inventory portal" })).toBeVisible();

  const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(desktopOverflow).toBe(false);

  // Import recording JSON and verify Export recording button
  const workflow = demoWorkflow("students");
  const recordingPayload = {
    version: 1,
    actions: workflow.steps
      .filter((s) => s.action !== "verify")
      .map((s) => (s.action === "type" || s.action === "select" ? { action: s.action, target: s.target, value: "Demo" } : s)),
  };
  await page.getByLabel("Import extension JSON").setInputFiles({
    name: "recording.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(recordingPayload)),
  });
  await expect(page.getByText("Recording imported.")).toBeVisible();
  const [recDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export recording" }).click(),
  ]);
  expect(recDownload.suggestedFilename()).toBe("intentos-recording.json");

  // Upload CSV and test Remove CSV
  await page.getByLabel("Upload CSV").setInputFiles("public/samples/students.csv");
  await expect(page.getByText("students.csv · 10 rows", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Remove CSV" }).click();
  await expect(page.getByText("students.csv · 10 rows", { exact: false })).toHaveCount(0);

  // Re-upload CSV, load demo template, save mapping, export workflow JSON, review & cancel preview
  await page.getByLabel("Upload CSV").setInputFiles("public/samples/students.csv");
  await page.getByRole("button", { name: "Load demo template" }).click();
  await expect(page.getByRole("button", { name: "Save mapping" })).toBeVisible();
  await page.getByRole("button", { name: "Save mapping" }).click();
  await expect(page.getByText("Mapping saved.")).toBeVisible();

  const [wfDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export workflow JSON" }).click(),
  ]);
  expect(wfDownload.suggestedFilename()).toBe("intentos-workflow.json");

  await screenshot(page, "redesigned-dashboard-desktop.png");

  await page.getByRole("button", { name: "Review submissions" }).click();
  await expect(page.getByRole("heading", { name: /Approve \d+ submissions/ })).toBeVisible();
  await page.getByRole("button", { name: "Cancel preview" }).click();
  await expect(page.getByRole("heading", { name: /Approve \d+ submissions/ })).toHaveCount(0);

  // Mobile responsiveness on Dashboard
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { name: "Teach once. Automate forever." })).toBeVisible();
  const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(mobileOverflow).toBe(false);
  await screenshot(page, "redesigned-dashboard-mobile.png");

  // Portals desktop & mobile
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("link", { name: "Student portal" }).click();
  await expect(page.getByRole("heading", { name: "Student registration" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await screenshot(page, "redesigned-students-portal.png");

  await page.getByRole("link", { name: "Inventory portal" }).click();
  await expect(page.getByRole("heading", { name: "Inventory management" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await screenshot(page, "redesigned-inventory-portal.png");

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
