"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { RecoveryMemoryRecord } from "@/lib/memory";
import type { WebsiteProfile } from "@/lib/profiles";
import type { RunView } from "@/lib/run-model";
import type { ScheduleRecord } from "@/lib/scheduler";
import { workflowTemplates } from "@/lib/templates";
import type { Recording, Workflow } from "@/lib/workflow";
import { IndustryCards } from "./industry-cards";
import { omegaAudio } from "@/components/omega/audio";

interface State {
  recordings: Recording[];
  workflows: Workflow[];
  runs: RunView[];
  nebius: { configured: boolean; model: string };
  datasets?: Array<{ id: string; filename: string; format: string; selectedSheet: string; rowCount: number }>;
  profiles?: WebsiteProfile[];
  recoveryMemory?: RecoveryMemoryRecord[];
  schedules?: ScheduleRecord[];
  auditEvents?: Array<{ id: string; type: string; severity: string; message: string; at: string }>;
  db?: { engine: string; schemaVersion: number; counts: Record<string, number> };
  analytics?: {
    receiptsByPortal: Record<string, number>;
    totalJobs: number;
    totalVerified: number;
    totalSkipped: number;
    totalFailed: number;
    avgDurationMs: number;
    savedRecoveryPatterns: number;
    recoveryMemoryReuses: number;
    datasetsCount: number;
  };
  orchestrator?: { lifecycle: string[]; aiMetrics: { calls: number; tokens: number; totalElapsedMs: number; maxCallsPerMinute: number } };
}

export function SectionExtras({ section }: { section: string }) {
  const [data, setData] = useState<State>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [quality, setQuality] = useState("balanced");
  const [appearance, setAppearance] = useState("dark");
  const [audioOn, setAudioOn] = useState(false);
  const [schedWorkflow, setSchedWorkflow] = useState("");
  const [schedName, setSchedName] = useState("");
  const [schedApproved, setSchedApproved] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [profileOrigin, setProfileOrigin] = useState("http://127.0.0.1:3000");
  const [profilePath, setProfilePath] = useState("/demo/facilities");
  const [profileConsent, setProfileConsent] = useState(false);

  async function postOp(operation: string, payload: object = {}) {
    setError("");
    setNotice("");
    const res = await fetch("/api/intentos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operation, ...payload }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || "Operation failed.");
    return body;
  }

  useEffect(() => {
    const controller = new AbortController();
    try {
      setQuality(localStorage.getItem("intentos-quality") || "balanced");
      setAppearance(localStorage.getItem("intentos-appearance") || "dark");
      setAudioOn(omegaAudio.syncFromStorage());
    } catch {}
    if (["demos", "docs", "settings"].includes(section)) return () => controller.abort();
    const refresh = () =>
      fetch("/api/intentos", { signal: controller.signal, cache: "no-store" })
        .then(async (r) => {
          if (!r.ok) throw Error("Local workspace is unavailable");
          setData(await r.json());
        })
        .catch((e) => {
          if (!controller.signal.aborted) setError(e.message);
        });
    void refresh();
    const timer = section === "presentation" ? window.setInterval(refresh, 1200) : undefined;
    return () => {
      controller.abort();
      if (timer) window.clearInterval(timer);
    };
  }, [section]);

  if (section === "demos") {
    return (
      <div className="space-y-6">
        <IndustryCards />
        <p className="text-xs leading-relaxed text-[#a8afb7]">
          Every industry portal runs through the same core IntentOS orchestrator, dataset mapper, and verification runner.
          Toggle Changed layout inside any portal after generating a workflow to test self-healing and recovery memory.
        </p>
      </div>
    );
  }

  if (section === "docs") {
    return (
      <div className="field-notes">
        <article>
          <h2>01. Observe</h2>
          <p>Install the unpacked Chrome MV3 extension across all seven local industry portals (E-commerce, Pharmacy, Logistics, HR, Education, Inventory, Operations). Start recording, complete one synthetic form and export JSON.</p>
        </article>
        <article>
          <h2>02. Understand</h2>
          <p>Import JSON in the <Link href="/recorder">Observation Lab</Link>. Load CSV, XLSX, or JSON in <Link href="/datasets">Dataset Manager</Link>, or plan with natural language in <Link href="/intelligence">Reasoning Chamber</Link>.</p>
        </article>
        <article>
          <h2>03. Execute</h2>
          <p>Inspect every normalized row in the <Link href="/execution">Execution Center</Link> and grant approval. The browser runner verifies persisted receipt IDs in SQLite and skips duplicate identities.</p>
        </article>
        <article>
          <h2>04. Adapt &amp; Remember</h2>
          <p>Change IDs and labels in a demo or generalized portal. Self-Healing 2.0 layers deterministic semantics, recovery memory, semantic fingerprints, and Nebius reasoning, pausing at <Link href="/approvals">Human Intervention</Link> when uncertain.</p>
        </article>
        <article>
          <h2>Security and scope</h2>
          <p>IntentOS operates on local authorized profiles with synthetic values. External automation is disabled by default, credentials remain server side, and scheduled jobs require the local runner to remain active.</p>
        </article>
      </div>
    );
  }

  if (section === "settings") {
    return (
      <div className="preference-panel">
        <h2>Appearance</h2>
        <p>Choose the workspace surface. The Website retains its cinematic palette.</p>
        <div role="group" aria-label="Appearance">
          {["dark", "light", "system"].map((mode) => (
            <button
              key={mode}
              aria-pressed={appearance === mode}
              onClick={() => {
                localStorage.setItem("intentos-appearance", mode);
                setAppearance(mode);
                document.documentElement.dataset.appearance = mode;
              }}
            >
              {mode}
            </button>
          ))}
        </div>
        <h2>Rendering quality</h2>
        <p>Preferences are stored in this browser. The automation engine is unaffected.</p>
        <div role="group" aria-label="Rendering quality">
          {["ultra", "high", "balanced", "performance", "lightweight"].map((mode) => (
            <button
              key={mode}
              aria-pressed={quality === mode}
              onClick={() => {
                localStorage.setItem("intentos-quality", mode);
                setQuality(mode);
              }}
            >
              {mode}
            </button>
          ))}
        </div>
        <h2>Optional Web Audio telemetry</h2>
        <p>Muted by default. Enable subtle synthesized feedback tones for 3D interactions.</p>
        <div role="group" aria-label="Audio preference">
          <button
            type="button"
            aria-pressed={audioOn}
            onClick={() => setAudioOn(omegaAudio.setEnabled(!audioOn))}
          >
            {audioOn ? "Sound enabled" : "Muted (default)"}
          </button>
        </div>
        <p>Reduced motion follows your operating system preference. Choose lightweight to disable WebGL on the next page load.</p>
      </div>
    );
  }

  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading local workspace…</p>;

  if (section === "recorder") {
    return (
      <div className="detail-ledger">
        <h2>Recorded actions</h2>
        {data.recordings.length ? (
          data.recordings.map((r) => (
            <details key={r.id}>
              <summary>{new Date(r.createdAt).toLocaleString()} · {r.actions.length} actions</summary>
              <ol>
                {r.actions.map((a, i) => (
                  <li key={i}>
                    {String(i + 1).padStart(2, "0")} / {a.action} {"target" in a ? `${a.target.name} · #${a.target.id}` : "path" in a ? a.path : ""}
                  </li>
                ))}
              </ol>
            </details>
          ))
        ) : (
          <p>Import an extension export above to inspect its action order.</p>
        )}
      </div>
    );
  }

  if (section === "datasets" && data.datasets?.length) {
    return (
      <div className="detail-ledger">
        <h2>Saved datasets (SQLite)</h2>
        {data.datasets.map((ds) => (
          <p key={ds.id}>{ds.filename} · {ds.format.toUpperCase()} · sheet {ds.selectedSheet} · {ds.rowCount} rows</p>
        ))}
      </div>
    );
  }

  if (section === "analytics") {
    const a = data.analytics;
    const portalBreakdown = Object.entries(a?.receiptsByPortal ?? {})
      .map(([portal, count]) => `${portal}: ${count}`)
      .join(" · ");
    return (
      <div className="metric-ledger">
        <p>Live operational analytics · SQLite schema v{data.db?.schemaVersion ?? 1}</p>
        <strong>{a?.totalVerified ?? data.runs.reduce((n, r) => n + r.verified, 0)} <span>verified submissions</span></strong>
        <strong>{a?.totalSkipped ?? data.runs.reduce((n, r) => n + r.skipped, 0)} <span>duplicate rows skipped</span></strong>
        <strong>{a?.recoveryMemoryReuses ?? 0} <span>recovery memory reuses (0 AI calls)</span></strong>
        <strong>{a?.avgDurationMs ?? 0} ms <span>average job duration ({a?.totalJobs ?? 0} jobs)</span></strong>
        <strong>{data.orchestrator?.aiMetrics.calls ?? 0} <span>AI calls ({data.orchestrator?.aiMetrics.tokens ?? 0} tokens)</span></strong>
        <p>Persisted receipts by portal: {portalBreakdown || "none yet"} · Saved datasets: {a?.datasetsCount ?? 0} · Validated recovery patterns: {a?.savedRecoveryPatterns ?? 0}</p>
      </div>
    );
  }

  if (section === "system") {
    return (
      <div className="detail-ledger space-y-3">
        <h2>Local runtime &amp; SQLite health</h2>
        <p>Provider configuration · {data.nebius.configured ? "key configured" : "key unavailable"}</p>
        <p>Selected model · {data.nebius.model}</p>
        <p>Database engine · {data.db?.engine ?? "sqlite"} (schema v{data.db?.schemaVersion ?? 1})</p>
        <p>Stored records · {data.db?.counts.receipts ?? 0} receipts · {data.db?.counts.workflows ?? 0} workflows · {data.db?.counts.workflowVersions ?? 0} revisions · {data.db?.counts.recoveryDecisions ?? 0} recovery memories</p>
        <p>Orchestrator lifecycle · {data.orchestrator?.lifecycle.join(" → ")}</p>
        <p>Website profiles · {(data.profiles ?? []).map((p) => `${p.name} (${p.origin}${p.allowedPaths[0]}, external=${p.externalEnabled})`).join(" · ")}</p>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <input aria-label="Profile name" placeholder="Profile name" value={profileName} onChange={(e) => setProfileName(e.target.value)} />
          <input aria-label="Profile origin" placeholder="http://127.0.0.1:3000" value={profileOrigin} onChange={(e) => setProfileOrigin(e.target.value)} />
          <input aria-label="Profile path" placeholder="/demo/facilities" value={profilePath} onChange={(e) => setProfilePath(e.target.value)} />
          <label className="flex items-center gap-1.5 text-xs">
            <input type="checkbox" checked={profileConsent} onChange={(e) => setProfileConsent(e.target.checked)} />
            Authorize local origin
          </label>
          <button
            type="button"
            className="secondary"
            disabled={!profileName.trim() || !profileConsent}
            onClick={() => {
              void postOp("register-profile", {
                name: profileName.trim(),
                origin: profileOrigin.trim(),
                allowedPaths: [profilePath.trim()],
                userConsent: true,
              })
                .then(async () => {
                  setProfileName("");
                  setProfileConsent(false);
                  setNotice("Registered permissioned local website profile (external sites remain disabled).");
                  setData(await fetch("/api/intentos").then((r) => r.json()));
                })
                .catch((e: Error) => setError(e.message));
            }}
          >
            Register profile
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              void postOp("backup-db")
                .then((res) => setNotice(`Created SQLite backup ${res.filename}.`))
                .catch((e: Error) => setError(e.message));
            }}
          >
            Create database backup
          </button>
        </div>
        {notice && <p role="status">{notice}</p>}
      </div>
    );
  }

  if (section === "presentation") {
    return (
      <div className="presentation-status" aria-live="polite">
        <p>LIVE LOCAL WORKSPACE</p>
        <strong>{data.runs[0]?.status ?? "Ready"}</strong>
        <span>{data.runs[0]?.verified ?? 0} verified · {data.runs[0]?.skipped ?? 0} skipped · {data.runs[0]?.failed ?? 0} failed</span>
        <Link href="/execution">Open execution controls ↗</Link>
      </div>
    );
  }

  if (section === "dashboard") {
    return (
      <div className="space-y-8">
        <div className="metric-ledger">
          <p>Workspace snapshot</p>
          <strong>{data.recordings.length} <span>recordings</span></strong>
          <strong>{data.workflows.length} <span>workflows</span></strong>
          <strong>{data.runs.filter((r) => r.status === "paused").length} <span>awaiting intervention</span></strong>
        </div>
        <div className="space-y-3">
          <p className="eyebrow">AUTHORIZED INDUSTRY PORTALS · 01 — 07</p>
          <IndustryCards compact />
        </div>
      </div>
    );
  }

  if (section === "workflows") {
    return (
      <div className="space-y-6">
        <div className="detail-ledger">
          <h2>Industry template marketplace ({workflowTemplates.length} verified templates)</h2>
          <div className="grid gap-3 pt-3 sm:grid-cols-2 lg:grid-cols-3">
            {workflowTemplates.map((tpl) => (
              <div key={tpl.id} className="rounded-lg border border-black/15 bg-white p-4">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#545d60]">{tpl.industry}</p>
                <h3 className="mt-1 text-base font-semibold text-[#191d21]">{tpl.name}</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#545d60]">{tpl.description}</p>
                <div className="mt-3 flex flex-wrap gap-2 text-xs">
                  <Link className="font-semibold text-[#191d21] underline" href={`/demo/${tpl.portal}`}>
                    Open {tpl.portal} portal ↗
                  </Link>
                  <a className="text-[#545d60] underline" href={`/samples/${tpl.portal}.xlsx`} download>
                    Sample XLSX
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="detail-ledger">
          <h2>Saved workflows</h2>
          {data.workflows.map((w) => (
            <details key={w.id}>
              <summary>{w.title} · {w.source}</summary>
              <p>{w.intent}</p>
              <ol>{w.steps.map((step, i) => <li key={i}>{step.action} {"target" in step ? step.target.name : ""}</li>)}</ol>
            </details>
          ))}
          {!data.workflows.length && <p>Generate a workflow from a recording or load a local template above.</p>}
        </div>
      </div>
    );
  }

  if (section === "execution") {
    return (
      <div className="detail-ledger space-y-3">
        <h2>Smart scheduling (requires active local runner)</h2>
        {data.workflows.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Schedule workflow" value={schedWorkflow} onChange={(e) => setSchedWorkflow(e.target.value)}>
              <option value="">Choose workflow</option>
              {data.workflows.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
            </select>
            <input aria-label="Schedule name" placeholder="Schedule label" value={schedName} onChange={(e) => setSchedName(e.target.value)} />
            <label className="flex items-center gap-1.5 text-xs">
              <input type="checkbox" checked={schedApproved} onChange={(e) => setSchedApproved(e.target.checked)} />
              Approve schedule
            </label>
            <button
              type="button"
              className="secondary"
              disabled={!schedWorkflow || !schedName.trim() || !schedApproved}
              onClick={() => {
                void postOp("create-schedule", {
                  workflowId: schedWorkflow,
                  name: schedName.trim(),
                  scheduleType: "once",
                  maxRuns: 1,
                  approved: true,
                })
                  .then(() => fetch("/api/intentos").then((r) => r.json()).then(setData))
                  .catch((e: Error) => setError(e.message));
              }}
            >
              Schedule run
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                void postOp("tick-schedules")
                  .then((res) => {
                    setNotice(`Scheduler tick: ${res.executed} executed, ${res.paused} paused.`);
                    return fetch("/api/intentos").then((r) => r.json()).then(setData);
                  })
                  .catch((e: Error) => setError(e.message));
              }}
            >
              Run due schedules now
            </button>
          </div>
        )}
        {(data.schedules ?? []).map((s) => (
          <div key={s.id} className="flex flex-wrap items-center justify-between gap-2">
            <p>
              {s.name} · {s.scheduleType} · {s.status} · runs {s.runsCompleted}/{s.maxRuns}
              {s.nextRunAt ? ` · next ${new Date(s.nextRunAt).toLocaleString()}` : ""}
            </p>
            {s.status === "active" && (
              <button
                type="button"
                className="secondary !py-1 !text-xs"
                onClick={() => {
                  void postOp("cancel-schedule", { id: s.id })
                    .then(() => fetch("/api/intentos").then((r) => r.json()).then(setData))
                    .catch((e: Error) => setError(e.message));
                }}
              >
                Cancel schedule
              </button>
            )}
          </div>
        ))}
        {notice && <p role="status">{notice}</p>}
      </div>
    );
  }

  if (section === "self-healing") {
    return (
      <div className="detail-ledger space-y-2">
        <h2>Recovery decisions</h2>
        {data.runs.flatMap((r) =>
          r.recoveries.map((e, i) => (
            <p key={r.id + i}>
              {r.portal} / {e.target} / {e.result} {e.strategy ? `(${e.strategy})` : ""} / attempt {e.attempt} {e.replacement && `/ #${e.replacement}`}
            </p>
          )),
        )}
        {!data.runs.some((r) => r.recoveries.length) && <p>No recovery decisions have been recorded in this local workspace.</p>}
        {(data.recoveryMemory?.length ?? 0) > 0 && (
          <>
            <h2>Validated recovery memory</h2>
            {data.recoveryMemory!.map((m) => (
              <p key={m.id}>{m.portal} · {m.fieldKey} ({m.originalId} → #{m.replacementId}) · {m.strategy} · reused {m.reuseCount}×</p>
            ))}
          </>
        )}
      </div>
    );
  }

  if (section === "approvals") {
    return (
      <div className="detail-ledger">
        <h2>Pending decisions</h2>
        <p>{data.runs.filter((r) => r.status === "paused").length} paused runs. Inspect a paused run above to select a validated replacement and approve resuming.</p>
      </div>
    );
  }

  return null;
}
