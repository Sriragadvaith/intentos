import assert from "node:assert/strict";
import { test } from "node:test";
import type { Locator } from "playwright";
import { heal, HumanIntervention, MIN_CONFIDENCE } from "../../src/lib/healing";
import type { Recovery } from "../../src/lib/run-model";
import type { Target } from "../../src/lib/workflow";

const submitTarget: Target = {
  id: "inventory-submit",
  name: "Add inventory",
  tag: "button",
  type: "submit",
  field: "submit",
};

function fakeForm(options: {
  candidates: Array<{ id: string; name: string; tag: string; type: string; field: string }>;
  validId?: string;
}): Locator {
  return {
    locator(selector: string) {
      if (selector === "input, select, textarea, button" || selector === "input[id], select[id], button[id]") {
        return {
          evaluateAll: async () =>
            options.candidates.map((c, index) => ({
              id: c.id,
              tag: c.tag,
              type: c.type,
              role: c.type === "submit" ? "button" : "textbox",
              accessibleName: c.name,
              visibleLabel: c.name,
              placeholder: "",
              nameAttr: c.field,
              formId: "",
              parentStructure: "form",
              nearbyText: c.name,
              stableAttributes: {},
              relativeOrder: index,
              visible: true,
              enabled: true,
              descriptor: `${c.id} ${c.name}`,
            })),
        };
      }
      const id = selector.replace(/^#/, "");
      const match = options.candidates.find((c) => c.id === id);
      return {
        count: async () => (match ? 1 : 0),
        isVisible: async () => Boolean(match),
        isEnabled: async () => Boolean(match),
        evaluate: async () => Boolean(match && id === options.validId),
      };
    },
  } as unknown as Locator;
}

async function withSyntheticKey(fn: () => Promise<void>) {
  const before = process.env.NEBIUS_API_KEY;
  process.env.NEBIUS_API_KEY = "synthetic-unit-test-key";
  try {
    await fn();
  } finally {
    if (before === undefined) delete process.env.NEBIUS_API_KEY;
    else process.env.NEBIUS_API_KEY = before;
  }
}

test("heal rejects confidence below 0.75 and pauses for human approval", async () => {
  await withSyntheticKey(async () => {
    assert.equal(MIN_CONFIDENCE, 0.75);
    const events: Recovery[] = [];
    const form = fakeForm({
      candidates: [{ id: "entry-submit-inventory", name: "Save stock entry", tag: "button", type: "submit", field: "submit" }],
      validId: "entry-submit-inventory",
    });

    await assert.rejects(
      () =>
        heal({
          form,
          target: submitTarget,
          row: 1,
          step: 7,
          previous: [],
          onAttempt: (event) => events.push(event),
          propose: async () => ({ candidate: 0, confidence: 0.74 }),
        }),
      (err: unknown) => err instanceof HumanIntervention && err.intervention.canResume === true,
    );
    assert.equal(events.length, 1);
    assert.equal(events[0].result, "rejected");
    assert.equal(events[0].confidence, 0.74);
  });
});

test("heal accepts valid portal-matching replacement at 0.75 confidence", async () => {
  await withSyntheticKey(async () => {
    const events: Recovery[] = [];
    const form = fakeForm({
      candidates: [{ id: "entry-submit-inventory", name: "Save stock entry", tag: "button", type: "submit", field: "submit" }],
      validId: "entry-submit-inventory",
    });

    const result = await heal({
      form,
      target: submitTarget,
      row: 1,
      step: 7,
      previous: [],
      onAttempt: (event) => events.push(event),
      propose: async () => ({ candidate: 0, confidence: 0.75 }),
    });
    assert.equal(result.id, "entry-submit-inventory");
    assert.equal(events.length, 1);
    assert.equal(events[0].result, "repaired");
    assert.equal(events[0].confidence, 0.75);
  });
});

test("heal rejects incorrect element even at high confidence and rejects null ambiguity", async () => {
  await withSyntheticKey(async () => {
    const events: Recovery[] = [];
    const form = fakeForm({
      candidates: [
        { id: "wrong-button", name: "Reset", tag: "button", type: "submit", field: "other" },
        { id: "another-button", name: "Cancel", tag: "button", type: "submit", field: "other" },
      ],
      validId: "entry-submit-inventory",
    });

    let calls = 0;
    await assert.rejects(
      () =>
        heal({
          form,
          target: submitTarget,
          row: 1,
          step: 7,
          previous: [],
          onAttempt: (event) => events.push(event),
          propose: async () => {
            calls++;
            return calls === 1 ? { candidate: 0, confidence: 0.95 } : { candidate: null, confidence: 0.2 };
          },
        }),
      (err: unknown) => err instanceof HumanIntervention && err.intervention.candidates.length === 2,
    );
    assert.equal(events.length, 2);
    assert.equal(events[0].result, "rejected");
    assert.equal(events[1].result, "rejected");
  });
});
