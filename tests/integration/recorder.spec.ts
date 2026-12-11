import { expect, test } from "@playwright/test";
import { evidence, screenshot } from "./helpers";
import { recorderSession } from "./recorder-session";

test("Chrome MV3 records and exports a demonstration with pause and secret filtering", async ({ baseURL }) => {
  const session = await recorderSession(baseURL!);
  const { context, tab, popup, status } = session;
  try {
    await session.start();

    await tab.locator("form").evaluate((form) => {
      const sensitive = document.createElement("input");
      Object.assign(sensitive, { id: "private-credential", type: "password", name: "password" });
      sensitive.dataset.intentosField = "name";
      form.append(sensitive);
    });
    await tab.locator("#private-credential").fill("EXCLUDED_PASSWORD");
    await tab.locator("#students-name").fill("Bearer FAKE-TEST-ONLY-1234");
    await tab.locator("#students-email").focus();
    await popup.locator("#pause").evaluate((button: HTMLButtonElement) => button.click());
    await expect(status).toContainText("Paused");
    await screenshot(popup, "recorder-paused.png");
    await tab.locator("#students-name").fill("EXCLUDED_WHILE_PAUSED");
    await tab.locator("#students-email").focus();
    await popup.locator("#resume").evaluate((button: HTMLButtonElement) => button.click());
    await expect(status).toContainText("Recording");

    await tab.goto(`${baseURL}/demo/inventory`);
    await expect(tab.locator("form[data-ready=true]")).toBeVisible();
    await tab.getByLabel("SKU", { exact: true }).click();
    await tab.getByLabel("SKU", { exact: true }).fill("EXT-001");
    await tab.getByLabel("Product name").fill("Recorder test item");
    await tab.getByLabel("Quantity").fill("12");
    await tab.getByLabel("Category").selectOption("Lab");
    await tab.getByLabel("Warehouse").selectOption("South");
    await tab.getByRole("button", { name: "Add inventory" }).click();
    await expect(tab.getByRole("status")).toContainText("Saved stock record");
    const { raw: exported, recording } = await session.exportRecording();
    expect(recording.actions).toEqual(expect.arrayContaining([
      { action: "navigate", path: "/demo/students" },
      { action: "navigate", path: "/demo/inventory" },
      expect.objectContaining({ action: "click", target: expect.objectContaining({ field: "sku", name: "SKU", label: "SKU", role: "textbox" }) }),
      expect.objectContaining({ action: "type", value: "Recorder test item" }),
      expect.objectContaining({ action: "select", value: "South" }),
      expect.objectContaining({ action: "click", target: expect.objectContaining({ field: "submit" }) }),
    ]));
    expect(exported).not.toMatch(/EXCLUDED|FAKE-TEST/);
    await evidence("exported-recording.json", JSON.parse(exported));
    await screenshot(popup, "recorder-export.png");
    await popup.getByRole("button", { name: "Reset" }).click();
    await expect(status).toHaveText("Idle · 0 actions");
  } finally {
    await context.close();
  }
});
