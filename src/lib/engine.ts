import { performance } from "node:perf_hooks";
import { resolve } from "node:path";
import { chromium, type Page } from "playwright";
import { z } from "zod";
import { approvalHeader, authorizeSubmission } from "./approval";
import { sameValues } from "./csv";
import { emitEvent } from "./events";
import { heal, HumanIntervention, matchingLocator } from "./healing";
import { demoOrigin } from "./origin";
import { portalPath, portals } from "./portals";
import { getExisting } from "./receipts";
import type { Intervention, Recovery, RunView } from "./run-model";
import { workflowSchema, type Workflow } from "./workflow";

const receiptResponse = z.strictObject({ id: z.uuid(), duplicate: z.boolean(), updated: z.boolean().optional() });

export interface BrowserRun {
  view: RunView;
  workflow: Workflow;
  rows: Record<string, string>[];
  next: number;
  repaired: Map<string, string>;
  operationPolicy?: "create_only" | "create_and_update";
  override?: { step: number; id: string };
  log: (level: "info" | "warn" | "error", message: string) => void;
  recordRecovery: (event: Recovery) => void;
  checkpoint: () => Promise<void>;
}

export async function executeWorkflow(run: BrowserRun) {
  const workflow = workflowSchema.parse(run.workflow);
  const origin = demoOrigin();
  const portal = workflow.portal;
  const startUrl = origin + portalPath(portal);
  const submitUrl = `${origin}/api/demo/${portal}/submit`;
  const started = performance.now();
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ serviceWorkers: "block", acceptDownloads: false });
    let permit: string | undefined;
    const wsOrigin = origin.replace(/^http/, "ws");
    await context.routeWebSocket("**/*", (socket) => {
      // Allow Next.js dev HMR on the authorized loopback origin; block all other WebSockets.
      if (process.env.NODE_ENV !== "production" && socket.url().startsWith(`${wsOrigin}/_next/hmr`)) {
        socket.connectToServer();
      } else {
        socket.close();
      }
    });
    await context.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const isAsset = url.origin === origin && url.pathname.startsWith("/_next/static/")
        && ["script", "stylesheet", "font"].includes(request.resourceType());
      const read = request.method() === "GET" && (isAsset || (url.href === startUrl && request.isNavigationRequest()));
      const token = permit;
      const write = token !== undefined && url.href === submitUrl && request.method() === "POST";
      if (!read && !write) return route.abort("blockedbyclient");
      if (read) return route.continue();
      permit = undefined;
      try {
        const response = await route.fetch({
          headers: { ...request.headers(), [approvalHeader]: token! },
          maxRedirects: 0,
          timeout: 10_000,
        });
        // Reject redirects before Chromium can follow them or forward an approval.
        try {
          if (response.status() >= 300 && response.status() < 400) return await route.abort("blockedbyclient");
          await route.fulfill({ response });
        } finally {
          await response.dispose();
        }
      } catch {
        await route.abort("failed").catch(() => {});
      }
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5_000);
    emitEvent("execution.started", `Started isolated Playwright worker for ${workflow.title}.`, { jobId: run.view.id });
    for (; run.next < run.rows.length; run.next++) {
      const number = run.next + 1;
      const values = run.rows[run.next];
      const rowStarted = performance.now();
      emitEvent("record.started", `Processing row ${number} of ${run.rows.length}.`, { jobId: run.view.id });
      const existing = await getExisting(portal, values);
      const isUpdate = Boolean(existing && !sameValues(existing.values, values) && run.operationPolicy === "create_and_update");
      if (existing && !sameValues(existing.values, values) && !isUpdate) {
        run.view.failed++;
        run.log("error", `Row ${number} conflicts with an existing record. No submission made.`);
      } else if (existing && sameValues(existing.values, values)) {
        run.view.skipped++;
        run.log("info", `Row ${number} skipped. Verified existing receipt ${existing.id}.`);
        emitEvent("duplicate.skipped", `Row ${number} skipped duplicate (${existing.id}).`, { jobId: run.view.id });
      } else {
        const receipt = await executeRow(page, run, workflow, number, values, origin, submitUrl, (value) => { permit = value; }, isUpdate);
        if (receipt.duplicate) {
          run.view.skipped++;
          emitEvent("duplicate.skipped", `Row ${number} verified existing receipt ${receipt.id}.`, { jobId: run.view.id });
        } else {
          run.view.verified++;
          if (receipt.updated || isUpdate) run.view.updated = (run.view.updated ?? 0) + 1;
          emitEvent("receipt.verified", `Row ${number} verified receipt ${receipt.id}.`, { jobId: run.view.id });
        }
        const outcome = receipt.duplicate ? "verified duplicate" : (receipt.updated || isUpdate) ? "updated existing record" : "verified submission";
        run.log("info", `Row ${number} ${outcome}. Receipt ${receipt.id} · ${Math.round(performance.now() - rowStarted)} ms.`);
      }
      run.override = undefined;
      await run.checkpoint();
    }
  } finally {
    await browser.close();
    run.log("info", `Browser session elapsed ${Math.round(performance.now() - started)} ms.`);
  }
}

async function executeRow(
  page: Page,
  run: BrowserRun,
  workflow: Workflow,
  row: number,
  values: Record<string, string>,
  origin: string,
  submitUrl: string,
  arm: (value?: string) => void,
  allowUpdate = false,
) {
  const form = portals[workflow.portal].generalized
    ? page.locator(`form[aria-label="${portals[workflow.portal].title}"][data-ready=true]`)
    : page.locator(`form[data-intentos-form="${workflow.portal}"][data-ready=true]`);
  let receipt: z.infer<typeof receiptResponse> | undefined;
  for (const [index, step] of workflow.steps.entries()) {
    const stepNumber = index + 1;
    try {
      switch (step.action) {
        case "navigate": {
          const destination = origin + step.path;
          const response = await page.goto(destination, { waitUntil: "domcontentloaded", timeout: 12_000 });
          if (!response?.ok() || page.url() !== destination) throw new Error("Unapproved navigation");
          await form.waitFor({ state: "visible" });
          emitEvent("operation.completed", `Row ${row}, step ${stepNumber}: navigated to ${step.path}.`, { jobId: run.view.id });
          break;
        }
        case "verify": {
          if (!receipt) throw new Error("Missing receipt");
          await page.locator(`[role="status"][data-receipt="${receipt.id}"]`).waitFor({ state: "visible" });
          const persisted = await getExisting(workflow.portal, values);
          if (persisted?.id !== receipt.id || !sameValues(persisted.values, values)) throw new Error("Receipt mismatch");
          const evidenceDir = process.env.INTENTOS_EVIDENCE_DIR;
          if (evidenceDir && row === run.rows.length) {
            const filename = `${workflow.portal}-receipt-${receipt.id}.png`;
            await page.screenshot({ path: resolve(/* turbopackIgnore: true */ evidenceDir, filename), fullPage: true })
              .catch(() => run.log("warn", "Could not save the final receipt screenshot."));
          }
          emitEvent("operation.completed", `Row ${row}, step ${stepNumber}: verified receipt ${receipt.id}.`, { jobId: run.view.id });
          break;
        }
        case "type":
        case "select":
        case "check":
        case "click": {
          const target = step.target;
          const manual = run.override?.step === stepNumber ? run.override.id : undefined;
          const known = manual ?? run.repaired.get(target.field) ?? target.id;
          let locator = await matchingLocator(form, target, known, workflow.portal);
          if (manual) {
            run.override = undefined;
            if (locator) {
              run.repaired.set(target.field, manual);
              run.recordRecovery({ row, step: stepNumber, target: target.name, replacement: manual, attempt: 0, result: "manual", detail: "Operator supplied a replacement validated against the portal." });
            }
          }
          if (!locator) {
            run.repaired.delete(target.field);
            locator = known === target.id ? undefined : await matchingLocator(form, target, target.id, workflow.portal);
          }
          if (!locator) {
            run.log("warn", `Row ${row}, step ${stepNumber}. Selector #${known} did not match the expected control.`);
            emitEvent("selector.failed", `Row ${row}, step ${stepNumber}: #${known} did not match ${target.name}.`, { jobId: run.view.id, severity: "warn" });
            const replacement = await heal({
              form,
              target,
              row,
              step: stepNumber,
              portal: workflow.portal,
              workflowId: workflow.id,
              previous: run.view.recoveries,
              onAttempt: (event) => {
                run.recordRecovery(event);
                emitEvent(
                  event.result === "repaired" ? "recovery.validated" : "recovery.failed",
                  `Row ${row}, step ${stepNumber}: ${event.detail}`,
                  { jobId: run.view.id, severity: event.result === "repaired" ? "info" : "warn" },
                );
              },
            });
            run.repaired.set(target.field, replacement.id);
            locator = replacement.locator;
          }
          if (step.action === "type") await locator.fill(values[target.field]);
          if (step.action === "select") await locator.selectOption({ value: values[target.field] });
          if (step.action === "check") {
            if (values[target.field] === "true") await locator.check();
            else await locator.uncheck();
          }
          if (step.action === "click") {
            // Verify whether submission already persisted before authorizing a retry.
            const alreadySaved = await getExisting(workflow.portal, values);
            if (alreadySaved && sameValues(alreadySaved.values, values)) {
              receipt = { id: alreadySaved.id, duplicate: true };
              break;
            }
            const approval = authorizeSubmission(workflow.portal, values, allowUpdate);
            arm(approval.token);
            try {
              const [response] = await Promise.all([
                page.waitForResponse((answer) => answer.url() === submitUrl && answer.request().method() === "POST", { timeout: 12_000 }),
                locator.click(),
              ]);
              if (!response.ok()) throw new Error("Submission rejected");
              receipt = receiptResponse.parse(await response.json());
            } finally {
              arm();
              approval.close();
            }
          }
          emitEvent("operation.completed", `Row ${row}, step ${stepNumber}: ${step.action} ${target.name}.`, { jobId: run.view.id });
          break;
        }
      }
    } catch (error) {
      if (error instanceof HumanIntervention) throw error;
      const target = "target" in step ? step.target.name : step.action;
      const reason = step.action === "click" || step.action === "verify"
        ? "A browser receipt could not be confirmed. Inspect the portal before retrying; persisted records are checked before another submission."
        : "The browser could not complete this step. Check that the portal and form are available.";
      const details: Intervention = { row, step: stepNumber, target, reason, candidates: [], canResume: true };
      throw new HumanIntervention(details);
    }
  }
  if (!receipt) throw new Error("Verified workflow returned no receipt");
  return receipt;
}
