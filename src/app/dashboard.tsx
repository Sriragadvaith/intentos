"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import { portals, type PortalId } from "@/lib/portals";
import type { RunView } from "@/lib/run-model";
import type { Binding, Recording, Workflow } from "@/lib/workflow";
import { RunDetails } from "./run-details";
import { downloadJson } from "./download";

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

export function Dashboard() {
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
      if (file.size > 1_500_000) throw new Error("Recording JSON is too large.");
      const recording = await api<Recording>("import-recording", { recording: JSON.parse(await file.text()) });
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
    <div className="space-y-5">
      <div className="space-y-2">
        <h1>Teach once. Automate forever.</h1>
        <p>Record a form submission, generate a workflow, and approve a batch for replay.</p>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span>{snapshot ? (snapshot.nebius.configured ? `Nebius model ${snapshot.nebius.model}` : "Nebius key required for generation and AI recovery") : "Loading workspace…"}</span>
          {snapshot?.nebius.placeholder && <span className="text-amber-900">Replace the NEBIUS_API_KEY placeholder in .env.local to authenticate.</span>}
          <button className="secondary" disabled={!snapshot?.nebius.configured || !!busy} onClick={() => runTask("Checking Nebius", async () => {
            const result = await api<{ model: string }>("check-nebius");
            setMessage(`Token Factory returned a validated completion from ${result.model}.`);
          })}>Check Nebius connection</button>
        </div>
      </div>
      {busy && <p role="status">{busy}…</p>}
      {message && <p role="status">{message}</p>}
      {(error || offline) && <p role="alert" className="panel text-red-800">{error || offline}</p>}

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="panel">
          <h2>Recordings</h2>
          <label htmlFor="recording-upload">Import extension JSON</label>
          <input className="w-full" id="recording-upload" type="file" accept=".json,application/json" onChange={importFile} disabled={locked} />
          <label htmlFor="recording">Recording</label>
          <select className="w-full" id="recording" value={recordingId} onChange={(event) => setRecordingId(event.target.value)} disabled={locked}>
            <option value="">Select a recording</option>
            {recordings.map((entry) => <option key={entry.id} value={entry.id}>{new Date(entry.createdAt).toLocaleString()} · {entry.actions.length} actions</option>)}
          </select>
          {selectedRecording && <button className="secondary" onClick={() => downloadJson("intentos-recording.json", { version: selectedRecording.version, actions: selectedRecording.actions })}>Export recording</button>}
        </section>
        <section className="panel">
          <h2>CSV data</h2>
          <div className="flex flex-wrap gap-4 text-sm">
            <a href="/samples/students.csv" download>Student sample · 10 records</a>
            <a href="/samples/inventory.csv" download>Inventory sample · 10 records</a>
          </div>
          <label htmlFor="csv-upload">Upload CSV</label>
          <input className="w-full" id="csv-upload" type="file" accept=".csv,text/csv" onChange={uploadCsv} disabled={locked} />
          {csv && <div className="flex flex-wrap items-center gap-2 text-sm">
            <p>{csv.filename} · {csv.rowCount} rows · {csv.columns.join(", ")}</p>
            <button className="secondary" disabled={locked} onClick={() => setCsv(undefined)}>Remove CSV</button>
          </div>}
        </section>
      </div>

      <section className="panel">
        <h2>Workflows</h2>
        <div className="flex flex-wrap items-center gap-2">
          <button disabled={!recordingId || !snapshot?.nebius.configured || locked} onClick={() => createWorkflow("generate", { recordingId, columns: csv?.columns ?? [] })}>Generate from recording</button>
          <select aria-label="Demo template portal" value={examplePortal} disabled={locked} onChange={(event) => setExamplePortal(event.target.value as PortalId)}>
            <option value="students">Student template</option>
            <option value="inventory">Inventory template</option>
          </select>
          <button className="secondary" disabled={locked} onClick={() => createWorkflow("demo-workflow", { portal: examplePortal })}>Load demo template</button>
        </div>
        <label htmlFor="workflow">Saved workflow</label>
        <select className="w-full" id="workflow" value={workflowId} disabled={locked} onChange={(event) => chooseWorkflow(workflows.find(({ id }) => id === event.target.value))}>
          <option value="">Select a workflow</option>
          {workflows.map((entry) => <option key={entry.id} value={entry.id}>{entry.title} · {entry.source === "nebius" ? "Nebius" : "Demo template"}</option>)}
        </select>
        {workflow && <>
          <p className="text-sm">{workflow.intent}</p>
          <fieldset disabled={locked} className="grid gap-3 sm:grid-cols-2">
            <legend className="mb-2 font-semibold">Field mapping</legend>
            {portals[workflow.portal].fields.map((field) => {
              const binding = bindings[field.key];
              if (!binding) return null;
              const columns = [...new Set([...(csv?.columns ?? []), ...(binding.source === "csv" ? [binding.column] : [])])];
              function bind(value: Binding) { setBindings({ ...bindings, [field.key]: value }); }
              return <div key={field.key}>
                <label htmlFor={`binding-${field.key}`}>{field.label} source</label>
                <div className="mt-1 flex flex-wrap gap-2">
                  <select id={`binding-${field.key}`} value={binding.source === "csv" ? `csv:${binding.column}` : "static"} onChange={(event) => {
                    const value = event.target.value;
                    bind(value === "static" ? { source: "static", value: "" } : { source: "csv", column: value.slice(4) });
                  }}>
                    <option value="static">Static value</option>
                    {columns.map((column) => <option key={column} value={`csv:${column}`}>CSV · {column}</option>)}
                  </select>
                  {binding.source === "static" && (field.options
                    ? <select aria-label={`${field.label} static value`} value={binding.value} onChange={(event) => bind({ source: "static", value: event.target.value })}>
                      <option value="">Choose a value</option>
                      {field.options.map((option) => <option key={option}>{option}</option>)}
                    </select>
                    : <input aria-label={`${field.label} static value`} maxLength={120} value={binding.value} onChange={(event) => bind({ source: "static", value: event.target.value })} />)}
                </div>
              </div>;
            })}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <button className="secondary" disabled={locked} onClick={() => runTask("Saving mapping", async () => { await saveMapping(); setMessage("Mapping saved."); })}>Save mapping</button>
            <button className="secondary" disabled={!!busy} onClick={() => downloadJson("intentos-workflow.json", workflow)}>Export workflow JSON</button>
            <button disabled={locked || active} onClick={() => runTask("Preparing run", async () => {
              await saveMapping();
              setPreview(await api<Preview>("prepare-run", { workflowId, csv: csv?.source }));
              setApproved(false);
            })}>Review submissions</button>
          </div>
        </>}
      </section>

      {preview && <section className="panel">
        <h2>Approve {preview.total} submissions</h2>
        <p>{preview.title}</p>
        <div className="max-h-80 overflow-auto border border-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-slate-100"><tr>{Object.keys(preview.rows[0]).map((key) => <th className="px-3 py-2" key={key}>{key}</th>)}</tr></thead>
            <tbody>{preview.rows.map((row, index) => <tr key={index} className="border-t border-slate-200">{Object.entries(row).map(([key, value]) => <td className="px-3 py-2" key={key}>{value}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={approved} onChange={(event) => setApproved(event.target.checked)} />I approve submitting these records to the local portal.</label>
        <div className="flex gap-2">
          <button disabled={!approved || !!busy || active} onClick={() => runTask("Starting approved run", async () => {
            await api("approve-run", { id: preview.id, approved: true });
            setPreview(undefined);
            setSnapshot(await api<Snapshot>());
          })}>Approve and run</button>
          <button className="secondary" disabled={!!busy} onClick={() => runTask("Cancelling preview", async () => {
            try { await api("cancel-run", { id: preview.id }); }
            finally { setPreview(undefined); }
          })}>Cancel preview</button>
        </div>
      </section>}

      <section className="space-y-3" aria-labelledby="run-history">
        <h2 id="run-history">Execution and recovery history</h2>
        {!runs.length && <p className="text-sm">No runs yet.</p>}
        {runs.map((entry, index) => <RunDetails key={entry.id} run={entry} expanded={index < 2 || entry.status === "paused"} busy={!!busy || active} dispatch={(operation, payload) => runTask("Updating run", async () => {
          await api(operation, payload);
          setSnapshot(await api<Snapshot>());
        })} />)}
      </section>
    </div>
  );
}
