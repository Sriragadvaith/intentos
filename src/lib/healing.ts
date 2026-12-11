import type { Locator } from "playwright";
import { z } from "zod";
import { RequestError } from "./http";
import { completeJson, hasNebiusKey, modelName } from "./nebius";
import { hasSecretDescriptor, safeText } from "./privacy";
import type { Candidate, Intervention, Recovery } from "./run-model";
import { targetId, type Target } from "./workflow";

export class HumanIntervention extends Error {
  constructor(public intervention: Intervention) { super(intervention.reason); }
}

export async function matchingLocator(form: Locator, target: Target, id: string) {
  if (!targetId.safeParse(id).success) return undefined;
  const element = form.locator(`#${id}`);
  if (await element.count() !== 1 || !await element.isVisible() || !await element.isEnabled()) return undefined;
  const matches = await element.evaluate((node, expected) => {
    if (node.tagName.toLowerCase() !== expected.tag) return false;
    if (expected.type === "submit") return node.getAttribute("type") === "submit" && node.hasAttribute("data-intentos-submit");
    const type = node instanceof HTMLSelectElement ? "select" : node.getAttribute("type");
    return type === expected.type && node.getAttribute("data-intentos-field") === expected.field;
  }, target);
  return matches ? element : undefined;
}

async function snapshot(form: Locator, target: Target): Promise<Candidate[]> {
  const controls = await form.locator("input[id], select[id], button[id]").evaluateAll((nodes) => nodes.slice(0, 30).map((node) => {
    const control = node as HTMLInputElement | HTMLButtonElement | HTMLSelectElement;
    const names = control.getAttribute("aria-labelledby")?.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
    const name = names || control.getAttribute("aria-label") || [...(control.labels ?? [])].map((label) => label.textContent).join(" ")
      || (control instanceof HTMLButtonElement ? control.textContent : "") || "";
    return {
      id: control.id,
      name: name.length <= 120 ? name : "",
      tag: control.tagName.toLowerCase(),
      type: control instanceof HTMLSelectElement ? "select" : control.type,
      available: control.getClientRects().length > 0 && !control.matches(":disabled"),
      descriptor: [control.name, control.getAttribute("autocomplete"), control.id, name].join(" "),
    };
  }));
  return controls.filter((item) => item.available && item.type === target.type && item.tag === target.tag
    && targetId.safeParse(item.id).success && !hasSecretDescriptor(item.descriptor))
    .map(({ id, name, type }) => ({ id, name: safeText(name), type }))
    .filter(({ name }) => name.length > 0);
}

export const MIN_CONFIDENCE = 0.75;

const proposed = z.strictObject({
  candidate: z.number().int().nonnegative().nullable(),
  confidence: z.number().min(0).max(1),
});

export async function heal(options: {
  form: Locator;
  target: Target;
  row: number;
  step: number;
  previous: Recovery[];
  onAttempt: (event: Recovery) => void;
  propose?: (offered: Candidate[]) => Promise<z.infer<typeof proposed>>;
}) {
  const { form, target, row, step, previous, onAttempt, propose } = options;
  let candidates = await snapshot(form, target);
  let reason = hasNebiusKey() ? "No safe replacement was confirmed." : "The recorded selector changed. Nebius is not configured.";
  const attempted = previous.filter((event) => event.row === row && event.step === step && event.result !== "manual");
  const excluded = new Set(attempted.flatMap((event) => event.replacement ? [event.replacement] : []));

  for (let attempt = attempted.length + 1; attempt <= 2 && hasNebiusKey(); attempt++) {
    candidates = await snapshot(form, target);
    const offered = candidates.filter(({ id }) => !excluded.has(id));
    if (!offered.length) break;
    const started = performance.now();
    const event = () => ({
      row, step, target: target.name, originalId: target.id, attempt, model: modelName(),
      elapsedMs: Math.round(performance.now() - started),
    });
    let choice: z.infer<typeof proposed>;
    try {
      choice = propose ? await propose(offered) : await completeJson(
        'Match the failed control to one compatible replacement. Return {"candidate":0,"confidence":0.95} using a zero-based index from the list. Use null and low confidence (< 0.5) when there is genuine ambiguity or no semantic match. Consider accessible names, synonyms, and the form action. Only propose a listed index.',
        { intendedControl: { name: target.name, type: target.type }, candidates: offered.map(({ name, type }, index) => ({ index, name, type })) },
        proposed,
      );
    } catch (error) {
      reason = error instanceof RequestError ? error.message : "Token Factory did not provide a usable recovery response.";
      onAttempt({ ...event(), result: "rejected", detail: reason });
      continue;
    }
    const candidate = choice.candidate === null ? undefined : offered[choice.candidate];
    if (candidate && choice.confidence >= MIN_CONFIDENCE) {
      const locator = await matchingLocator(form, target, candidate.id);
      if (locator) {
        onAttempt({ ...event(), confidence: choice.confidence, result: "repaired", replacement: candidate.id, detail: "Nebius matched the control and the portal contract validated it." });
        return { id: candidate.id, locator };
      }
    }
    if (candidate) excluded.add(candidate.id);
    reason = "The proposed replacement was uncertain or failed the portal check.";
    onAttempt({ ...event(), confidence: choice.confidence, result: "rejected", replacement: candidate?.id, detail: reason });
  }
  throw new HumanIntervention({ row, step, target: target.name, reason, candidates, canResume: true });
}
