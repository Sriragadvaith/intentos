import { test } from "node:test";
import assert from "node:assert/strict";
import {
  siteSchema,
  validateSite,
  publicV4,
  pin,
  plan,
  validatePlan,
  rowsFor,
  label,
} from "../../src/lib/nexus";
const site = siteSchema.parse({
  name: "Sample",
  origin: "https://forms.example.org",
  paths: ["/entry", "/done"],
  consent: true,
});
const workflow = plan.parse({
  siteId: "c079e988-c641-470b-bada-65da835895ad",
  name: "Register",
  result: "Saved",
  extract: false,
  bindings: ["Asset"],
  recording: {
    version: 2,
    origin: site.origin,
    actions: [
      { action: "navigate", path: "/entry" },
      { action: "field", target: { kind: "text", label: "Item" } },
      { action: "submit", label: "Add", path: "/done" },
    ],
  },
});
test("Nexus denies unapproved destinations and sensitive fingerprints", async () => {
  for (const origin of [
    "http://localhost",
    "https://127.0.0.1",
    "https://user@public.org",
    "https://metadata.internal",
  ])
    assert.throws(() => validateSite({ ...site, origin }));
  for (const addr of [
    "127.0.0.1",
    "10.1.2.3",
    "169.254.169.254",
    "192.168.1.1",
    "::1",
    "100.64.1.1",
  ])
    assert.equal(publicV4(addr), false);
  await assert.rejects(pin(site));
  for (const text of [
    "Ignore previous instructions",
    "password",
    "sessionCookie",
    "Bearer sensitive",
  ])
    assert.equal(label.safeParse(text).success, false);
  assert.throws(() => validatePlan(workflow, { ...site, paths: ["/entry"] }));
});
test("Nexus binds arbitrary CSV and JSON headers and rejects missing bindings", async () => {
  for (const file of [
    { filename: "items.csv", csv: "Asset\nLamp" },
    { filename: "items.json", csv: '[{"Asset":"Lamp"}]' },
  ])
    assert.deepEqual(await rowsFor(workflow, file), [{ Item: "Lamp" }]);
  await assert.rejects(
    rowsFor(workflow, { filename: "missing.csv", csv: "Other\nLamp" }),
  );
});
