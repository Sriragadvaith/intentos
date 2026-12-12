import { expect, test } from "@playwright/test";
import { screenshot } from "./helpers";

test("Omega III playback is isolated, keyboard accessible, and responsive", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const mutations: string[] = [];
  const errors: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && request.url().includes("/api/"))
      mutations.push(request.url());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  for (const route of ["recorder", "workflows", "datasets", "demos"]) {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(`/${route}`);
    const region = page.getByRole("region", {
      name: `${route} cinematic demonstration`,
    });
    await region.getByRole("button", { name: "Explore demonstration" }).click();
    await expect(region.locator("canvas")).toBeVisible();
    await region
      .getByRole("button", { name: "Next step", exact: true })
      .click();
    await expect(region.getByRole("status")).toContainText(
      "Illustrative step 2/",
    );
    await region.getByRole("button", { name: "Play", exact: true }).click();
    await expect(
      region.getByRole("button", { name: "Pause", exact: true }),
    ).toBeVisible();
    await region.getByRole("button", { name: "Pause", exact: true }).click();
    await region.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(
      region.getByRole("button", { name: "Next step", exact: true }),
    ).toBeDisabled();
    await region.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(region.getByRole("status")).toContainText(
      "Illustrative step 1/",
    );
    await region.getByRole("button", { name: "Replay", exact: true }).click();
    await region.getByRole("button", { name: "Pause", exact: true }).click();
    if (route === "recorder") {
      await region
        .getByRole("button", { name: "Start sample recording" })
        .click();
      await region.getByRole("button", { name: /Observe navigation/ }).click();
      await region
        .getByRole("button", { name: "Stop sample recording" })
        .click();
      await region
        .getByText("View synthetic captured events", { exact: true })
        .click();
      await expect(region.locator("pre")).toContainText('"action": "navigate"');
    }
    if (route === "demos") {
      await region
        .getByRole("button", { name: "Pharmacy Administration", exact: true })
        .click();
      await expect(
        region.getByRole("link", { name: "Open Demo Portal" }),
      ).toHaveAttribute("href", "/demo/pharmacy");
    }
    await region.getByRole("button", { name: "Reset", exact: true }).click();
    await region
      .getByRole("checkbox", { name: "Wireframe", exact: true })
      .check();
    await expect(region.locator("canvas")).toBeVisible();
    await region
      .getByRole("checkbox", { name: "Wireframe", exact: true })
      .uncheck();
    await region.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(region.locator("canvas")).toBeVisible();
    await page.evaluate(() => window.scrollTo(0,0));
    await screenshot(page, `omega3-${route}-desktop.png`);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await screenshot(page, `omega3-${route}-mobile.png`);
    await region.getByRole("button", { name: "Reset", exact: true }).click();
    await region
      .getByRole("checkbox", { name: "Reduce motion", exact: true })
      .check();
    await expect(region.locator("canvas")).toHaveCount(0);
    await expect(
      region.getByRole("button", { name: "Play", exact: true }),
    ).toBeDisabled();
    await region
      .getByRole("button", { name: "Next step", exact: true })
      .focus();
    await page.keyboard.press("Enter");
    await expect(region.getByRole("status")).toContainText(
      "Illustrative step 2/",
    );
  }
  expect(mutations).toEqual([]);
  expect(errors).toEqual([]);
});

test("Omega III industry previews and WebGL fallback preserve all portal actions", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: Parameters<typeof original>
    ) {
      if (String(args[0]).includes("webgl")) return null;
      return original.apply(this, args);
    } as typeof original;
  });
  for (const portal of [
    "ecommerce",
    "pharmacy",
    "logistics",
    "hr",
    "students",
    "inventory",
    "facilities",
  ]) {
    await page.goto(`/demo/${portal}`);
    const region = page.getByRole("region", {
      name: "demos cinematic demonstration",
    });
    await region.getByRole("button", { name: "Explore demonstration" }).click();
    await expect(
      region.getByText(`STATIC ARCHITECTURE / ${portal.toUpperCase()}`, {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      region.getByRole("link", { name: "Open Demo Portal" }),
    ).toHaveAttribute("href", `/demo/${portal}`);
    for (const ext of ["csv", "xlsx"])
      expect((await page.request.get(`/samples/${portal}.${ext}`)).ok()).toBe(
        true,
      );
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await screenshot(page, `omega3-${portal}-fallback.png`);
  }
});
