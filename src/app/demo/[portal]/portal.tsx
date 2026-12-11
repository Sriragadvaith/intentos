"use client";

import { useEffect, useState, type FormEvent } from "react";
import { elementId, portals, type PortalId, type Variant } from "@/lib/portals";

export function DemoPortal({ portal, initialVariant }: { portal: PortalId; initialVariant: Variant }) {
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
    setBusy(true);
    setError("");
    try {
      const next = changed ? "original" : "changed";
      const response = await fetch(`/api/demo/${portal}/variant`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ variant: next }),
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
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values),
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

  return (
    <div className="portal-shell mx-auto max-w-2xl space-y-6">
      <div className="space-y-3">
        <p className="portal-kicker">INTENTOS / CONTROLLED {portal === "students" ? "UNIVERSITY" : portal === "inventory" ? "OPERATIONS" : "GENERALIZED"} ENVIRONMENT</p>
        <h1>{definition.title}</h1>
        <p className="text-[15px] text-[#515154]">{definition.description} Use synthetic data in this demo.</p>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button type="button" className="secondary" onClick={changeLayout} disabled={busy}>
            {changed ? "Restore original layout" : "Change portal layout"}
          </button>
          <span className="pill-badge">Current layout {variant}</span>
        </div>
      </div>

      <form
        aria-label={definition.title}
        {...(definition.generalized ? {} : { "data-intentos-form": portal })}
        data-ready={ready ? "true" : undefined}
        key={variant}
        onSubmit={submit}
        className={definition.generalized && changed ? "panel ring-1 ring-white/10" : "panel"}
      >
        {definition.generalized && changed && (
          <p className="text-xs text-[#86868b]">Facility layout updated · standard HTML semantics active (no custom data-intentos attributes).</p>
        )}
        <div className={changed ? "grid gap-4 sm:grid-cols-2" : "grid gap-4"}>
          {fields.map((field) => {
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
                  <label htmlFor={id} className="!mb-0 cursor-pointer">{changed ? field.changedLabel : field.label}</label>
                </div>
              );
            }
            return (
              <div key={field.key}>
                <label htmlFor={id}>{changed ? field.changedLabel : field.label}</label>
                {field.options ? (
                  <select {...commonProps} required defaultValue="">
                    <option value="" disabled>Choose an option</option>
                    {field.options.map((option) => <option key={option}>{option}</option>)}
                  </select>
                ) : (
                  <input
                    {...commonProps}
                    required
                    type={field.type}
                    placeholder={field.placeholder}
                    autoComplete="off"
                    maxLength={120}
                    min={field.type === "number" ? 0 : undefined}
                  />
                )}
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          {definition.generalized && changed && (
            <button type="button" className="secondary" onClick={() => setError("")}>
              Clear draft
            </button>
          )}
          <button
            id={elementId(portal, "submit", variant)}
            type="submit"
            {...(definition.generalized ? {} : { "data-intentos-submit": true })}
            disabled={busy}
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
