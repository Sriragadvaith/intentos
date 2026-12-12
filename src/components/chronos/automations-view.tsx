"use client";

import Link from "next/link";
import { useEffect, useState, type ChangeEvent } from "react";
import type { AutomationMode, AutomationRecord, DatasetMode, OperationPolicy } from "@/lib/chronos";
import type { WatchedFileRecord } from "@/lib/folder-watcher";
import type { AutomationNotification, AutomationReport } from "@/lib/reports";
import type { RunView } from "@/lib/run-model";
import type { Workflow } from "@/lib/workflow";
import { IntentCore } from "../../app/intent-core";

interface ChronosSnapshot {
  workflows: Workflow[];
  runs: RunView[];
  datasets?: Array<{ id: string; filename: string; format: string; rowCount: number }>;
  recoveryMemory?: Array<{ id: string; portal: string; reuseCount: number }>;
  automations?: AutomationRecord[];
  automationReports?: AutomationReport[];
  automationNotifications?: AutomationNotification[];
  watchedFiles?: WatchedFileRecord[];
  workerArchitecture?: {
    localWorker: { mode: string; activeInFlightAutomations: number; schedulerIntervalMs: number; timezoneDefault: string; requiresActiveServer: boolean };
    cloudRunnerArchitecture: { publicCloudExecutionEnabled: boolean; separatedPlaywrightWorkerReady: boolean; unauthenticatedLocalApiPubliclyExposed: boolean; requiredBeforeCloudEnablement: string[] };
  };
}

async function apiPost<T>(operation: string, payload: object = {}): Promise<T> {
  const res = await fetch("/api/intentos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ operation, ...payload }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || "Request failed.");
  return body;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function ChronosAutomationsView() {
  const [data, setData] = useState<ChronosSnapshot>();
  const [filter, setFilter] = useState<"all" | "active" | "scheduled" | "completed" | "paused">("all");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  // Creation state
  const [workflowId, setWorkflowId] = useState("");
  const [datasetId, setDatasetId] = useState("");
  const [name, setName] = useState("");
  const [mode, setMode] = useState<AutomationMode>("daily");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [intervalMinutes, setIntervalMinutes] = useState("15");
  const [runAt, setRunAt] = useState("");
  const [watchFolder, setWatchFolder] = useState("default");
  const [triggerWorkflowId, setTriggerWorkflowId] = useState("");
  const [datasetMode, setDatasetMode] = useState<DatasetMode>("append");
  const [operationPolicy, setOperationPolicy] = useState<OperationPolicy>("create_only");
  const [maxRecordsPerRun, setMaxRecordsPerRun] = useState("50");
  const [expiresInHours, setExpiresInHours] = useState("168");
  const [emailNotifyTo, setEmailNotifyTo] = useState("");
  const [approved, setApproved] = useState(false);

  // Edit state
  const [editingId, setEditingId] = useState("");
  const [editMode, setEditMode] = useState<AutomationMode>("daily");
  const [editInterval, setEditInterval] = useState("15");
  const [editTz, setEditTz] = useState("Asia/Kolkata");
  const [editPolicy, setEditPolicy] = useState<OperationPolicy>("create_only");
  const [editRenew, setEditRenew] = useState(false);

  // Results drawer
  const [selectedAutoResults, setSelectedAutoResults] = useState<string>("");

  const refresh = async () => {
    const res = await fetch("/api/intentos", { cache: "no-store" });
    if (!res.ok) throw new Error("Unable to load local workspace.");
    setData(await res.json());
  };

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetch("/api/intentos", { cache: "no-store" });
        if (!cancelled && res.ok) setData(await res.json());
      } catch {
        /* Handled gracefully on user action. */
      }
    };
    void poll();
    const timer = window.setInterval(poll, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  async function runAction(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setError("");
    setNotice("");
    try {
      await fn();
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy("");
    }
  }

  const automations = data?.automations ?? [];
  const reports = data?.automationReports ?? [];
  const notifications = data?.automationNotifications ?? [];
  const watchedFiles = data?.watchedFiles ?? [];
  const workflows = data?.workflows ?? [];
  const datasets = data?.datasets ?? [];

  const filteredAutomations = automations.filter((a) => {
    if (filter === "all") return true;
    if (filter === "scheduled") return a.status === "active" && Boolean(a.nextRunAt);
    return a.status === filter;
  });

  const activeCount = automations.filter((a) => a.status === "active").length;
  const scheduledCount = automations.filter((a) => a.status === "active" && a.nextRunAt).length;
  const completedCount = automations.filter((a) => a.status === "completed").length;
  const pausedCount = automations.filter((a) => a.status === "paused" || a.status === "expired").length;
  const totalVerified = automations.reduce((n, a) => n + a.totalVerified, 0);
  const totalFailed = automations.reduce((n, a) => n + a.totalFailed, 0);
  const totalSkipped = automations.reduce((n, a) => n + a.totalSkipped, 0);
  const totalHealed = automations.reduce((n, a) => n + a.totalHealed, 0);
  const successRate =
    totalVerified + totalFailed > 0 ? Math.round((totalVerified / (totalVerified + totalFailed)) * 100) : 100;

  async function dropWatchFile(e: ChangeEvent<HTMLInputElement>, targetFolder: string, autoId?: string) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await runAction(`Adding ${file.name} to watch folder`, async () => {
      const lower = file.name.toLowerCase();
      if (lower.endsWith(".xlsx")) {
        const base64 = arrayBufferToBase64(await file.arrayBuffer());
        await apiPost("add-watch-file", { folderName: targetFolder, filename: file.name, base64 });
      } else {
        const csv = await file.text();
        await apiPost("add-watch-file", { folderName: targetFolder, filename: file.name, csv });
      }
      if (autoId) {
        const scan = await apiPost<{ detectedDatasets: Array<{ filename: string }>; quarantinedFiles: Array<{ filename: string; reason: string }> }>(
          "scan-watch-folder",
          { automationId: autoId },
        );
        setNotice(
          scan.quarantinedFiles.length
            ? `Quarantined ${scan.quarantinedFiles[0].filename}: ${scan.quarantinedFiles[0].reason}`
            : `Detected ${scan.detectedDatasets.length} new dataset(s) in folder "${targetFolder}".`,
        );
      } else {
        setNotice(`Saved "${file.name}" into authorized folder "${targetFolder}".`);
      }
    });
  }

  return (
    <div className="min-w-0 space-y-8 [overflow-wrap:anywhere]">
      {/* Live Persistent Metrics Header */}
      <section className="rounded-3xl border border-white/10 bg-[#0C1014] p-7 text-[#F4F6F8] shadow-2xl">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="space-y-2">
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#D4FF00]">
              PROJECT CHRONOS · PERSISTENT AUTONOMOUS ENGINE
            </p>
            <h2 className="text-2xl font-semibold text-[#F4F6F8]">
              Record once. Remember permanently. Execute when needed.
            </h2>
            <p className="max-w-2xl text-sm text-[#9299A3]">
              Every metric below reflects durable SQLite automation state, receipt deduplication, folder monitoring, and validated recovery decisions.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <IntentCore state={activeCount > 0 ? "running" : pausedCount > 0 ? "paused" : "idle"} className="workspace-core" />
            <button
              type="button"
              disabled={!!busy}
              onClick={() =>
                void runAction("Running due schedules & folder watchers", async () => {
                  const res = await apiPost<{ triggered: number; paused: number; detectedFiles: number; quarantinedFiles: number }>("tick-chronos");
                  setNotice(
                    `Chronos tick: ${res.triggered} triggered, ${res.detectedFiles} file(s) detected, ${res.quarantinedFiles} quarantined, ${res.paused} paused.`,
                  );
                })
              }
            >
              Tick scheduler &amp; watchers now
            </button>
          </div>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ["Active", String(activeCount)],
            ["Scheduled", String(scheduledCount)],
            ["Completed", String(completedCount)],
            ["Paused / Expired", String(pausedCount)],
            ["Verified / Rate", `${totalVerified} (${successRate}%)`],
            ["Duplicates / Healed", `${totalSkipped} / ${totalHealed}`],
          ].map(([label, val]) => (
            <div key={label} className="rounded-2xl border border-white/10 bg-[#1C2228]/70 px-4 py-3">
              <span className="block font-mono text-[10px] uppercase tracking-wider text-[#9299A3]">{label}</span>
              <strong className="mt-1 block text-xl font-semibold text-[#F4F6F8]">{val}</strong>
            </div>
          ))}
        </div>
      </section>

      {busy && (
        <p role="status" className="rounded-2xl border border-[#D4FF00]/40 bg-[#0C1014] px-4 py-3 text-sm font-medium text-[#D4FF00]">
          {busy}…
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900">
          {error}
        </p>
      )}

      {/* Enable Future Automation Form */}
      <section className="panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2>Enable Future Automation</h2>
            <p className="text-xs text-[#515154]">
              Reuse a saved workflow, approved website profile, mappings, and recovery memory for recurring, scheduled, folder-triggered, or chained execution.
            </p>
          </div>
          <span className="pill-badge">Timezone default: Asia/Kolkata</span>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="chronos-wf">Approved workflow</label>
            <select id="chronos-wf" className="mt-1 w-full" value={workflowId} onChange={(e) => setWorkflowId(e.target.value)}>
              <option value="">Choose saved workflow</option>
              {workflows.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.title} ({w.portal})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="chronos-name">Automation name</label>
            <input
              id="chronos-name"
              className="mt-1 w-full"
              placeholder="e.g. Nightly Pharmacy Stock Sync"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="chronos-mode">Execution mode</label>
            <select id="chronos-mode" className="mt-1 w-full" value={mode} onChange={(e) => setMode(e.target.value as AutomationMode)}>
              <option value="manual">Manual trigger only</option>
              <option value="once">Specified future date &amp; time</option>
              <option value="daily">Recurring · Every day</option>
              <option value="weekly">Recurring · Every week</option>
              <option value="monthly">Recurring · Every month</option>
              <option value="interval">Custom interval (minutes)</option>
              <option value="dataset_watch">New dataset detected in folder</option>
              <option value="workflow_chain">When upstream workflow completes</option>
            </select>
          </div>
          <div>
            <label htmlFor="chronos-tz">Timezone</label>
            <input id="chronos-tz" className="mt-1 w-full" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
          </div>
          {(mode === "interval" || mode === "once") && (
            <div>
              <label htmlFor="chronos-timing">{mode === "once" ? "Future run timestamp (ISO / optional)" : "Interval minutes"}</label>
              {mode === "once" ? (
                <input
                  id="chronos-timing"
                  className="mt-1 w-full"
                  type="datetime-local"
                  value={runAt}
                  onChange={(e) => setRunAt(e.target.value)}
                />
              ) : (
                <input
                  id="chronos-timing"
                  className="mt-1 w-full"
                  type="number"
                  step="0.05"
                  min="0.05"
                  value={intervalMinutes}
                  onChange={(e) => setIntervalMinutes(e.target.value)}
                />
              )}
            </div>
          )}
          {mode === "dataset_watch" && (
            <div>
              <label htmlFor="chronos-folder">Authorized watch folder name</label>
              <input id="chronos-folder" className="mt-1 w-full" value={watchFolder} onChange={(e) => setWatchFolder(e.target.value)} />
            </div>
          )}
          {mode === "workflow_chain" && (
            <div>
              <label htmlFor="chronos-chain">Upstream completed workflow</label>
              <select id="chronos-chain" className="mt-1 w-full" value={triggerWorkflowId} onChange={(e) => setTriggerWorkflowId(e.target.value)}>
                <option value="">Choose upstream workflow</option>
                {workflows.map((w) => (
                  <option key={w.id} value={w.id}>{w.title}</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="chronos-ds">Linked dataset (optional)</label>
            <select id="chronos-ds" className="mt-1 w-full" value={datasetId} onChange={(e) => setDatasetId(e.target.value)}>
              <option value="">Use workflow / watched datasets</option>
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.filename} ({d.rowCount} rows)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="chronos-policy">Incremental operation policy</label>
            <select id="chronos-policy" className="mt-1 w-full" value={operationPolicy} onChange={(e) => setOperationPolicy(e.target.value as OperationPolicy)}>
              <option value="create_only">Create new only (skip duplicates, flag conflicts)</option>
              <option value="create_and_update">Create new &amp; update changed records</option>
            </select>
          </div>
          <div>
            <label htmlFor="chronos-dsmode">Dataset replacement mode</label>
            <select id="chronos-dsmode" className="mt-1 w-full" value={datasetMode} onChange={(e) => setDatasetMode(e.target.value as DatasetMode)}>
              <option value="append">Append new datasets safely</option>
              <option value="replace">Replace active linked dataset</option>
            </select>
          </div>
          <div>
            <label htmlFor="chronos-maxrec">Max records per execution</label>
            <input id="chronos-maxrec" className="mt-1 w-full" type="number" min="1" max="250" value={maxRecordsPerRun} onChange={(e) => setMaxRecordsPerRun(e.target.value)} />
          </div>
          <div>
            <label htmlFor="chronos-exp">Approval window (hours)</label>
            <input id="chronos-exp" className="mt-1 w-full" type="number" step="0.1" min="0.02" value={expiresInHours} onChange={(e) => setExpiresInHours(e.target.value)} />
          </div>
          <div>
            <label htmlFor="chronos-email">Notification email (optional config)</label>
            <input id="chronos-email" className="mt-1 w-full" type="email" placeholder="ops@example.test" value={emailNotifyTo} onChange={(e) => setEmailNotifyTo(e.target.value)} />
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-black/[0.08] bg-[#f5f5f7] px-4 py-3 text-xs font-medium text-[#1d1d1f]">
          <input type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} />
          I approve bounded autonomous reuse of this validated workflow, website profile, and operation policy.
        </label>

        <button
          type="button"
          disabled={!workflowId || !name.trim() || !approved || !!busy}
          onClick={() =>
            void runAction("Enabling Future Automation", async () => {
              await apiPost("enable-future-automation", {
                workflowId,
                name: name.trim(),
                mode,
                timezone,
                ...(mode === "interval" ? { intervalMinutes: Number(intervalMinutes) || 15 } : {}),
                ...(mode === "once" && runAt ? { runAt: new Date(runAt).toISOString() } : {}),
                ...(mode === "dataset_watch" ? { watchFolder: watchFolder.trim() || "default" } : {}),
                ...(mode === "workflow_chain" && triggerWorkflowId ? { triggerWorkflowId } : {}),
                ...(datasetId ? { datasetId } : {}),
                datasetMode,
                operationPolicy,
                maxRecordsPerRun: Number(maxRecordsPerRun) || 50,
                expiresInHours: Number(expiresInHours) || 168,
                ...(emailNotifyTo.trim() ? { emailNotifyTo: emailNotifyTo.trim() } : {}),
                approved: true,
              });
              setName("");
              setApproved(false);
              setNotice("Future Automation enabled and persisted in SQLite.");
            })
          }
        >
          Enable Future Automation
        </button>
      </section>

      {/* Saved Automations Console */}
      <section className="panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2>Configured automations ({filteredAutomations.length})</h2>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter automations">
            {(["all", "active", "scheduled", "completed", "paused"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                aria-pressed={filter === tab}
                className={`!py-1 !px-3 !text-xs capitalize ${filter === tab ? "" : "secondary"}`}
                onClick={() => setFilter(tab)}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {!filteredAutomations.length && (
          <p className="text-sm text-[#515154]">No automations match this filter yet. Complete a run in Command Center or create one above.</p>
        )}

        <div className="space-y-3">
          {filteredAutomations.map((auto) => {
            const isEditing = editingId === auto.id;
            const autoReports = reports.filter((r) => r.automationId === auto.id);
            return (
              <article key={auto.id} className="min-w-0 rounded-2xl border border-black/10 bg-[#f5f5f7]/70 p-4 space-y-3">
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-[#1d1d1f]">{auto.name}</h3>
                      <span className="pill-badge !text-[11px] uppercase">{auto.status}</span>
                      <span className="pill-badge !text-[11px]">{auto.mode} · {auto.timezone}</span>
                      <span className="pill-badge !text-[11px]">{auto.operationPolicy}</span>
                    </div>
                    <p className="mt-1 text-xs text-[#515154]">
                      Portal: <strong>{auto.portal}</strong> · Runs {auto.runsCompleted}/{auto.maxRuns} · Verified {auto.totalVerified} · Skipped duplicates {auto.totalSkipped} · Healed {auto.totalHealed}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-[#515154]">
                      Next: {auto.nextRunAt ? new Date(auto.nextRunAt).toLocaleString("en-IN", { timeZone: auto.timezone }) : "Event / manual"} · Approval expires: {new Date(auto.approvedScope.expiresAt).toLocaleString("en-IN", { timeZone: auto.timezone })}
                      {auto.watchFolder ? ` · Watch folder: watch/${auto.watchFolder}` : ""}
                    </p>
                    {auto.lastError && <p className="mt-1 text-xs font-medium text-red-700">Paused reason: {auto.lastError}</p>}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      className="!py-1 !px-3 !text-xs"
                      disabled={!!busy || auto.status === "cancelled"}
                      onClick={() =>
                        void runAction(`Running "${auto.name}"`, async () => {
                          await apiPost("automation-action", { id: auto.id, action: "run-now" });
                          setNotice(`Execution started for "${auto.name}".`);
                        })
                      }
                    >
                      Run now
                    </button>
                    {auto.status === "active" ? (
                      <>
                        <button
                          type="button"
                          className="secondary !py-1 !px-3 !text-xs"
                          disabled={!!busy}
                          onClick={() => void runAction("Pausing", async () => { await apiPost("automation-action", { id: auto.id, action: "pause" }); })}
                        >
                          Pause
                        </button>
                        <button
                          type="button"
                          className="secondary !py-1 !px-3 !text-xs"
                          disabled={!!busy}
                          onClick={() => void runAction("Disabling", async () => { await apiPost("automation-action", { id: auto.id, action: "disable" }); })}
                        >
                          Disable
                        </button>
                      </>
                    ) : (
                      auto.status !== "cancelled" && (
                        <button
                          type="button"
                          className="secondary !py-1 !px-3 !text-xs"
                          disabled={!!busy}
                          onClick={() =>
                            void runAction("Resuming / Enabling", async () => {
                              await apiPost("automation-action", { id: auto.id, action: auto.status === "paused" ? "resume" : "enable" });
                            })
                          }
                        >
                          {auto.status === "paused" ? "Resume" : "Enable"}
                        </button>
                      )
                    )}
                    <button
                      type="button"
                      className="secondary !py-1 !px-3 !text-xs"
                      onClick={() => {
                        if (isEditing) setEditingId("");
                        else {
                          setEditingId(auto.id);
                          setEditMode(auto.mode);
                          setEditInterval(String(auto.intervalMinutes ?? 15));
                          setEditTz(auto.timezone);
                          setEditPolicy(auto.operationPolicy);
                          setEditRenew(false);
                        }
                      }}
                    >
                      {isEditing ? "Close edit" : "Edit"}
                    </button>
                    <button
                      type="button"
                      className="secondary !py-1 !px-3 !text-xs"
                      disabled={!!busy || auto.status === "cancelled"}
                      onClick={() => void runAction("Cancelling", async () => { await apiPost("automation-action", { id: auto.id, action: "cancel" }); })}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="secondary !py-1 !px-3 !text-xs"
                      onClick={() => setSelectedAutoResults(selectedAutoResults === auto.id ? "" : auto.id)}
                    >
                      View results ({autoReports.length})
                    </button>
                  </div>
                </div>

                {auto.watchFolder && (
                  <div className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl border border-black/[0.08] bg-white px-3 py-2 text-xs">
                    <span className="font-medium text-[#1d1d1f]">Authorized folder drop (`watch/{auto.watchFolder}`):</span>
                    <input
                      aria-label={`Drop dataset into ${auto.name}`}
                      className="w-full min-w-0 max-w-full sm:w-auto"
                      type="file"
                      accept=".csv,.xlsx,.json"
                      onChange={(e) => void dropWatchFile(e, auto.watchFolder!, auto.id)}
                    />
                    <button
                      type="button"
                      className="secondary !py-1 !px-2.5 !text-xs"
                      onClick={() =>
                        void runAction("Scanning watch folder", async () => {
                          const scan = await apiPost<{ detectedDatasets: unknown[]; quarantinedFiles: unknown[] }>("scan-watch-folder", { automationId: auto.id });
                          setNotice(`Scanned watch/${auto.watchFolder}: ${scan.detectedDatasets.length} valid, ${scan.quarantinedFiles.length} quarantined.`);
                        })
                      }
                    >
                      Scan folder now
                    </button>
                  </div>
                )}

                {isEditing && (
                  <div className="grid gap-2.5 rounded-xl border border-black/10 bg-white p-3 sm:grid-cols-4 text-xs">
                    <select aria-label="Edit mode" value={editMode} onChange={(e) => setEditMode(e.target.value as AutomationMode)}>
                      <option value="manual">Manual</option>
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="monthly">Monthly</option>
                      <option value="interval">Interval</option>
                      <option value="dataset_watch">Folder Watch</option>
                      <option value="workflow_chain">Workflow Chain</option>
                    </select>
                    <input aria-label="Edit interval minutes" type="number" step="0.05" value={editInterval} onChange={(e) => setEditInterval(e.target.value)} />
                    <input aria-label="Edit timezone" value={editTz} onChange={(e) => setEditTz(e.target.value)} />
                    <select aria-label="Edit operation policy" value={editPolicy} onChange={(e) => setEditPolicy(e.target.value as OperationPolicy)}>
                      <option value="create_only">create_only</option>
                      <option value="create_and_update">create_and_update</option>
                    </select>
                    <label className="flex items-center gap-1.5 sm:col-span-2">
                      <input type="checkbox" checked={editRenew} onChange={(e) => setEditRenew(e.target.checked)} />
                      Renew operator approval window (168h) &amp; re-sign workflow
                    </label>
                    <button
                      type="button"
                      className="!py-1.5 !text-xs sm:col-span-2"
                      onClick={() =>
                        void runAction("Saving schedule update", async () => {
                          await apiPost("update-automation", {
                            id: auto.id,
                            mode: editMode,
                            intervalMinutes: Number(editInterval) || 15,
                            timezone: editTz,
                            operationPolicy: editPolicy,
                            renewApproval: editRenew,
                          });
                          setEditingId("");
                          setNotice("Automation configuration updated.");
                        })
                      }
                    >
                      Save schedule changes
                    </button>
                  </div>
                )}

                {selectedAutoResults === auto.id && (
                  <div className="rounded-xl border border-black/10 bg-white p-3 text-xs space-y-2">
                    <p className="font-semibold text-[#1d1d1f]">Automation execution reports</p>
                    {!autoReports.length && <p className="text-[#515154]">No completed reports recorded yet for this automation.</p>}
                    {autoReports.map((rep) => (
                      <div key={rep.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-black/5 pt-2">
                        <span>
                          {new Date(rep.executionDate).toLocaleString()} · {rep.sourceDataset} · verified {rep.verifiedCount}/{rep.totalRecords} · duplicates {rep.skippedDuplicates} · healed {rep.recoveryAttempts} · {rep.durationMs} ms
                        </span>
                        <div className="flex gap-1.5">
                          <a className="underline" href={`/api/intentos/reports?id=${rep.id}&format=csv`} download>CSV</a>
                          <a className="underline" href={`/api/intentos/reports?id=${rep.id}&format=xlsx`} download>XLSX</a>
                          <a className="underline" href={`/api/intentos/reports?id=${rep.id}&format=pdf`} download>PDF</a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {/* Dataset Monitoring & Quarantine + Reports */}
      <div className="grid min-w-0 gap-6 lg:grid-cols-2">
        <section className="panel min-w-0 space-y-3">
          <h2>Dataset folder monitoring &amp; quarantine history</h2>
          <p className="text-xs text-[#515154]">
            Authorized folders validate file stability, SHA-256 deduplication, and schema compatibility before queueing execution. Malformed or unsafe files move cleanly to quarantine.
          </p>
          {!watchedFiles.length && <p className="text-xs text-[#515154]">No monitored files processed yet.</p>}
          <div className="max-h-60 min-w-0 space-y-1.5 overflow-auto text-xs font-mono">
            {watchedFiles.map((wf) => (
              <div key={wf.id} className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-black/5 bg-[#f5f5f7] px-3 py-2">
                <span className="min-w-0 flex-1 truncate">
                  [{wf.status.toUpperCase()}] {wf.filePath} · {wf.detail}
                </span>
                <span className="shrink-0 text-[10px] text-[#515154]">{wf.fileHash.slice(0, 8)}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="panel min-w-0 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2>Execution reports &amp; notifications</h2>
            {notifications.some((n) => !n.read) && (
              <button
                type="button"
                className="secondary !py-1 !px-2.5 !text-xs"
                onClick={() => void runAction("Marking notifications read", async () => { await apiPost("mark-notifications-read"); })}
              >
                Mark read
              </button>
            )}
          </div>
          {reports.slice(0, 5).map((rep) => (
            <div key={rep.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-black/5 bg-[#f5f5f7] px-3 py-2 text-xs">
              <span>
                <strong>{rep.workflowName}</strong> · {rep.verifiedCount} verified, {rep.skippedDuplicates} skipped, {rep.failedCount} failed ({rep.durationMs} ms)
              </span>
              <div className="flex gap-2 font-medium">
                <a className="underline" href={`/api/intentos/reports?id=${rep.id}&format=csv`} download>CSV</a>
                <a className="underline" href={`/api/intentos/reports?id=${rep.id}&format=xlsx`} download>XLSX</a>
                <a className="underline" href={`/api/intentos/reports?id=${rep.id}&format=pdf`} download>PDF</a>
              </div>
            </div>
          ))}
          {notifications.slice(0, 4).map((n) => (
            <p key={n.id} className={`rounded-lg px-3 py-1.5 text-xs ${n.read ? "bg-[#f5f5f7] text-[#515154]" : "bg-[#0C1014] text-[#D4FF00]"}`}>
              [{n.channel}] {n.title}: {n.body}
            </p>
          ))}
        </section>
      </div>

      {/* Long-Term Architecture & Security Boundary */}
      {data?.workerArchitecture && (
        <section className="panel space-y-2 text-xs text-[#515154]">
          <h2>Persistent Runner Architecture &amp; Cloud Readiness</h2>
          <p>
            Active runner mode: <strong>{data.workerArchitecture.localWorker.mode}</strong> (default timezone{" "}
            {data.workerArchitecture.localWorker.timezoneDefault}). Unauthenticated public cloud execution remains{" "}
            <strong>{data.workerArchitecture.cloudRunnerArchitecture.publicCloudExecutionEnabled ? "enabled" : "disabled"}</strong>;{" "}
            Playwright worker separation is prepared, and operator auth + workspace isolation are required before cloud deployment.
          </p>
          <p>
            <Link href="/dashboard" className="underline">Return to Command Center ↗</Link>
          </p>
        </section>
      )}
    </div>
  );
}
