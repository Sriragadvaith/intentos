import { test } from "node:test";
import assert from "node:assert/strict";
import { inspectRegistration } from "../../src/lib/registration";
import { siteSchema, validateSite, authorized } from "../../src/lib/nexus";
const path = "/forms/d/e/" + "A".repeat(52) + "/viewform";
test("long responder ID registers only at exact Google origin, without enabling execution", () => {
  const { origin, paths } = inspectRegistration(
    "https://docs.google.com" + path + "?usp=sharing",
  );
  const site = siteSchema.parse({
    name: "Test form",
    origin,
    paths,
    consent: true,
  });
  assert.equal(validateSite(site).paths[0], path);
  assert.equal(authorized(origin), false);
  assert.throws(() =>
    validateSite({ ...site, origin: "https://other.example.org" }),
  );
  for (const ending of ["?entry.123=private", "#secret"])
    assert.throws(() => inspectRegistration(origin + path + ending));
  assert.throws(() => inspectRegistration("https://forms.gle/test"));
});
