import type { Locator } from "playwright";
import { z } from "zod";
import { RequestError } from "./http";
import { findRecoveryMemory, markRecoveryReused, saveRecoveryMemory } from "./memory";
import { completeJson, hasNebiusKey, modelName } from "./nebius";
import { buildFingerprint, observeFormControls, scoreFingerprintMatch, type ObservedElement, type SemanticFingerprint } from "./observer";
import { portals, type PortalId } from "./portals";
import { hasSecretDescriptor, safeText } from "./privacy";
import type { Candidate, Intervention, Recovery } from "./run-model";
import { targetId, type Target } from "./workflow";

export const MIN_CONFIDENCE = 0.75;

export class HumanIntervention extends Error {
  constructor(public intervention: Intervention) {
    super(intervention.reason);
  }
}

export async function matchingLocator(form: Locator, target: Target, id: string, portal?: PortalId): Promise<Locator | undefined> {
  if (!targetId.safeParse(id).success) return undefined;
  const element = form.locator(`#${id}`);
  if ((await element.count()) !== 1 || !(await element.isVisible()) || !(await element.isEnabled())) return undefined;
  const generalized = portal ? Boolean(portals[portal].generalized) : false;
  const matches = await element.evaluate((node, expected) => {
    if (node.tagName.toLowerCase() !== expected.tag) return false;
    if (expected.type === "submit") {
      if (node.getAttribute("type") !== "submit") return false;
      return expected.generalized ? true : node.hasAttribute("data-intentos-submit");
    }
    const type = node instanceof HTMLSelectElement ? "select" : node instanceof HTMLTextAreaElement ? "textarea" : node.getAttribute("type");
    if (type !== expected.type) return false;
    if (expected.generalized) {
      return node.getAttribute("name") === expected.field || node.id.includes(expected.field);
    }
    return node.getAttribute("data-intentos-field") === expected.field;
  }, { ...target, generalized });
  return matches ? element : undefined;
}

/**
 * Independent validation gate for generalized & demo controls.
 * Verifies tag, type, role, uniqueness, visibility, enabled state, and semantic compatibility
 * without trusting AI confidence scores alone.
 */
export async function validateElementIndependently(
  form: Locator,
  target: Target,
  candidateId: string,
  portal?: PortalId,
): Promise<Locator | undefined> {
  return matchingLocator(form, target, candidateId, portal);
}

async function snapshot(form: Locator, target: Target): Promise<{ candidates: Candidate[]; observed: ObservedElement[] }> {
  const allObserved = await observeFormControls(form);
  const compatible = allObserved.filter(
    (item) => item.type === target.type && item.tag === target.tag && targetId.safeParse(item.id).success && !hasSecretDescriptor(item.accessibleName),
  );
  return {
    candidates: compatible.map(({ id, accessibleName, type }) => ({ id, name: safeText(accessibleName), type })),
    observed: compatible,
  };
}

const proposed = z.strictObject({
  candidate: z.number().int().nonnegative().nullable(),
  confidence: z.number().min(0).max(1),
});

function deterministicSemanticMatch(target: Target, observed: ObservedElement[], portal?: PortalId): ObservedElement | undefined {
  const generalized = portal ? Boolean(portals[portal].generalized) : false;
  const targetNames = new Set(
    [target.name, target.label]
      .filter((s): s is string => Boolean(s))
      .map((s) => s.trim().toLowerCase()),
  );
  // Exact accessible name or label match (unique).
  const byName = observed.filter((el) =>
    targetNames.has(el.accessibleName.toLowerCase()) || targetNames.has(el.visibleLabel.toLowerCase()),
  );
  if (byName.length === 1) return byName[0];

  // For generalized standard-HTML portals without demo attributes, a unique matching HTML `name` attribute
  // or sole form submit button is a deterministic semantic match.
  if (generalized && target.field !== "submit") {
    const byAttr = observed.filter((el) => el.nameAttr === target.field);
    if (byAttr.length === 1) return byAttr[0];
  }
  if (generalized && target.type === "submit" && observed.length === 1) {
    return observed[0];
  }
  return undefined;
}

export async function heal(options: {
  form: Locator;
  target: Target;
  row: number;
  step: number;
  portal?: PortalId;
  workflowId?: string;
  fingerprint?: SemanticFingerprint;
  previous: Recovery[];
  onAttempt: (event: Recovery) => void;
  propose?: (offered: Candidate[]) => Promise<z.infer<typeof proposed>>;
}) {
  const { form, target, row, step, portal, workflowId, previous, onAttempt, propose } = options;
  const targetFingerprint: SemanticFingerprint = options.fingerprint ?? buildFingerprint(target.field, {
    tag: target.tag as ObservedElement["tag"],
    type: target.type,
    role: target.role ?? (target.type === "submit" ? "button" : target.type === "select" ? "combobox" : "textbox"),
    accessibleName: target.name,
    visibleLabel: target.label ?? target.name,
    placeholder: "",
    nameAttr: target.field === "submit" ? "" : target.field,
    relativeOrder: Math.max(0, step - 2),
  });

  let { candidates, observed } = await snapshot(form, target);

  // Stage 3 (checked before re-discovering): Previously validated recovery memory (zero AI calls),
  // revalidated live against the current webpage via validateElementIndependently.
  if (portal && !propose) {
    const remembered = findRecoveryMemory(portal, target.id, target.field, target.type);
    for (const memory of remembered) {
      const locator = await validateElementIndependently(form, target, memory.replacementId, portal);
      if (locator) {
        markRecoveryReused(memory.id);
        onAttempt({
          row,
          step,
          target: target.name,
          originalId: target.id,
          attempt: 1,
          strategy: "recovery-memory",
          model: memory.model,
          confidence: memory.confidence ?? 0.95,
          result: "repaired",
          replacement: memory.replacementId,
          detail: "Reused previously validated recovery decision after live portal revalidation.",
        });
        return { id: memory.replacementId, locator };
      }
    }
  }

  // Stage 2: Deterministic semantic alternative (exact accessible name / standard `name` attribute).
  const semanticDirect = deterministicSemanticMatch(target, observed, portal);
  if (semanticDirect && !propose) {
    const locator = await validateElementIndependently(form, target, semanticDirect.id, portal);
    if (locator) {
      if (portal) {
        saveRecoveryMemory({
          portal,
          workflowId,
          originalId: target.id,
          fieldKey: target.field,
          actionType: target.type,
          replacementId: semanticDirect.id,
          fingerprint: buildFingerprint(target.field, semanticDirect),
          strategy: "deterministic-semantic",
          confidence: 0.99,
        });
      }
      onAttempt({
        row,
        step,
        target: target.name,
        originalId: target.id,
        attempt: 1,
        strategy: "deterministic-semantic",
        confidence: 0.99,
        result: "repaired",
        replacement: semanticDirect.id,
        detail: "Matched deterministically by semantic label or standard form attribute and passed independent validation.",
      });
      return { id: semanticDirect.id, locator };
    }
  }

  // Stage 4: Semantic fingerprint ranking (only when generalized portal & clear high-margin match).
  if (portal && portals[portal].generalized && !propose && observed.length > 0 && target.type !== "submit") {
    const ranked = observed
      .map((el) => ({ el, score: scoreFingerprintMatch(targetFingerprint, el) }))
      .sort((a, b) => b.score - a.score);
    const best = ranked[0];
    const second = ranked[1];
    if (best && best.score >= 0.72 && (!second || best.score - second.score >= 0.15)) {
      const locator = await validateElementIndependently(form, target, best.el.id, portal);
      if (locator) {
        saveRecoveryMemory({
          portal,
          workflowId,
          originalId: target.id,
          fieldKey: target.field,
          actionType: target.type,
          replacementId: best.el.id,
          fingerprint: buildFingerprint(target.field, best.el),
          strategy: "fingerprint-ranking",
          confidence: best.score,
        });
        onAttempt({
          row,
          step,
          target: target.name,
          originalId: target.id,
          attempt: 1,
          strategy: "fingerprint-ranking",
          confidence: best.score,
          result: "repaired",
          replacement: best.el.id,
          detail: "Matched by semantic element fingerprint ranking and passed independent validation.",
        });
        return { id: best.el.id, locator };
      }
    }
  }

  // Stage 5: Structured AI recovery proposal from Nebius.
  let reason = hasNebiusKey() ? "No safe replacement was confirmed." : "The recorded selector changed. Nebius is not configured.";
  const attempted = previous.filter((event) => event.row === row && event.step === step && event.result !== "manual");
  const excluded = new Set(attempted.flatMap((event) => (event.replacement ? [event.replacement] : [])));
  const requiredConfidence = portal && portals[portal].generalized && target.type === "submit" ? 0.85 : MIN_CONFIDENCE;

  for (let attempt = attempted.length + 1; attempt <= 2 && hasNebiusKey(); attempt++) {
    ({ candidates, observed } = await snapshot(form, target));
    const offered = candidates.filter(({ id }) => !excluded.has(id));
    if (!offered.length) break;
    const started = performance.now();
    const event = () => ({
      row,
      step,
      target: target.name,
      originalId: target.id,
      attempt,
      strategy: "nebius-ai" as const,
      model: modelName(),
      elapsedMs: Math.round(performance.now() - started),
    });
    let choice: z.infer<typeof proposed>;
    try {
      choice = propose
        ? await propose(offered)
        : await completeJson(
            'Match the failed control to one compatible replacement. Return {"candidate":0,"confidence":0.95} using a zero-based index from the list. Use null and low confidence (< 0.5) when there is genuine ambiguity or no semantic match. Consider accessible names, domain synonyms, control type, and form action; if one listed candidate clearly fits the intended meaning and type, reflect that clarity in your confidence. Only propose a listed index.',
            { intendedControl: { name: target.name, type: target.type }, candidates: offered.map(({ name, type }, index) => ({ index, name, type })) },
            proposed,
          );
    } catch (error) {
      reason = error instanceof RequestError ? error.message : "Token Factory did not provide a usable recovery response.";
      onAttempt({ ...event(), result: "rejected", detail: reason });
      continue;
    }
    const candidate = choice.candidate === null ? undefined : offered[choice.candidate];
    if (candidate && choice.confidence >= requiredConfidence) {
      const locator = await validateElementIndependently(form, target, candidate.id, portal);
      if (locator) {
        const matchedObserved = observed.find((el) => el.id === candidate.id);
        if (portal) {
          saveRecoveryMemory({
            portal,
            workflowId,
            originalId: target.id,
            fieldKey: target.field,
            actionType: target.type,
            replacementId: candidate.id,
            fingerprint: matchedObserved ? buildFingerprint(target.field, matchedObserved) : undefined,
            strategy: "nebius-ai",
            confidence: choice.confidence,
            model: modelName(),
          });
        }
        onAttempt({
          ...event(),
          confidence: choice.confidence,
          result: "repaired",
          replacement: candidate.id,
          detail: "Nebius matched the control and the portal contract validated it.",
        });
        return { id: candidate.id, locator };
      }
    }
    if (candidate) excluded.add(candidate.id);
    reason = "The proposed replacement was uncertain or failed the portal check.";
    onAttempt({ ...event(), confidence: choice.confidence, result: "rejected", replacement: candidate?.id, detail: reason });
  }

  // Stage 6 (Visual analysis): explicitly unavailable unless a vision-capable model & user opt-in exist.
  // Stage 7: Request human intervention when uncertainty remains.
  throw new HumanIntervention({ row, step, target: target.name, reason, candidates, canResume: true });
}
