import type { Locator } from "playwright";
import { hasSecretDescriptor, safeId, safeText } from "./privacy";

export interface ObservedElement {
  id: string;
  tag: "input" | "select" | "button" | "textarea";
  type: string;
  role: string;
  accessibleName: string;
  visibleLabel: string;
  placeholder: string;
  nameAttr: string;
  formId: string;
  parentStructure: string;
  nearbyText: string;
  stableAttributes: Record<string, string>;
  relativeOrder: number;
  visible: boolean;
  enabled: boolean;
}

export interface SemanticFingerprint {
  field: string;
  tag: string;
  type: string;
  role: string;
  accessibleName: string;
  placeholder: string;
  nameAttr: string;
  relativeOrder: number;
  tokens: string[];
}

export function tokenizeLabel(value: string): string[] {
  return [...new Set(
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .split(/\s+/)
      .filter((token) => token.length >= 2),
  )];
}

export function buildFingerprint(field: string, observed: Pick<ObservedElement, "tag" | "type" | "role" | "accessibleName" | "visibleLabel" | "placeholder" | "nameAttr" | "relativeOrder">): SemanticFingerprint {
  const combined = [observed.accessibleName, observed.visibleLabel, observed.placeholder, observed.nameAttr, field].join(" ");
  return {
    field,
    tag: observed.tag,
    type: observed.type,
    role: observed.role,
    accessibleName: safeText(observed.accessibleName || observed.visibleLabel || field, 120),
    placeholder: safeText(observed.placeholder, 80),
    nameAttr: safeText(observed.nameAttr, 60),
    relativeOrder: observed.relativeOrder,
    tokens: tokenizeLabel(combined),
  };
}

export function scoreFingerprintMatch(target: SemanticFingerprint, candidate: ObservedElement): number {
  if (candidate.tag !== target.tag || candidate.type !== target.type) return 0;
  let score = 0;
  if (target.role && candidate.role === target.role) score += 0.15;
  if (target.nameAttr && candidate.nameAttr === target.nameAttr) score += 0.35;
  if (target.placeholder && candidate.placeholder && candidate.placeholder.toLowerCase() === target.placeholder.toLowerCase()) {
    score += 0.15;
  }
  const candidateTokens = new Set(
    tokenizeLabel([candidate.accessibleName, candidate.visibleLabel, candidate.placeholder, candidate.nameAttr].join(" ")),
  );
  if (target.tokens.length > 0) {
    const overlap = target.tokens.filter((token) => candidateTokens.has(token)).length;
    score += 0.3 * (overlap / target.tokens.length);
  }
  const orderDistance = Math.abs(candidate.relativeOrder - target.relativeOrder);
  if (orderDistance === 0) score += 0.05;
  else if (orderDistance <= 2) score += 0.02;
  return Math.min(1, Number(score.toFixed(3)));
}

export async function observeFormControls(form: Locator): Promise<ObservedElement[]> {
  const raw = await form.locator("input, select, textarea, button").evaluateAll((nodes) =>
    nodes.slice(0, 40).map((node, index) => {
      const el = node as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement;
      const tag = el.tagName.toLowerCase();
      const type = tag === "select" ? "select" : tag === "textarea" ? "textarea" : (el.getAttribute("type") || (tag === "button" ? "submit" : "text"));
      const labelNodes = "labels" in el && el.labels ? [...el.labels] : [];
      const visibleLabel = labelNodes.map((label) => label.textContent ?? "").join(" ").trim();
      const labelledBy = el.getAttribute("aria-labelledby")?.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ").trim() ?? "";
      const ariaLabel = el.getAttribute("aria-label") ?? "";
      const buttonText = tag === "button" ? (el.textContent ?? "").trim() : "";
      const accessibleName = labelledBy || ariaLabel || visibleLabel || buttonText || el.getAttribute("placeholder") || el.getAttribute("name") || "";
      const role = el.getAttribute("role") || (
        tag === "select" ? "combobox"
          : tag === "button" ? "button"
            : type === "checkbox" ? "checkbox"
              : type === "number" ? "spinbutton"
                : "textbox"
      );
      const nearby = el.closest("div, section, fieldset")?.textContent ?? "";
      const parent = el.parentElement?.tagName.toLowerCase() ?? "form";
      const stableAttributes: Record<string, string> = {};
      for (const attr of ["name", "autocomplete", "aria-label", "data-testid"]) {
        const val = el.getAttribute(attr);
        if (val) stableAttributes[attr] = val.slice(0, 80);
      }
      return {
        id: el.id || "",
        tag,
        type,
        role,
        accessibleName: accessibleName.slice(0, 160),
        visibleLabel: visibleLabel.slice(0, 160),
        placeholder: (el.getAttribute("placeholder") ?? "").slice(0, 100),
        nameAttr: (el.getAttribute("name") ?? "").slice(0, 80),
        formId: el.form?.id || el.form?.getAttribute("aria-label") || "",
        parentStructure: parent,
        nearbyText: nearby.slice(0, 160),
        stableAttributes,
        relativeOrder: index,
        visible: el.getClientRects().length > 0,
        enabled: !el.matches(":disabled"),
        descriptor: [el.id, el.getAttribute("name"), el.getAttribute("autocomplete"), accessibleName, visibleLabel].join(" "),
      };
    }),
  );

  return raw
    .filter((item) => item.visible && item.enabled && !hasSecretDescriptor(item.descriptor))
    .filter((item) => !item.id || safeId.test(item.id))
    .map((item) => ({
      id: item.id,
      tag: item.tag as ObservedElement["tag"],
      type: item.type,
      role: item.role,
      accessibleName: safeText(item.accessibleName, 120),
      visibleLabel: safeText(item.visibleLabel, 120),
      placeholder: safeText(item.placeholder, 80),
      nameAttr: safeText(item.nameAttr, 60),
      formId: safeText(item.formId, 60),
      parentStructure: safeText(item.parentStructure, 40),
      nearbyText: safeText(item.nearbyText, 120),
      stableAttributes: item.stableAttributes,
      relativeOrder: item.relativeOrder,
      visible: item.visible,
      enabled: item.enabled,
    }))
    .filter((item) => item.accessibleName.length > 0);
}
