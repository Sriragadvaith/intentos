import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCsv, prepareRows } from "../../src/lib/csv";
import { demoOrigin } from "../../src/lib/origin";
import { portals } from "../../src/lib/portals";
import { demoWorkflow, demonstration, recordingImport, workflowSchema, type Recording } from "../../src/lib/workflow";

test("CSV handles quoted commas, header normalization and canonical portal values", () => {
  assert.deepEqual(parseCsv('\ufeff sku ,product,quantity,category\r\nLAB-401,"USB-C cable, 2 m",036,Electronics').columns, ["sku", "product", "quantity", "category"]);
  assert.deepEqual(prepareRows(demoWorkflow("inventory"), 'sku,product,quantity,category\nlab-401,"USB-C cable, 2 m",036,Electronics'), [{
    sku: "LAB-401", product: "USB-C cable, 2 m", quantity: "36", category: "Electronics", warehouse: "North",
  }]);
});

test("CSV rejects dangerous or ambiguous inputs", () => {
  assert.throws(() => parseCsv("name,name\nA,B"), /unique/);
  assert.throws(() => parseCsv("name,api_token\nA,B"), /non-sensitive/);
  assert.throws(() => parseCsv("name\nBearer FAKE-TOKEN"), /credential/);
  assert.throws(() => parseCsv('name,email\n"Unclosed'), /quoting/);
  assert.throws(() => parseCsv(`name\n${Array.from({ length: 251 }, (_, index) => `name ${index}`).join("\n")}`), /250 data rows/);
  assert.throws(() => prepareRows(demoWorkflow("students"), "name,email\nAlice,alice@example.test"), /program.*missing/);
  assert.throws(() => prepareRows(demoWorkflow("students"), [
    "name,email,program", "Alice,alice@example.test,Design", "Charlie,ALICE@example.test,Design",
  ].join("\n")), /conflicts/);
});

test("workflow validation rejects arbitrary navigation, code, and reordered submissions", () => {
  const workflow = demoWorkflow("students");
  assert.equal(workflowSchema.safeParse(workflow).success, true);
  assert.equal(workflowSchema.safeParse({ ...workflow, javascript: "alert(1)" }).success, false);
  assert.equal(workflowSchema.safeParse({ ...workflow, steps: [{ action: "navigate", path: "https://example.test" }, ...workflow.steps.slice(1)] }).success, false);
  assert.equal(workflowSchema.safeParse({ ...workflow, steps: [{ action: "navigate", path: "/demo/inventory" }, ...workflow.steps.slice(1)] }).success, false);
  assert.equal(workflowSchema.safeParse({ ...workflow, steps: [workflow.steps[0], ...workflow.steps.slice(1, -2).reverse(), ...workflow.steps.slice(-2).reverse()] }).success, false);
});

test("a recording yields the actual form action order and rejects authentication-like input", () => {
  const workflow = demoWorkflow("students");
  const actions = workflow.steps.flatMap((step): Recording["actions"] => {
    if (step.action === "verify") return [];
    if (step.action === "type" || step.action === "select") {
      return [{ action: step.action, target: step.target, value: portals.students.example[step.target.field] }];
    }
    if (step.action === "navigate" || step.action === "click") return [step];
    return [];
  });
  const validated = recordingImport.parse({ version: 1, actions });
  const demo = demonstration({ ...validated, id: "capture", createdAt: "" });
  assert.equal(demo.portal, "students");
  assert.deepEqual(demo.fields.map((step) => step.target.field), ["name", "email", "program", "term"]);
  const input = actions[1];
  assert.equal(recordingImport.safeParse({ version: 1, actions: [{ ...input, value: "Bearer PRIVATE-TEST-STRING" }] }).success, false);
});

test("automation origins are explicit HTTP loopback only", () => {
  const before = process.env.DEMO_ORIGIN;
  try {
    for (const value of ["http://127.0.0.2:3000", "https://localhost:3000", "http://127.0.0.1/other", "http://example.test"]) {
      process.env.DEMO_ORIGIN = value;
      assert.throws(demoOrigin, /loopback origin/);
    }
    process.env.DEMO_ORIGIN = "http://127.0.0.1:3185";
    assert.equal(demoOrigin(), "http://127.0.0.1:3185");
  } finally {
    if (before === undefined) delete process.env.DEMO_ORIGIN;
    else process.env.DEMO_ORIGIN = before;
  }
});
