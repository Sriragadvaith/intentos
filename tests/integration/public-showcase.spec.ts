import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

test("public showcase keeps visuals and seven read-only portals while every automation API is closed", async ({ page, request }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByText("Teach once. Automate forever.", { exact: false }).first()).toBeVisible();
  await page.screenshot({ path: ".test-data/public-showcase-desktop.png", fullPage: true });

  await page.goto("/execution");
  await expect(page.getByRole("region", { name: "Public showcase notice" })).toBeVisible();
  const explorer = page.getByRole("region", { name: "Interactive feature explanation" });
  await explorer.getByRole("button", { name: "Play", exact: true }).click();
  await expect(explorer.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await explorer.getByRole("button", { name: "Replay", exact: true }).click();

  for (const portal of ["ecommerce", "pharmacy", "logistics", "hr", "students", "inventory", "facilities"]) {
    await page.goto(`/demo/${portal}`);
    await expect(page.getByText(/Public preview: change the layout/)).toBeVisible();
    const form = page.locator("form");
    const original = await form.locator("[id]").first().getAttribute("id");
    await page.getByRole("button", { name: "Change portal layout" }).click();
    await expect(page.getByText("Current layout changed")).toBeVisible();
    expect(await form.locator("[id]").first().getAttribute("id")).not.toBe(original);
    await expect(form.locator('button[type="submit"]')).toBeDisabled();
  }

  for (const route of ["/api/intentos", "/api/intentos/events", "/api/intentos/reports?id=x", "/api/nexus"]) {
    expect((await request.get(route)).status()).toBe(503);
  }
  for (const route of ["/api/intentos", "/api/nexus", "/api/demo/students/submit"]) {
    expect((await request.post(route, { data: {} })).status()).toBe(503);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/docs");
  await expect(page.getByRole("region", { name: "Interactive feature explanation" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: ".test-data/public-showcase-mobile.png", fullPage: true });
  expect(errors).toEqual([]);
  expect(existsSync(resolve(process.env.INTENTOS_PUBLIC_TEST_DIR!))).toBe(false);
});
