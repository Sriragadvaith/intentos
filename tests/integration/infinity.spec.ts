import { test, expect } from "@playwright/test";
test("My Websites previews then registers a long Google responder link", async ({
  page,
}) => {
  await page.goto("/websites");
  const form = page.locator(".nexus form");
  if (!(await form.isVisible()))
    await page
      .getByText("Register an authorized website", { exact: true })
      .click();
  await form.getByLabel("Website name").fill("QA responder");
  await form
    .getByLabel("Allowed URLs")
    .fill(
      "https://docs.google.com/forms/d/e/" +
        "A".repeat(52) +
        "/viewform?usp=sharing",
    );
  await expect(form.getByText(/responder link recognized/)).toBeVisible();
  await form.getByLabel("I have permission").check();
  await form.getByRole("button", { name: "Register website" }).click();
  await expect(page.getByText(/Google Forms registration saved/)).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("button", { name: "Remove website and workflows" })
    .click();
  await expect(page.getByText(/Google Forms registration saved/)).toHaveCount(
    0,
  );
});
