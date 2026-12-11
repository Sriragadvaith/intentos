"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import { portals, type PortalId } from "@/lib/portals";
import type { RunView } from "@/lib/run-model";
import type { Binding, Recording, Workflow } from "@/lib/workflow";
import { RunDetails } from "./run-details";
import { downloadJson } from "./download";
import { IntentCore } from "./intent-core";

interface Snapshot {
  recordings: Recording[];
  workflows: Workflow[];
  runs: RunView[];
  nebius: { configured: boolean; placeholder: boolean; model: string };
}
interface CsvUpload { filename: string; source: string; columns: string[]; rowCount: number }
interface Preview { id: string; title: string; total: number; rows: Record<string, string>[] }

async function api<T>(operation?: string, data?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch("/api/intentos", operation ? {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ operation, ...data }),
  } : { cache: "no-store", signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "The request failed.");
  return result;
}

export function Dashboard({ section = "dashboard" }: { section?: string }) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [recordingId, setRecordingId] = useState("");
  const [workflowId, setWorkflowId] = useState("");
  const [csv, setCsv] = useState<CsvUpload>();
  const [bindings, setBindings] = useState<Record<string, Binding>>({});
  const [preview, setPreview] = useState<Preview>();
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [offline, setOffline] = useState("");
  const [examplePortal, setExamplePortal] = useState<PortalId>("students");
  const show = (...sections: string[]) => section === "dashboard" || sections.includes(section);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("intentos-workspace");
      if (saved) {
        const state = JSON.parse(saved);
        if (typeof state.recordingId === "string") setRecordingId(state.recordingId);
        if (typeof state.workflowId === "string") setWorkflowId(state.workflowId);
        if (state.csv && typeof state.csv.source === "string") setCsv(state.csv);
        if (state.bindings && typeof state.bindings === "object") setBindings(state.bindings);
      }
    } catch { /* Ignore stale browser state. */ }
  }, []);
  useEffect(() => {
    sessionStorage.setItem("intentos-workspace", JSON.stringify({ recordingId, workflowId, csv, bindings }));
  }, [recordingId, workflowId, csv, bindings]);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const value = await api<Snapshot>(undefined, undefined, controller.signal);
        if (!controller.signal.aborted) { setSnapshot(value); setOffline(""); }
      } catch (failure) {
        if (!controller.signal.aborted) setOffline((failure as Error).message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 1200);
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, []);

  const workflows = snapshot?.workflows ?? [];
  const recordings = snapshot?.recordings ?? [];
  const workflow = workflows.find((entry) => entry.id === workflowId);
  const mappingChanged = workflow?.steps.some((step) => "binding" in step
    && JSON.stringify(step.binding) !== JSON.stringify(bindings[step.target.field]));
  const selectedRecording = recordings.find((entry) => entry.id === recordingId);
  const runs = snapshot?.runs ?? [];
  const active = runs.some(({ status }) => status === "running");
  const locked = !!busy || !!preview;

  async function runTask(label: string, action: () => Promise<void>) {
    setBusy(label);
    setError("");
    setMessage("");
    try { await action(); }
    catch (failure) { setError((failure as Error).message); }
    finally { setBusy(""); }
  }

  function chooseWorkflow(selected?: Workflow) {
    setWorkflowId(selected?.id ?? "");
    setBindings(Object.fromEntries((selected?.steps ?? []).flatMap((step) => "binding" in step ? [[step.target.field, step.binding]] : [])));
  }

  async function saveMapping() {
    const updated = await api<Workflow>("save-mapping", { workflowId, mappings: bindings });
    chooseWorkflow(updated);
    setSnapshot(await api<Snapshot>());
  }

  function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    void runTask("Importing recording", async () => {
      setRecordingId("");
      if (file.size > 1_500_000) throw new Error("Recording JSON is too large.");
      let payload: unknown;
      try { payload = JSON.parse(await file.text()); }
      catch { throw new Error("Invalid recording JSON. Choose a recorder export."); }
      const recording = await api<Recording>("import-recording", { recording: payload });
      setSnapshot(await api<Snapshot>());
      setRecordingId(recording.id);
      setMessage("Recording imported.");
    });
  }

  function uploadCsv(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    void runTask("Reading CSV", async () => {
      setCsv(undefined);
      if (file.size > 1_000_000) throw new Error("CSV is too large.");
      const source = await file.text();
      const parsed = await api<Pick<CsvUpload, "columns" | "rowCount">>("parse-csv", { csv: source });
      setCsv({ filename: file.name, source, ...parsed });
    });
  }

  function createWorkflow(operation: string, payload: object) {
    return runTask(operation === "generate" ? "Generating with Nebius" : "Loading demo template", async () => {
      const saved = await api<Workflow>(operation, payload);
      setSnapshot(await api<Snapshot>());
      chooseWorkflow(saved);
    });
  }

  return (
    <div className="space-y-8 [overflow-wrap:anywhere]">
      {show("intelligence", "system") && <section className="flex flex-col justify-between gap-6 rounded-3xl border border-black/[0.06] bg-white p-7 shadow-[0_1px_3px_rgba(0,0,0,0.03),0_12px_32px_rgba(0,0,0,0.04)] md:flex-row md:items-end">
        <div className="max-w-2xl space-y-2.5">
          <div className="pill-badge w-fit">
            <span className={`h-2 w-2 rounded-full ${snapshot?.nebius.configured ? "bg-[#34c759]" : "bg-[#ff9f0a]"}`} />
            <span>
              {snapshot
                ? (snapshot.nebius.configured ? `Configured model · ${snapshot.nebius.model}` : "Nebius key required for generation and AI recovery")
                : "Loading workspace…"}
            </span>
          </div>
          <h1>Teach once. Automate forever.</h1>
          <p className="text-[15px] leading-relaxed text-[#515154]">
            Record a form submission, generate a resilient AI workflow, and approve verified batches for Playwright replay.
          </p>
          {snapshot?.nebius.placeholder && (
            <p className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-xs font-medium text-amber-900">
              Replace the NEBIUS_API_KEY placeholder in .env.local to authenticate.
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <IntentCore state={busy ? "reasoning" : active ? "running" : runs.some((run) => run.status === "paused") ? "paused" : runs[0]?.status === "failed" ? "failed" : runs[0]?.status === "completed" ? "completed" : "idle"} className="workspace-core" />
          <button
            className="secondary"
            disabled={!snapshot?.nebius.configured || !!busy}
            onClick={() => runTask("Checking Nebius", async () => {
              const result = await api<{ model: string }>("check-nebius");
              setMessage(`Token Factory returned a validated completion from ${result.model}.`);
            })}
          >
            Check Nebius connection
          </button>
        </div>
      </section>}

      {busy && (
        <p role="status" className="flex items-center gap-2.5 rounded-2xl border border-[#0071e3]/20 bg-[#0071e3]/[0.06] px-4 py-3 text-sm font-medium text-[#0051a8]">
          <span className="h-2 w-2 animate-pulse rounded-full bg-[#0071e3]" />
          {busy}…
        </p>
      )}
      {message && (
        <p role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-sm font-medium text-emerald-900">
          {message}
        </p>
      )}
      {(error || offline) && (
        <p role="alert" className="rounded-2xl border border-red-200 bg-red-50/90 px-4 py-3 text-sm font-medium text-[#d70015]">
          {error || offline}
        </p>
      )}

      {(show("recorder", "datasets") || section === "intelligence") && <div className="grid gap-6 lg:grid-cols-2">
        {show("recorder", "intelligence") && <section className="panel flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#f5f5f7] text-xs font-semibold text-[#1d1d1f]">1</span>
                <h2>Recordings</h2>
              </div>
              <span className="text-xs font-medium tabular-nums text-[#86868b]">{recordings.length} saved</span>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="recording-upload">Import extension JSON</label>
              <input className="w-full" id="recording-upload" type="file" accept=".json,application/json" onChange={importFile} disabled={locked} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="recording">Recording</label>
              <select className="w-full" id="recording" value={recordingId} onChange={(event) => setRecordingId(event.target.value)} disabled={locked}>
                <option value="">Select a recording</option>
                {recordings.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {new Date(entry.createdAt).toLocaleString()} · {entry.actions.length} actions
                  </option>
                ))}
              </select>
            </div>
          </div>
          {selectedRecording && (
            <div className="pt-1">
              <button
                className="secondary"
                onClick={() => downloadJson("intentos-recording.json", { version: selectedRecording.version, actions: selectedRecording.actions })}
              >
                Export recording
              </button>
            </div>
          )}
        </section>}

        {show("datasets") && <section className="panel flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#f5f5f7] text-xs font-semibold text-[#1d1d1f]">2</span>
                <h2>CSV data</h2>
              </div>
              <div className="flex flex-wrap gap-2 text-xs font-medium">
                <a className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-[#0066cc] no-underline hover:bg-[#e8e8ed]" href="/samples/students.csv" download>
                  Student sample · 10 records
                </a>
                <a className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-[#0066cc] no-underline hover:bg-[#e8e8ed]" href="/samples/inventory.csv" download>
                  Inventory sample · 10 records
                </a>
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="csv-upload">Upload CSV</label>
              <input className="w-full" id="csv-upload" type="file" accept=".csv,text/csv" onChange={uploadCsv} disabled={locked} />
            </div>
            {csv && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/[0.06] bg-[#f5f5f7]/80 px-3.5 py-2.5 text-xs text-[#1d1d1f]">
                <p className="font-medium tabular-nums">
                  {csv.filename} · {csv.rowCount} rows · {csv.columns.join(", ")}
                </p>
                <button className="secondary !px-2.5 !py-1 !text-xs" disabled={locked} onClick={() => setCsv(undefined)}>
                  Remove CSV
                </button>
              </div>
            )}
          </div>
        </section>}
      </div>}

      {show("workflows", "intelligence", "execution", "datasets") && <section className="panel space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#f5f5f7] text-xs font-semibold text-[#1d1d1f]">3</span>
            <h2>Workflows</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              disabled={!recordingId || !snapshot?.nebius.configured || locked}
              onClick={() => createWorkflow("generate", { recordingId, columns: csv?.columns ?? [] })}
            >
              Generate from recording
            </button>
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-black/[0.08] bg-[#f5f5f7] p-1 pl-3 sm:rounded-full">
              <select
                aria-label="Demo template portal"
                className="!border-0 !bg-transparent !py-1 !pl-0 !pr-6 !text-xs !font-medium !shadow-none focus:!ring-0"
                value={examplePortal}
                disabled={locked}
                onChange={(event) => setExamplePortal(event.target.value as PortalId)}
              >
                <option value="students">Student template</option>
                <option value="inventory">Inventory template</option>
              </select>
              <button
                className="secondary !border-0 !py-1.5 !text-xs"
                disabled={locked}
                onClick={() => createWorkflow("demo-workflow", { portal: examplePortal })}
              >
                Load demo template
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="workflow">Saved workflow</label>
          <select
            className="w-full"
            id="workflow"
            value={workflowId}
            disabled={locked}
            onChange={(event) => chooseWorkflow(workflows.find(({ id }) => id === event.target.value))}
          >
            <option value="">Select a workflow</option>
            {workflows.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.title} · {entry.source === "nebius" ? "Nebius" : "Demo template"}
              </option>
            ))}
          </select>
        </div>

        {workflow && (
          <div className="space-y-5 border-t border-black/[0.06] pt-5">
            <p className="rounded-xl bg-[#f5f5f7] px-4 py-3 text-sm text-[#515154]">{workflow.intent}</p>
            <fieldset disabled={locked} className="grid gap-3.5 sm:grid-cols-2">
              <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#86868b]">Field mapping</legend>
              {portals[workflow.portal].fields.map((field) => {
                const binding = bindings[field.key];
                if (!binding) return null;
                const columns = [...new Set([...(csv?.columns ?? []), ...(binding.source === "csv" ? [binding.column] : [])])];
                function bind(value: Binding) { setBindings({ ...bindings, [field.key]: value }); }
                return (
                  <div key={field.key} className="space-y-1.5 rounded-2xl border border-black/[0.05] bg-[#f5f5f7]/60 p-3.5">
                    <label htmlFor={`binding-${field.key}`}>{field.label} source</label>
                    <div className="flex flex-wrap gap-2">
                      <select
                        id={`binding-${field.key}`}
                        className="flex-1"
                        value={binding.source === "csv" ? `csv:${binding.column}` : "static"}
                        onChange={(event) => {
                          const value = event.target.value;
                          bind(value === "static" ? { source: "static", value: "" } : { source: "csv", column: value.slice(4) });
                        }}
                      >
                        <option value="static">Static value</option>
                        {columns.map((column) => <option key={column} value={`csv:${column}`}>CSV · {column}</option>)}
                      </select>
                      {binding.source === "static" && (field.options
                        ? (
                          <select
                            aria-label={`${field.label} static value`}
                            className="flex-1"
                            value={binding.value}
                            onChange={(event) => bind({ source: "static", value: event.target.value })}
                          >
                            <option value="">Choose a value</option>
                            {field.options.map((option) => <option key={option}>{option}</option>)}
                          </select>
                        )
                        : (
                          <input
                            aria-label={`${field.label} static value`}
                            className="flex-1"
                            maxLength={120}
                            value={binding.value}
                            onChange={(event) => bind({ source: "static", value: event.target.value })}
                          />
                        ))}
                    </div>
                  </div>
                );
              })}
            </fieldset>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                className="secondary"
                disabled={locked}
                onClick={() => runTask("Saving mapping", async () => { await saveMapping(); setMessage("Mapping saved."); })}
              >
                Save mapping
              </button>
              <button
                className="secondary"
                disabled={!!busy || mappingChanged}
                title={mappingChanged ? "Save mapping before exporting" : undefined}
                onClick={() => downloadJson("intentos-workflow.json", workflow)}
              >
                Export workflow JSON
              </button>
              <button
                className="ml-auto"
                disabled={locked || active}
                onClick={() => runTask("Preparing run", async () => {
                  await saveMapping();
                  setPreview(await api<Preview>("prepare-run", { workflowId, csv: csv?.source }));
                  setApproved(false);
                })}
              >
                Review submissions
              </button>
            </div>
          </div>
        )}
      </section>}

      {preview && (
        <section className="panel border-[#0071e3]/25 ring-4 ring-[#0071e3]/[0.06]">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2>Approve {preview.total} submissions</h2>
            <span className="text-xs font-medium text-[#515154]">{preview.title}</span>
          </div>
          <div className="max-h-80 overflow-auto rounded-xl border border-black/[0.08]">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 border-b border-black/[0.08] bg-[#f5f5f7] text-xs font-semibold uppercase tracking-wider text-[#515154]">
                <tr>
                  {Object.keys(preview.rows[0]).map((key) => <th className="px-3.5 py-2.5" key={key}>{key}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] bg-white">
                {preview.rows.map((row, index) => (
                  <tr key={index} className="hover:bg-[#f5f5f7]/60">
                    {Object.entries(row).map(([key, value]) => <td className="px-3.5 py-2.5 text-[#1d1d1f]" key={key}>{value}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-black/[0.06] bg-[#f5f5f7]/80 px-4 py-3 text-sm font-medium text-[#1d1d1f]">
            <input type="checkbox" checked={approved} onChange={(event) => setApproved(event.target.checked)} />
            I approve submitting these records to the local portal.
          </label>
          <div className="flex flex-wrap gap-2.5">
            <button
              disabled={!approved || !!busy || active}
              onClick={() => runTask("Starting approved run", async () => {
                await api("approve-run", { id: preview.id, approved: true });
                setPreview(undefined);
                setSnapshot(await api<Snapshot>());
              })}
            >
              Approve and run
            </button>
            <button
              className="secondary"
              disabled={!!busy}
              onClick={() => runTask("Cancelling preview", async () => {
                try { await api("cancel-run", { id: preview.id }); }
                finally { setPreview(undefined); }
              })}
            >
              Cancel preview
            </button>
          </div>
        </section>
      )}

      {show("history", "execution", "self-healing", "approvals", "analytics", "presentation") && <section className="space-y-4" aria-labelledby="run-history">
        <div className="flex items-center justify-between">
          <h2 id="run-history">Execution and recovery history</h2>
          <span className="text-xs font-medium tabular-nums text-[#86868b]">{runs.length} runs</span>
        </div>
        {!runs.length && (
          <div className="panel text-center text-sm text-[#86868b]">
            No runs yet. Load a workflow and review submissions to start an automated batch.
          </div>
        )}
        {runs.map((entry, index) => (
          <RunDetails
            key={entry.id}
            run={entry}
            expanded={index < 2 || entry.status === "paused"}
            busy={!!busy || active}
            dispatch={(operation, payload) => runTask("Updating run", async () => {
              await api(operation, payload);
              setSnapshot(await api<Snapshot>());
            })}
          />
        ))}
      </section>}
    </div>
  );
}
