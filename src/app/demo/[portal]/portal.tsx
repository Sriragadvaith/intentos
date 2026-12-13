"use client";

import { useEffect, useState, type FormEvent } from "react";
import { elementId, portals, type Field, type PortalId, type Variant } from "@/lib/portals";

import { ImmersiveExplanation } from "@/components/omega/immersive-explanation";

export function DemoPortal({ portal, initialVariant, showcase = false }: { portal: PortalId; initialVariant: Variant; showcase?: boolean }) {
  const [variant, setVariant] = useState(initialVariant);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<{ id: string; duplicate: boolean }>();
  const definition = portals[portal];
  const changed = variant === "changed";
  const fields = changed ? [...definition.fields].reverse() : definition.fields;
  useEffect(() => setReady(true), []);

  async function changeLayout() {
    if (showcase) {
      setVariant(changed ? "original" : "changed");
      setReceipt(undefined);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const next = changed ? "original" : "changed";
      const response = await fetch(`/api/demo/${portal}/variant`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ variant: next }),
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || "Could not change the portal layout.");
      }
      setVariant(next);
      setReceipt(undefined);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (showcase) {
      setError("Public preview only. Submissions require the trusted local IntentOS runtime.");
      return;
    }
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
    for (const field of definition.fields) {
      if (field.type === "checkbox") {
        const input = form.elements.namedItem(field.key) as HTMLInputElement | null;
        values[field.key] = input?.checked ? "true" : "false";
      }
    }
    setBusy(true);
    setError("");
    setReceipt(undefined);
    try {
      const response = await fetch(`/api/demo/${portal}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      form.reset();
      setReceipt(result);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function renderField(field: Field) {
    const id = elementId(portal, field.key, variant);
    const commonProps = {
      id,
      name: field.key,
      ...(definition.generalized ? {} : { "data-intentos-field": field.key }),
      className: field.type === "checkbox" ? "h-4 w-4" : "mt-1.5 w-full",
    };

    if (field.type === "checkbox") {
      return (
        <div key={field.key} className="flex items-center gap-2.5 sm:col-span-2">
          <input {...commonProps} type="checkbox" />
          <label htmlFor={id} className="!mb-0 cursor-pointer">
            {changed ? field.changedLabel : field.label}
          </label>
        </div>
      );
    }

    return (
      <div key={field.key} className={field.type === "textarea" ? "sm:col-span-2" : undefined}>
        <label htmlFor={id}>{changed ? field.changedLabel : field.label}</label>
        {field.options ? (
          <select {...commonProps} required defaultValue="">
            <option value="" disabled>Choose an option</option>
            {field.options.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        ) : field.type === "textarea" ? (
          <textarea
            {...commonProps}
            required
            rows={3}
            placeholder={field.placeholder}
            maxLength={300}
          />
        ) : (
          <input
            {...commonProps}
            required
            type={field.type}
            step={field.semanticType === "currency" ? "0.01" : undefined}
            placeholder={field.placeholder}
            autoComplete="off"
            maxLength={120}
            min={field.type === "number" ? 0 : undefined}
          />
        )}
      </div>
    );
  }

  const misleadingButtonText: Partial<Record<PortalId, string>> = {
    facilities: "Clear draft",
    ecommerce: "Save draft",
    pharmacy: "Reset batch filter",
    logistics: "Print manifest",
    hr: "Preview badge",
  };

  return (
    <div className="portal-shell mx-auto max-w-2xl space-y-6">
      <div className="space-y-3">
        <p className="portal-kicker">INTENTOS / {definition.industry.toUpperCase()} ENVIRONMENT</p>
        <h1>{definition.title}</h1>
        <p className="text-[15px] text-[#515154]">{definition.description} Use synthetic data only.</p>
        {showcase && <p role="status" className="rounded-xl border border-amber-300/40 bg-amber-50/90 px-3.5 py-2 text-xs font-medium !text-[#513c00]">Public preview: change the layout and inspect the form. Submission and storage are disabled.</p>}
        {definition.disclaimer && (
          <p className="rounded-xl border border-amber-300/40 bg-amber-50/90 px-3.5 py-2 text-xs font-medium text-amber-950">
            {definition.disclaimer}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button type="button" className="secondary" onClick={changeLayout} disabled={busy}>
            {changed ? "Restore original layout" : "Change portal layout"}
          </button>
          <span className="pill-badge">Current layout {variant}</span>
        </div>
      </div>

      <ImmersiveExplanation mode="demos" portal={portal} />
      <aside className={`portal-explainer portal-explainer-${portal}`} aria-label="Portal workflow explanation">
        <p>CONTROLLED DEMONSTRATION / {definition.industry.toUpperCase()}</p>
        <div><strong>{definition.fields.slice(0, 2).map((field) => field.label).join(" + ")}</strong><span>→</span><strong>Validated form submission</strong><span>→</span><strong>Persisted {definition.entity} receipt</strong></div>
        <small>This diagram explains the local form. It does not submit data.</small>
      </aside>

      <form
        aria-label={definition.title}
        {...(definition.generalized ? {} : { "data-intentos-form": portal })}
        data-ready={ready ? "true" : undefined}
        key={variant}
        onSubmit={submit}
        className={definition.generalized && changed ? "panel ring-1 ring-white/10" : "panel"}
      >
        {definition.generalized && (
          <p className="text-xs text-[#86868b]">
            {changed
              ? `Layout mutated (${definition.layoutStyle}) · standard HTML semantics active (no custom data-intentos attributes).`
              : `Standard HTML semantics (${definition.layoutStyle}) · no shared custom semantic attributes.`}
          </p>
        )}

        {definition.layoutStyle === "ecommerce-sections" && !changed ? (
          <div className="space-y-5">
            <fieldset className="grid gap-4 rounded-xl border border-black/10 p-4 sm:grid-cols-2">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-[#515154]">Catalog identity</legend>
              {fields.slice(0, 3).map(renderField)}
            </fieldset>
            <fieldset className="grid gap-4 rounded-xl border border-black/10 p-4 sm:grid-cols-2">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-[#515154]">Pricing &amp; details</legend>
              {fields.slice(3).map(renderField)}
            </fieldset>
          </div>
        ) : definition.layoutStyle === "pharmacy-admin" && !changed ? (
          <div className="grid gap-4 rounded-xl bg-black/[0.02] p-3 sm:grid-cols-2">
            {fields.map(renderField)}
          </div>
        ) : definition.layoutStyle === "logistics-dispatch" && !changed ? (
          <div className="grid gap-3 md:grid-cols-2">
            {fields.map(renderField)}
          </div>
        ) : definition.layoutStyle === "hr-onboarding" && !changed ? (
          <div className="space-y-4">
            <section className="grid gap-4 sm:grid-cols-2">
              {fields.slice(0, 2).map(renderField)}
            </section>
            <section className="grid gap-4 border-t border-black/[0.06] pt-4 sm:grid-cols-3">
              {fields.slice(2).map(renderField)}
            </section>
          </div>
        ) : (
          <div className={changed ? "grid gap-4 sm:grid-cols-2" : "grid gap-4"}>
            {fields.map(renderField)}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          {definition.generalized && changed && misleadingButtonText[portal] && (
            <button type="button" className="secondary" onClick={() => setError("")}>
              {misleadingButtonText[portal]}
            </button>
          )}
          <button
            id={elementId(portal, "submit", variant)}
            type="submit"
            {...(definition.generalized ? {} : { "data-intentos-submit": true })}
            disabled={busy || showcase}
          >
            {changed ? definition.changedButton : definition.originalButton}
          </button>
        </div>
      </form>

      {receipt && (
        <p role="status" data-receipt={receipt.id} className="rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-sm font-medium text-emerald-900">
          {receipt.duplicate ? "Existing" : "Saved"} {definition.entity}. Receipt {receipt.id}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-2xl border border-red-200 bg-red-50/90 px-4 py-3 text-sm font-medium text-[#d70015]">
          {error}
        </p>
      )}
    </div>
  );
}
