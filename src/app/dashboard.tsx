"use client";
import { ImmersiveExplanation } from "@/components/omega/immersive-explanation";

import { useEffect, useState, type ChangeEvent, type DragEvent } from "react";
import type { CortexEvent } from "@/lib/events";
import type { AutoMappingResult } from "@/lib/mapper";
import type { WorkflowVersionRecord } from "@/lib/memory";
import type { NaturalLanguagePlan } from "@/lib/planner";
import { portals, type PortalId } from "@/lib/portals";
import type { RunView } from "@/lib/run-model";
import { workflowTemplates } from "@/lib/templates";
import type { Binding, Recording, Workflow } from "@/lib/workflow";
import { downloadJson, downloadText } from "./download";
import { IntentCore } from "./intent-core";
import { RunDetails } from "./run-details";
import { EcosystemCanvas, type PipelinePhase } from "@/components/omega/ecosystem-canvas";

interface Snapshot {
  recordings: Recording[];
  workflows: Workflow[];
  runs: RunView[];
  nebius: { configured: boolean; placeholder: boolean; model: string };
}

interface DatasetUpload {
  id?: string;
  filename: string;
  format?: "csv" | "xlsx" | "json";
  sheets?: string[];
  selectedSheet?: string;
  source?: string;
  base64?: string;
  safeCsv?: string;
  columns: string[];
  rowCount: number;
  previewRows?: Record<string, string>[];
}

interface Preview {
  id: string;
  title: string;
  total: number;
  rows: Record<string, string>[];
}

async function api<T>(operation?: string, data?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(
    "/api/intentos",
    operation
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ operation, ...data }),
        }
      : { cache: "no-store", signal },
  );
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "The request failed.");
  return result;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function Dashboard({ section = "dashboard" }: { section?: string }) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [recordingId, setRecordingId] = useState("");
  const [workflowId, setWorkflowId] = useState("");
  const [csv, setCsv] = useState<DatasetUpload>();
  const [bindings, setBindings] = useState<Record<string, Binding>>({});
  const [mappingReport, setMappingReport] = useState<AutoMappingResult>();
  const [versions, setVersions] = useState<WorkflowVersionRecord[]>([]);
  const [nlInstruction, setNlInstruction] = useState("");
  const [nlPlan, setNlPlan] = useState<NaturalLanguagePlan>();
  const [liveEvents, setLiveEvents] = useState<CortexEvent[]>([]);
  const [sseConnected, setSseConnected] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [offline, setOffline] = useState("");
  const [examplePortal, setExamplePortal] = useState<PortalId>("students");
  const [templateId, setTemplateId] = useState<string>(workflowTemplates[0]?.id ?? "bulk-product-listing");
  const [showEcosystem, setShowEcosystem] = useState(false);
  const [chronosModalWorkflowId, setChronosModalWorkflowId] = useState("");
  const [chronosName, setChronosName] = useState("");
  const [chronosMode, setChronosMode] = useState<"manual" | "once" | "daily" | "weekly" | "monthly" | "interval" | "dataset_watch" | "workflow_chain">("daily");
  const [chronosTz, setChronosTz] = useState("Asia/Kolkata");
  const [chronosFolder, setChronosFolder] = useState("default");
  const [chronosPolicy, setChronosPolicy] = useState<"create_only" | "create_and_update">("create_only");
  const [chronosApproved, setChronosApproved] = useState(false);
  const show = (...sections: string[]) => section === "dashboard" || sections.includes(section);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("intentos-workspace");
      if (saved) {
        const state = JSON.parse(saved);
        if (typeof state.recordingId === "string") setRecordingId(state.recordingId);
        if (typeof state.workflowId === "string") setWorkflowId(state.workflowId);
        if (state.csv && typeof state.csv.filename === "string") setCsv(state.csv);
        if (state.bindings && typeof state.bindings === "object") setBindings(state.bindings);
      }
    } catch {
      /* Ignore stale browser state. */
    }
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(
        "intentos-workspace",
        JSON.stringify({
          recordingId,
          workflowId,
          csv: csv ? { ...csv, base64: undefined } : undefined,
          bindings,
        }),
      );
    } catch {
      /* Ignore quota limits in sessionStorage. */
    }
  }, [recordingId, workflowId, csv, bindings]);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const value = await api<Snapshot>(undefined, undefined, controller.signal);
        if (!controller.signal.aborted) {
          setSnapshot(value);
          setOffline("");
        }
      } catch (failure) {
        if (!controller.signal.aborted) setOffline((failure as Error).message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 1200);
      }
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const source = new EventSource("/api/intentos/events");
    const onAny = (event: MessageEvent) => {
      try {
        const parsed = JSON.parse(event.data) as CortexEvent;
        setLiveEvents((prev) => [parsed, ...prev.filter((e) => e.id !== parsed.id)].slice(0, 20));
      } catch {
        /* Ignore malformed event frame. */
      }
    };
    const eventNames = [
      "recording.imported",
      "workflow.generation.started",
      "workflow.generation.completed",
      "workflow.validation.passed",
      "dataset.validated",
      "mapping.proposed",
      "approval.requested",
      "execution.queued",
      "execution.started",
      "record.started",
      "operation.completed",
      "selector.failed",
      "recovery.proposed",
      "recovery.validated",
      "recovery.failed",
      "receipt.verified",
      "duplicate.skipped",
      "intervention.required",
      "execution.completed",
      "automation.created",
      "automation.triggered",
      "automation.paused",
      "automation.completed",
      "dataset.detected",
      "dataset.quarantined",
      "report.generated",
      "workflow.chained",
    ];
    source.onopen = () => setSseConnected(true);
    source.onerror = () => setSseConnected(false);
    for (const name of eventNames) source.addEventListener(name, onAny);
    return () => {
      for (const name of eventNames) source.removeEventListener(name, onAny);
      source.close();
    };
  }, []);

  const workflows = snapshot?.workflows ?? [];
  const recordings = snapshot?.recordings ?? [];
  const workflow = workflows.find((entry) => entry.id === workflowId);
  const mappingChanged = workflow?.steps.some(
    (step) => "binding" in step && JSON.stringify(step.binding) !== JSON.stringify(bindings[step.target.field]),
  );
  const selectedRecording = recordings.find((entry) => entry.id === recordingId);
  const runs = snapshot?.runs ?? [];
  const active = runs.some(({ status }) => status === "running");
  const locked = !!busy || !!preview;

  async function runTask(label: string, action: () => Promise<void>) {
    setBusy(label);
    setError("");
    setMessage("");
    try {
      await action();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy("");
    }
  }

  function chooseWorkflow(selected?: Workflow) {
    setWorkflowId(selected?.id ?? "");
    setMappingReport(undefined);
    setBindings(
      Object.fromEntries(
        (selected?.steps ?? []).flatMap((step) => ("binding" in step ? [[step.target.field, step.binding]] : [])),
      ),
    );
    if (selected) {
      void api<{ versions: WorkflowVersionRecord[] }>("workflow-versions", { workflowId: selected.id })
        .then((res) => setVersions(res.versions))
        .catch(() => setVersions([]));
    } else {
      setVersions([]);
    }
  }

  async function saveMapping() {
    const updated = await api<Workflow>("save-mapping", {
      workflowId,
      mappings: bindings,
      columns: csv?.columns ?? [],
    });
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
      try {
        payload = JSON.parse(await file.text());
      } catch {
        throw new Error("Invalid recording JSON. Choose a recorder export.");
      }
      const recording = await api<Recording>("import-recording", { recording: payload });
      setSnapshot(await api<Snapshot>());
      setRecordingId(recording.id);
      setMessage("Recording imported.");
    });
  }

  async function processDatasetFile(file: File, sheet?: string) {
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".csv") && !sheet) {
      if (file.size > 1_000_000) throw new Error("CSV is too large.");
      const source = await file.text();
      const parsed = await api<Pick<DatasetUpload, "columns" | "rowCount">>("parse-csv", { csv: source });
      setCsv({ filename: file.name, format: "csv", source, ...parsed });
      return;
    }
    if (lower.endsWith(".xlsx") || lower.endsWith(".xls") || lower.endsWith(".xlsm")) {
      if (file.size > 2_000_000) throw new Error("Spreadsheet exceeds the 2 MB limit.");
      const base64 = arrayBufferToBase64(await file.arrayBuffer());
      const parsed = await api<DatasetUpload>("parse-dataset", { filename: file.name, base64, sheet });
      setCsv({ ...parsed, base64 });
      setMessage(`Loaded ${parsed.filename} (${parsed.selectedSheet} · ${parsed.rowCount} rows).`);
      return;
    }
    if (file.size > 1_000_000) throw new Error("Dataset file is too large.");
    const source = await file.text();
    const parsed = await api<DatasetUpload>("parse-dataset", { filename: file.name, csv: source });
    setCsv({ ...parsed, source });
    setMessage(`Loaded ${parsed.filename} (${parsed.rowCount} rows).`);
  }

  function uploadCsv(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    void runTask("Reading CSV", async () => {
      setCsv(undefined);
      await processDatasetFile(file);
    });
  }

  function onDropDataset(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    if (locked) return;
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    void runTask("Reading CSV", async () => {
      setCsv(undefined);
      await processDatasetFile(file);
    });
  }

  function selectWorksheet(sheet: string) {
    if (!csv?.base64) return;
    void runTask("Switching worksheet", async () => {
      const parsed = await api<DatasetUpload>("parse-dataset", {
        filename: csv.filename,
        base64: csv.base64,
        sheet,
      });
      setCsv({ ...parsed, base64: csv.base64 });
    });
  }

  function createWorkflow(operation: string, payload: object) {
    return runTask(operation === "generate" ? "Generating with Nebius" : "Loading demo template", async () => {
      const saved = await api<Workflow>(operation, payload);
      setSnapshot((prev) => (prev ? { ...prev, workflows: [saved, ...prev.workflows.filter((w) => w.id !== saved.id)] } : prev));
      chooseWorkflow(saved);
      void api<Snapshot>().then(setSnapshot).catch(() => {});
    });
  }

  function runAutoMap() {
    if (!workflow || !csv?.columns.length) return;
    void runTask("Proposing field mappings", async () => {
      const result = await api<AutoMappingResult>("auto-map", {
        portal: workflow.portal,
        columns: csv.columns,
        workflowId: workflow.id,
      });
      setMappingReport(result);
      setBindings(result.mappings);
      setMessage(
        result.missingRequiredFields.length
          ? `Proposed mappings with ${result.missingRequiredFields.length} unmapped field(s).`
          : "Proposed verified field mappings automatically.",
      );
    });
  }

  function runNaturalLanguagePlan() {
    if (!nlInstruction.trim()) return;
    void runTask("Planning from instruction", async () => {
      const plan = await api<NaturalLanguagePlan>("plan-nl", {
        instruction: nlInstruction,
        columns: csv?.columns ?? [],
        saveWorkflow: false,
      });
      setNlPlan(plan);
    });
  }

  function saveNaturalLanguagePlan() {
    if (!nlInstruction.trim()) return;
    void runTask("Saving planned workflow", async () => {
      const plan = await api<NaturalLanguagePlan>("plan-nl", {
        instruction: nlInstruction,
        columns: csv?.columns ?? [],
        saveWorkflow: true,
      });
      setNlPlan(plan);
      if (plan.workflow) {
        setSnapshot(await api<Snapshot>());
        chooseWorkflow(plan.workflow);
        setMessage("Saved planned workflow. Review submissions before approving execution.");
      }
    });
  }

  return (
    <div className="space-y-8 [overflow-wrap:anywhere]">
      {section === "workflows" && <ImmersiveExplanation mode="workflows" run={runs.find(r => r.workflowId === workflowId)} />}
      {show("intelligence", "system", "command-prompt") && (
        <section className="flex flex-col justify-between gap-6 rounded-3xl border border-black/[0.06] bg-white p-7 shadow-[0_1px_3px_rgba(0,0,0,0.03),0_12px_32px_rgba(0,0,0,0.04)] md:flex-row md:items-end">
          <div className="max-w-2xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="pill-badge w-fit">
                <span className={`h-2 w-2 rounded-full ${snapshot?.nebius.configured ? "bg-[#34c759]" : "bg-[#ff9f0a]"}`} />
                <span>
                  {snapshot
                    ? snapshot.nebius.configured
                      ? `Configured model · ${snapshot.nebius.model}`
                      : "Nebius key required for generation and AI recovery"
                    : "Loading workspace…"}
                </span>
              </div>
              <div className="pill-badge w-fit">
                <span className={`h-2 w-2 rounded-full ${sseConnected ? "bg-[#34c759]" : "bg-[#86868b]"}`} />
                <span>{sseConnected ? "SSE stream live" : "Polling sync"}</span>
              </div>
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
            <IntentCore
              state={
                busy
                  ? "reasoning"
                  : active
                    ? "running"
                    : runs.some((run) => run.status === "paused")
                      ? "paused"
                      : runs[0]?.status === "failed"
                        ? "failed"
                        : runs[0]?.status === "completed"
                          ? "completed"
                          : "idle"
              }
              className="workspace-core"
            />
            <button
              className="secondary"
              disabled={!snapshot?.nebius.configured || !!busy}
              onClick={() =>
                runTask("Checking Nebius", async () => {
                  const result = await api<{ model: string }>("check-nebius");
                  setMessage(`Token Factory returned a validated completion from ${result.model}.`);
                })
              }
            >
              Check Nebius connection
            </button>
            <button
              type="button"
              className="secondary"
              aria-pressed={showEcosystem}
              onClick={() => setShowEcosystem((v) => !v)}
            >
              {showEcosystem ? "Hide 3D Ecosystem" : "3D Ecosystem Map"}
            </button>
          </div>
        </section>
      )}

      {show("intelligence", "execution", "datasets") && (
        <section aria-label="Pipeline telemetry status" className="rounded-2xl border border-white/10 bg-[#0C1014] px-5 py-3.5 text-[#F4F6F8]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tracking-wider">
            <span className="text-[#9299A3]">
              REAL-TIME PIPELINE ·{" "}
              <strong className="text-[#D4FF00]">
                {error || offline
                  ? "FAILED"
                  : runs.some((r) => r.status === "paused")
                    ? "PAUSED FOR APPROVAL"
                    : active
                      ? "PROCESSING"
                      : busy
                        ? busy.toUpperCase()
                        : runs[0]?.status === "completed"
                          ? "VERIFIED COMPLETE"
                          : csv && workflow
                            ? "VALIDATED READY"
                            : csv
                              ? "DATASET INGESTED"
                              : "IDLE"}
              </strong>
            </span>
            <div className="flex flex-wrap gap-2 text-[10px]">
              {[
                ["1. INGEST", Boolean(csv) || /Reading|Importing/i.test(busy)],
                ["2. MAP / VALIDATE", Boolean(workflow && csv) || /mapping|Learning|Planning|Generating/i.test(busy)],
                ["3. HUMAN GATE", Boolean(preview) || runs.some((r) => r.status === "running" || r.status === "completed")],
                ["4. EXECUTE", active || runs.some((r) => r.status === "completed" || r.status === "paused")],
                ["5. RECEIPTS", runs.some((r) => r.verified > 0)],
              ].map(([stageLabel, reached]) => (
                <span
                  key={String(stageLabel)}
                  className={`rounded-full border px-2.5 py-0.5 ${
                    reached ? "border-[#D4FF00]/55 bg-[#D4FF00]/12 text-[#D4FF00]" : "border-white/12 text-[#9299A3]"
                  }`}
                >
                  {stageLabel}
                </span>
              ))}
            </div>
          </div>
          {showEcosystem && (
            <div className="mt-3 h-72 w-full overflow-hidden rounded-xl border border-white/15 bg-[#050607]">
              <EcosystemCanvas
                scrollDriven={false}
                activePortal={workflow?.portal ?? examplePortal}
                pipelinePhase={
                  (error || offline
                    ? "failed"
                    : runs.some((r) => r.status === "paused")
                      ? "paused"
                      : active
                        ? "processing"
                        : busy
                          ? "validating"
                          : runs[0]?.status === "completed"
                            ? "completed"
                            : "idle") as PipelinePhase
                }
              />
            </div>
          )}
        </section>
      )}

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

      {(show("recorder", "datasets") || section === "intelligence") && (
        <div className="grid gap-6 lg:grid-cols-2">
          {show("recorder", "intelligence") && (
            <section className="panel min-w-0 flex flex-col justify-between">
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
            </section>
          )}

          {show("datasets") && (
            <section
              className={`panel min-w-0 flex flex-col justify-between transition-all ${dragActive ? "ring-2 ring-[#0071e3]" : ""}`}
              onDragOver={(event) => {
                event.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={onDropDataset}
            >
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#f5f5f7] text-xs font-semibold text-[#1d1d1f]">2</span>
                    <h2>CSV, Excel & JSON data</h2>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-xs font-medium">
                    <a className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-[#0066cc] no-underline hover:bg-[#e8e8ed]" href="/samples/students.csv" download>
                      Student sample · 10 records
                    </a>
                    <a className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-[#0066cc] no-underline hover:bg-[#e8e8ed]" href="/samples/students.xlsx" download>
                      Students XLSX
                    </a>
                    <a className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-[#0066cc] no-underline hover:bg-[#e8e8ed]" href="/samples/inventory.csv" download>
                      Inventory sample · 10 records
                    </a>
                    <a className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-[#0066cc] no-underline hover:bg-[#e8e8ed]" href="/samples/inventory.xlsx" download>
                      Inventory XLSX
                    </a>
                    <a className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-[#0066cc] no-underline hover:bg-[#e8e8ed]" href="/samples/facilities.csv" download>
                      Facility CSV
                    </a>
                    <a className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-[#0066cc] no-underline hover:bg-[#e8e8ed]" href="/samples/facilities.xlsx" download>
                      Facility XLSX
                    </a>
                    <a className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-[#0066cc] no-underline hover:bg-[#e8e8ed]" href="/samples/ecommerce.csv" download>
                      E-commerce CSV
                    </a>
                    <a className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-[#0066cc] no-underline hover:bg-[#e8e8ed]" href="/samples/ecommerce.xlsx" download>
                      E-commerce XLSX
                    </a>
                    <a className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-[#0066cc] no-underline hover:bg-[#e8e8ed]" href="/samples/pharmacy.csv" download>
                      Pharmacy CSV
                    </a>
                    <a className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-[#0066cc] no-underline hover:bg-[#e8e8ed]" href="/samples/pharmacy.xlsx" download>
                      Pharmacy XLSX
                    </a>
                    <a className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-[#0066cc] no-underline hover:bg-[#e8e8ed]" href="/samples/logistics.csv" download>
                      Logistics CSV
                    </a>
                    <a className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-[#0066cc] no-underline hover:bg-[#e8e8ed]" href="/samples/logistics.xlsx" download>
                      Logistics XLSX
                    </a>
                    <a className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-[#0066cc] no-underline hover:bg-[#e8e8ed]" href="/samples/hr.csv" download>
                      HR CSV
                    </a>
                    <a className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-[#0066cc] no-underline hover:bg-[#e8e8ed]" href="/samples/hr.xlsx" download>
                      HR XLSX
                    </a>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="csv-upload">Upload CSV</label>
                  <input
                    className="w-full"
                    id="csv-upload"
                    type="file"
                    accept=".csv,.xlsx,.json,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    onChange={uploadCsv}
                    disabled={locked}
                  />
                  <p className="text-[11px] text-[#86868b]">Supports CSV, XLSX (macro-free), and JSON arrays — drag & drop or browse.</p>
                </div>
                {csv?.sheets && csv.sheets.length > 1 && (
                  <div className="space-y-1.5">
                    <label htmlFor="worksheet-select">Worksheet</label>
                    <select
                      id="worksheet-select"
                      className="w-full"
                      value={csv.selectedSheet}
                      disabled={locked}
                      onChange={(event) => selectWorksheet(event.target.value)}
                    >
                      {csv.sheets.map((sheet) => (
                        <option key={sheet} value={sheet}>{sheet}</option>
                      ))}
                    </select>
                  </div>
                )}
                {csv && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/[0.06] bg-[#f5f5f7]/80 px-3.5 py-2.5 text-xs text-[#1d1d1f]">
                      <p className="font-medium tabular-nums">
                        {csv.filename} · {csv.rowCount} rows · {csv.columns.join(", ")}
                      </p>
                      <div className="flex gap-2">
                        {csv.safeCsv && (
                          <button
                            className="secondary !px-2.5 !py-1 !text-xs"
                            disabled={locked}
                            onClick={() => downloadText(`${csv.filename.replace(/\.[^.]+$/, "")}-safe.csv`, csv.safeCsv!, "text/csv")}
                          >
                            Export safe CSV
                          </button>
                        )}
                        <button className="secondary !px-2.5 !py-1 !text-xs" disabled={locked} onClick={() => setCsv(undefined)}>
                          Remove CSV
                        </button>
                      </div>
                    </div>
                    {csv.previewRows && csv.previewRows.length > 0 && (
                      <div className="max-h-40 overflow-auto rounded-xl border border-black/[0.06]">
                        <table className="w-full text-left text-xs">
                          <thead className="sticky top-0 bg-[#f5f5f7] text-[#515154]">
                            <tr>{csv.columns.map((c) => <th className="px-2.5 py-1.5" key={c}>{c}</th>)}</tr>
                          </thead>
                          <tbody className="divide-y divide-black/[0.04]">
                            {csv.previewRows.slice(0, 5).map((r, i) => (
                              <tr key={i}>{csv.columns.map((c) => <td className="px-2.5 py-1.5" key={c}>{r[c]}</td>)}</tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      )}

      {show("intelligence", "workflows", "command-prompt") && (
        <section className="panel space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2>Natural language planner</h2>
            <span className="text-xs text-[#86868b]">Inspectable plan · approval required before execution</span>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <input
              aria-label="Natural language automation instruction"
              className="w-full min-w-0 sm:flex-1"
              placeholder='e.g. "Register all students from this Excel sheet"'
              value={nlInstruction}
              disabled={locked}
              onChange={(event) => setNlInstruction(event.target.value)}
            />
            <button className="secondary" disabled={locked || !nlInstruction.trim()} onClick={runNaturalLanguagePlan}>
              Plan workflow
            </button>
          </div>
          {nlPlan && (
            <div className="space-y-3 rounded-2xl border border-black/[0.06] bg-[#f5f5f7]/70 p-4 text-sm">
              <p className="font-medium text-[#1d1d1f]">{nlPlan.explanation}</p>
              {nlPlan.missingDetails.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-amber-900">
                  {nlPlan.missingDetails.map((item) => <li key={item}>{item}</li>)}
                </ul>
              )}
              {nlPlan.supported && nlPlan.workflow && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-[#515154]">
                    Target: {portals[nlPlan.workflow.portal].title} · {nlPlan.workflow.steps.length} validated steps
                  </span>
                  <button disabled={locked} onClick={saveNaturalLanguagePlan}>
                    Save planned workflow
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {show("workflows", "intelligence", "execution", "datasets") && (
        <section className="panel space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#f5f5f7] text-xs font-semibold text-[#1d1d1f]">3</span>
              <h2>Workflows</h2>
            </div>
            <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
              <button
                disabled={!recordingId || !snapshot?.nebius.configured || locked}
                onClick={() => createWorkflow("generate", { recordingId, columns: csv?.columns ?? [] })}
              >
                Generate from recording
              </button>
              {recordings.length >= 2 && (
                <button
                  className="secondary"
                  disabled={locked}
                  onClick={() =>
                    runTask("Learning across demonstrations", async () => {
                      const chosen = selectedRecording
                        ? [selectedRecording, ...recordings.filter((r) => r.id !== selectedRecording.id && r.actions[0]?.action === "navigate" && selectedRecording.actions[0]?.action === "navigate" && r.actions[0].path === selectedRecording.actions[0].path)].slice(0, 5)
                        : recordings.slice(0, 2);
                      const res = await api<{ workflow: Workflow; demonstrationsUsed: number; varyingFields: string[] }>("generate-multi", {
                        recordingIds: chosen.map((r) => r.id),
                        columns: csv?.columns ?? [],
                      });
                      setSnapshot((prev) => (prev ? { ...prev, workflows: [res.workflow, ...prev.workflows] } : prev));
                      chooseWorkflow(res.workflow);
                      setMessage(`Learned workflow from ${res.demonstrationsUsed} demonstrations (${res.varyingFields.length} dynamic fields).`);
                    })
                  }
                >
                  Learn from multiple demos
                </button>
              )}
              <div className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-2 rounded-2xl border border-black/[0.08] bg-[#f5f5f7] p-1 pl-3 sm:w-auto sm:rounded-full">
                <select
                  aria-label="Demo template portal"
                  className="w-full min-w-0 max-w-full truncate sm:w-auto !border-0 !bg-transparent !py-1 !pl-0 !pr-6 !text-xs !font-medium !shadow-none focus:!ring-0"
                  value={examplePortal}
                  disabled={locked}
                  onChange={(event) => setExamplePortal(event.target.value as PortalId)}
                >
                  <option value="students">Student template</option>
                  <option value="inventory">Inventory template</option>
                  <option value="facilities">Facility booking template</option>
                  <option value="ecommerce">E-commerce template</option>
                  <option value="pharmacy">Pharmacy inventory template</option>
                  <option value="logistics">Logistics dispatch template</option>
                  <option value="hr">HR onboarding template</option>
                </select>
                <button
                  className="secondary !border-0 !py-1.5 !text-xs"
                  disabled={locked}
                  onClick={() => createWorkflow("demo-workflow", { portal: examplePortal })}
                >
                  Load demo template
                </button>
              </div>
              <div className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-2 rounded-2xl border border-black/[0.08] bg-[#f5f5f7] p-1 pl-3 sm:w-auto sm:rounded-full">
                <select
                  aria-label="Starter workflow template"
                  className="w-full min-w-0 max-w-full truncate sm:w-auto !border-0 !bg-transparent !py-1 !pl-0 !pr-6 !text-xs !font-medium !shadow-none focus:!ring-0"
                  value={templateId}
                  disabled={locked}
                  onChange={(event) => setTemplateId(event.target.value)}
                >
                  {workflowTemplates.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.industry} · {template.name}
                    </option>
                  ))}
                </select>
                <button
                  className="secondary !border-0 !py-1.5 !text-xs"
                  disabled={locked}
                  onClick={() => createWorkflow("load-template", { templateId })}
                >
                  Load template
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
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#f5f5f7] px-4 py-3">
                <p className="text-sm text-[#515154]">{workflow.intent}</p>
                {csv && csv.columns.length > 0 && (
                  <button className="secondary !py-1.5 !text-xs" disabled={locked} onClick={runAutoMap}>
                    Auto-map columns
                  </button>
                )}
              </div>

              {mappingReport && (
                <div className="rounded-xl border border-black/[0.06] bg-[#f5f5f7]/70 p-3.5 text-xs space-y-1.5">
                  <p className="font-semibold text-[#1d1d1f]">
                    Automatic mapping summary · {mappingReport.valid ? "All required fields bound" : `${mappingReport.missingRequiredFields.length} unmapped required field(s)`}
                    {mappingReport.ambiguousFields.length > 0 && ` · Ambiguous: ${mappingReport.ambiguousFields.join(", ")}`}
                  </p>
                  {mappingReport.proposals.map((p) => (
                    <p key={p.field} className="text-[#515154]">
                      <strong>{p.label}</strong> ({p.source}, {Math.round(p.confidence * 100)}%): {p.explanation}
                    </p>
                  ))}
                </div>
              )}

              <fieldset disabled={locked} className="grid min-w-0 gap-3.5 sm:grid-cols-2">
                <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#86868b]">Field mapping</legend>
                {portals[workflow.portal].fields.map((field) => {
                  const binding = bindings[field.key];
                  if (!binding) return null;
                  const columns = [...new Set([...(csv?.columns ?? []), ...(binding.source === "csv" ? [binding.column] : [])])];
                  function bind(value: Binding) {
                    setBindings({ ...bindings, [field.key]: value });
                  }
                  return (
                    <div key={field.key} className="min-w-0 space-y-1.5 rounded-2xl border border-black/[0.05] bg-[#f5f5f7]/60 p-3.5">
                      <label htmlFor={`binding-${field.key}`}>{field.label} source</label>
                      <div className="flex flex-wrap gap-2">
                        <select
                          id={`binding-${field.key}`}
                          className="min-w-0 flex-1"
                          value={
                            binding.source === "csv"
                              ? `csv:${binding.column}`
                              : binding.source === "variable"
                                ? `var:${binding.name}`
                                : "static"
                          }
                          onChange={(event) => {
                            const value = event.target.value;
                            if (value === "static") bind({ source: "static", value: "" });
                            else if (value.startsWith("var:")) bind({ source: "variable", name: value.slice(4) as "today" | "timestamp" | "row_index" });
                            else bind({ source: "csv", column: value.slice(4) });
                          }}
                        >
                          <option value="static">Static value</option>
                          <option value="var:today">Variable · Today (YYYY-MM-DD)</option>
                          <option value="var:row_index">Variable · Row number</option>
                          {columns.map((column) => (
                            <option key={column} value={`csv:${column}`}>CSV · {column}</option>
                          ))}
                        </select>
                        {binding.source === "static" &&
                          (field.options ? (
                            <select
                              aria-label={`${field.label} static value`}
                              className="flex-1"
                              value={binding.value}
                              onChange={(event) => bind({ source: "static", value: event.target.value })}
                            >
                              <option value="">Choose a value</option>
                              {field.options.map((option) => (
                                <option key={option}>{option}</option>
                              ))}
                            </select>
                          ) : (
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

              {versions.length > 0 && (
                <div className="rounded-xl border border-black/[0.06] bg-[#f5f5f7]/60 p-3 text-xs space-y-2">
                  <span className="font-semibold text-[#1d1d1f]">Version history ({versions.length} revisions)</span>
                  <div className="flex flex-wrap gap-2">
                    {versions.slice(0, 4).map((ver) => (
                      <button
                        key={ver.id}
                        type="button"
                        className="secondary !px-2.5 !py-1 !text-xs"
                        disabled={locked}
                        onClick={() =>
                          runTask(`Restoring revision ${ver.revision}`, async () => {
                            const restored = await api<Workflow>("restore-version", { workflowId: workflow.id, revision: ver.revision });
                            setSnapshot(await api<Snapshot>());
                            chooseWorkflow(restored);
                            setMessage(`Restored workflow revision ${ver.revision}.`);
                          })
                        }
                      >
                        v{ver.revision} · {ver.note}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  className="secondary"
                  disabled={locked}
                  onClick={() =>
                    runTask("Saving mapping", async () => {
                      await saveMapping();
                      setMessage("Mapping saved.");
                    })
                  }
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
                {runs.some((r) => r.workflowId === workflow.id && r.status === "completed") && (
                  <button
                    type="button"
                    className="secondary"
                    disabled={locked}
                    onClick={() => {
                      setChronosModalWorkflowId(workflow.id);
                      setChronosName(`${workflow.title} · Recurring`);
                      setChronosFolder(`${workflow.portal}-watch`);
                      setChronosApproved(false);
                    }}
                  >
                    Enable Future Automation
                  </button>
                )}
                <button
                  className="ml-auto"
                  disabled={locked || active}
                  onClick={() =>
                    runTask("Preparing run", async () => {
                      await saveMapping();
                      setPreview(
                        await api<Preview>("prepare-run", {
                          workflowId,
                          ...(csv?.id ? { datasetId: csv.id } : { csv: csv?.source }),
                        }),
                      );
                      setApproved(false);
                    })
                  }
                >
                  Review submissions
                </button>
              </div>
            </div>
          )}
        </section>
      )}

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
                  {Object.keys(preview.rows[0]).map((key) => (
                    <th className="px-3.5 py-2.5" key={key}>{key}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] bg-white">
                {preview.rows.map((row, index) => (
                  <tr key={index} className="hover:bg-[#f5f5f7]/60">
                    {Object.entries(row).map(([key, value]) => (
                      <td className="px-3.5 py-2.5 text-[#1d1d1f]" key={key}>{value}</td>
                    ))}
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
              onClick={() =>
                runTask("Starting approved run", async () => {
                  await api("approve-run", { id: preview.id, approved: true });
                  setPreview(undefined);
                  setSnapshot(await api<Snapshot>());
                })
              }
            >
              Approve and run
            </button>
            <button
              className="secondary"
              disabled={!!busy}
              onClick={() =>
                runTask("Cancelling preview", async () => {
                  try {
                    await api("cancel-run", { id: preview.id });
                  } finally {
                    setPreview(undefined);
                  }
                })
              }
            >
              Cancel preview
            </button>
          </div>
        </section>
      )}

      {show("history", "execution", "self-healing", "approvals", "analytics", "presentation") && (
        <section className="space-y-4" aria-labelledby="run-history">
          <div className="flex items-center justify-between">
            <h2 id="run-history">Execution and recovery history</h2>
            <span className="text-xs font-medium tabular-nums text-[#86868b]">{runs.length} runs</span>
          </div>
          {liveEvents.length > 0 && show("execution", "presentation") && (
            <div className="panel !p-4 space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">Real-time execution events</p>
              <ol className="max-h-32 overflow-auto space-y-1 font-mono text-xs text-[#515154]">
                {liveEvents.slice(0, 8).map((ev) => (
                  <li key={ev.id}>
                    #{ev.seq} [{ev.type}] {ev.message}
                  </li>
                ))}
              </ol>
            </div>
          )}
          {!runs.length && (
            <div className="panel text-center text-sm text-[#86868b]">
              No runs yet. Load a workflow and review submissions to start an automated batch.
            </div>
          )}
          {runs.map((entry, index) => (
            <div key={entry.id} className="space-y-2">
              <RunDetails
                run={entry}
                expanded={index < 2 || entry.status === "paused"}
                busy={!!busy || active}
                dispatch={(operation, payload) =>
                  runTask("Updating run", async () => {
                    await api(operation, payload);
                    setSnapshot(await api<Snapshot>());
                  })
                }
              />
              {entry.status === "completed" && (
                <div className="flex flex-wrap items-center justify-end gap-2 px-1">
                  <button
                    type="button"
                    className="secondary !py-1.5 !text-xs"
                    disabled={locked}
                    onClick={() => {
                      setChronosModalWorkflowId(entry.workflowId);
                      setChronosName(`${entry.title} · Future Automation`);
                      setChronosFolder(`${entry.portal}-watch`);
                      setChronosApproved(false);
                    }}
                  >
                    Enable Future Automation
                  </button>
                  <a className="text-xs underline text-[#515154]" href={`/api/intentos/reports?id=${entry.id}&format=csv`} download>
                    Report CSV
                  </a>
                </div>
              )}
            </div>
          ))}
          {chronosModalWorkflowId && (
            <div className="panel border-[#0071e3]/30 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3>Configure Future Automation</h3>
                <button type="button" className="secondary !py-1 !text-xs" onClick={() => setChronosModalWorkflowId("")}>
                  Close
                </button>
              </div>
              <p className="text-xs text-[#515154]">
                Reuses saved workflow, approved profile, column mappings, recovery memory, and existing receipts.
              </p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                <div>
                  <label htmlFor="dash-chronos-name">Name</label>
                  <input id="dash-chronos-name" className="mt-1 w-full" value={chronosName} onChange={(e) => setChronosName(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="dash-chronos-mode">Mode</label>
                  <select id="dash-chronos-mode" className="mt-1 w-full" value={chronosMode} onChange={(e) => setChronosMode(e.target.value as typeof chronosMode)}>
                    <option value="manual">Manual trigger</option>
                    <option value="once">Scheduled date &amp; time</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="interval">Interval</option>
                    <option value="dataset_watch">New dataset in folder</option>
                    <option value="workflow_chain">Workflow completion</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="dash-chronos-tz">Timezone</label>
                  <input id="dash-chronos-tz" className="mt-1 w-full" value={chronosTz} onChange={(e) => setChronosTz(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="dash-chronos-policy">Operation policy</label>
                  <select id="dash-chronos-policy" className="mt-1 w-full" value={chronosPolicy} onChange={(e) => setChronosPolicy(e.target.value as typeof chronosPolicy)}>
                    <option value="create_only">Create only (skip duplicates)</option>
                    <option value="create_and_update">Create &amp; update changed</option>
                  </select>
                </div>
                {chronosMode === "dataset_watch" && (
                  <div>
                    <label htmlFor="dash-chronos-folder">Watch folder</label>
                    <input id="dash-chronos-folder" className="mt-1 w-full" value={chronosFolder} onChange={(e) => setChronosFolder(e.target.value)} />
                  </div>
                )}
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#1d1d1f]">
                <input type="checkbox" checked={chronosApproved} onChange={(e) => setChronosApproved(e.target.checked)} />
                Approve bounded future execution using existing validated workflow &amp; portal profile.
              </label>
              <button
                type="button"
                disabled={!chronosName.trim() || !chronosApproved || !!busy}
                onClick={() =>
                  runTask("Saving Future Automation", async () => {
                    await api("enable-future-automation", {
                      workflowId: chronosModalWorkflowId,
                      name: chronosName.trim(),
                      mode: chronosMode,
                      timezone: chronosTz,
                      ...(chronosMode === "dataset_watch" ? { watchFolder: chronosFolder } : {}),
                      ...(csv?.id ? { datasetId: csv.id } : {}),
                      operationPolicy: chronosPolicy,
                      approved: true,
                    });
                    setChronosModalWorkflowId("");
                    setMessage("Future Automation enabled. Open Automations to monitor, run, or edit schedules.");
                  })
                }
              >
                Confirm Future Automation
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
