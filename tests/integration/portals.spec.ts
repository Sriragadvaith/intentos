import { expect, test } from "@playwright/test";
import { elementId, portals, type PortalId } from "../../src/lib/portals";
import { screenshot } from "./helpers";

for (const portal of ["students", "inventory"] satisfies PortalId[]) {
  test(`${portal} form saves an actual receipt after its layout changes`, async ({ page }) => {
    const definition = portals[portal];
    await page.goto(`/demo/${portal}`);
    const form = page.locator("form[data-ready=true]");
    await expect(form).toBeVisible();
    const first = definition.fields[0];
    await expect(form.locator("label").first()).toHaveText(first.label);
    await expect(page.getByRole("button", { name: definition.originalButton })).toHaveAttribute("id", elementId(portal, "submit", "original"));
    await screenshot(page, `${portal}-original.png`);
    for (const field of definition.fields) {
      const control = page.getByLabel(field.label, { exact: true });
      const value = field.key === "email" ? "original-layout@example.test"
        : field.key === "sku" ? "DEMO-ORIGINAL-001" : definition.example[field.key];
      if (field.type === "select") await control.selectOption(value);
      else await control.fill(value);
    }
    await page.getByRole("button", { name: definition.originalButton }).click();
    await expect(page.getByRole("status")).toContainText(`Saved ${definition.entity}`);
    await screenshot(page, `${portal}-original-receipt.png`);

    await page.getByRole("button", { name: "Change portal layout" }).click();
    await expect(page.getByText("Current layout changed")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Current layout changed")).toBeVisible();
    await expect(form.locator("label").first()).toHaveText(definition.fields.at(-1)!.changedLabel);
    await expect(page.locator(`#${elementId(portal, first.key, "original")}`)).toHaveCount(0);
    await expect(page.locator(`#${elementId(portal, first.key, "changed")}`)).toBeVisible();
    await screenshot(page, `${portal}-changed.png`);
    for (const field of definition.fields) {
      const control = page.getByLabel(field.changedLabel, { exact: true });
      if (field.type === "select") await control.selectOption(definition.example[field.key]);
      else await control.fill(definition.example[field.key]);
    }
    await page.getByRole("button", { name: definition.changedButton }).click();
    await expect(page.getByRole("status")).toContainText(`Saved ${definition.entity}`);
    await expect(page.getByRole("status")).toHaveAttribute("data-receipt", /^[a-f\d-]{36}$/);
    await screenshot(page, `${portal}-receipt.png`);
    await page.getByRole("button", { name: "Restore original layout" }).click();
    await expect(page.getByRole("button", { name: definition.originalButton })).toBeVisible();
  });
}
