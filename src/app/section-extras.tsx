"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Recording, Workflow } from "@/lib/workflow";
import type { RunView } from "@/lib/run-model";

interface State { recordings: Recording[]; workflows: Workflow[]; runs: RunView[]; nebius: { configured: boolean; model: string } }
export function SectionExtras({ section }: { section: string }) {
  const [data, setData] = useState<State>();
  const [error, setError] = useState("");
  const [quality, setQuality] = useState("balanced");
  const [appearance, setAppearance] = useState("dark");
  useEffect(() => {
    const controller = new AbortController();
    try { setQuality(localStorage.getItem("intentos-quality") || "balanced"); setAppearance(localStorage.getItem("intentos-appearance") || "dark"); } catch {}
    if (["demos","docs","settings"].includes(section)) return () => controller.abort();
    const refresh = () => fetch("/api/intentos", { signal: controller.signal, cache: "no-store" }).then(async (r) => { if (!r.ok) throw Error("Local workspace is unavailable"); setData(await r.json()); }).catch((e) => { if (!controller.signal.aborted) setError(e.message); });
    void refresh();
    const timer = section === "presentation" ? window.setInterval(refresh, 1200) : undefined;
    return () => { controller.abort(); if (timer) window.clearInterval(timer); };
  }, [section]);
  if (section === "demos") return <div className="portal-choices"><Link href="/demo/students"><span>01 / UNIVERSITY</span><strong>Student registration</strong><small>Open portal ↗</small></Link><Link href="/demo/inventory"><span>02 / OPERATIONS</span><strong>Inventory management</strong><small>Open portal ↗</small></Link><p>Change a portal layout after creating a workflow to exercise selector recovery. <Link href="/samples/students.csv">Student CSV</Link> · <Link href="/samples/inventory.csv">Inventory CSV</Link></p></div>;
  if (section === "docs") return <div className="field-notes"><article><h2>01. Observe</h2><p>Install the unpacked extension from the local extension folder at chrome://extensions. Open either portal, start recording, complete one synthetic form and export JSON.</p></article><article><h2>02. Understand</h2><p>Import JSON in the <Link href="/recorder">Observation Lab</Link>. Load a matching CSV and generate a Nebius workflow in the <Link href="/intelligence">Reasoning Chamber</Link>. Review the field bindings.</p></article><article><h2>03. Execute</h2><p>Inspect every normalized row in the <Link href="/execution">Execution Center</Link> and grant approval. The browser runner verifies persisted receipt IDs and skips duplicate identities.</p></article><article><h2>04. Adapt</h2><p>Change IDs and labels in a demo portal. If the model cannot validate a replacement within two attempts, use <Link href="/approvals">Human Intervention</Link>.</p></article><article><h2>Security and scope</h2><p>IntentOS operates on local demo sites with synthetic values. Credentials remain server side. See the repository security, deployment and jury guides for detailed limits.</p></article></div>;
  if (section === "settings") return <div className="preference-panel">
    <h2>Appearance</h2><p>Choose the workspace surface. The Website retains its cinematic palette.</p>
    <div role="group" aria-label="Appearance">{["dark","light","system"].map((mode) => <button key={mode} aria-pressed={appearance === mode} onClick={() => { localStorage.setItem("intentos-appearance", mode); setAppearance(mode); document.documentElement.dataset.appearance = mode; }}>{mode}</button>)}</div>
    <h2>Rendering quality</h2><p>Preferences are stored in this browser. The automation engine is unaffected.</p>
    <div role="group" aria-label="Rendering quality">{["ultra","balanced","lightweight"].map((mode) => <button key={mode} aria-pressed={quality === mode} onClick={() => { localStorage.setItem("intentos-quality", mode); setQuality(mode); }}>{mode}</button>)}</div>
    <p>Reduced motion follows your operating system preference. Choose lightweight to disable WebGL on the next page load.</p>
  </div>;
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading local workspace…</p>;
  if (section === "recorder") return <div className="detail-ledger"><h2>Recorded actions</h2>{data.recordings.length ? data.recordings.map((r) => <details key={r.id}><summary>{new Date(r.createdAt).toLocaleString()} · {r.actions.length} actions</summary><ol>{r.actions.map((a,i)=><li key={i}>{String(i+1).padStart(2,"0")} / {a.action} {"target" in a ? `${a.target.name} · #${a.target.id}` : "path" in a ? a.path : ""}</li>)}</ol></details>) : <p>Import an extension export above to inspect its action order.</p>}</div>;
  if (section === "analytics") return <div className="metric-ledger"><p>Current local store</p><strong>{data.runs.reduce((n,r)=>n+r.verified,0)} <span>verified submissions</span></strong><strong>{data.runs.reduce((n,r)=>n+r.skipped,0)} <span>duplicate rows skipped</span></strong><strong>{data.runs.reduce((n,r)=>n+r.recoveries.filter(x=>x.result==="repaired").length,0)} <span>validated repairs</span></strong><p>Historical controlled prototype · 40 distinct receipts, 11 repaired controls and 20 skipped duplicate rows on 11 December 2026.</p></div>;
  if (section === "system") return <div className="detail-ledger"><h2>Local runtime</h2><p>Provider configuration · {data.nebius.configured ? "key configured" : "key unavailable"}</p><p>Selected model · {data.nebius.model}</p><p>Saved workflows · {data.workflows.length}</p><p>Stored runs · {data.runs.length}</p><p>Automation restricted to the configured loopback origin and the two demo portals.</p></div>;
  if (section === "presentation") return <div className="presentation-status" aria-live="polite"><p>LIVE LOCAL WORKSPACE</p><strong>{data.runs[0]?.status ?? "Ready"}</strong><span>{data.runs[0]?.verified ?? 0} verified · {data.runs[0]?.skipped ?? 0} skipped · {data.runs[0]?.failed ?? 0} failed</span><Link href="/execution">Open execution controls ↗</Link></div>;
  if (section === "dashboard") return <div className="metric-ledger"><p>Workspace snapshot</p><strong>{data.recordings.length} <span>recordings</span></strong><strong>{data.workflows.length} <span>workflows</span></strong><strong>{data.runs.filter(r=>r.status==="paused").length} <span>awaiting intervention</span></strong></div>;
  if (section === "workflows") return <div className="detail-ledger"><h2>Saved workflows</h2>{data.workflows.map((w) => <details key={w.id}><summary>{w.title} · {w.source}</summary><p>{w.intent}</p><ol>{w.steps.map((step,i)=><li key={i}>{step.action} {"target" in step ? step.target.name : ""}</li>)}</ol></details>)}{!data.workflows.length && <p>Generate a workflow from a recording or load a local template above.</p>}</div>;
  if (section === "self-healing") return <div className="detail-ledger"><h2>Recovery decisions</h2>{data.runs.flatMap(r=>r.recoveries.map((e,i)=><p key={r.id+i}>{r.portal} / {e.target} / {e.result} / attempt {e.attempt} {e.replacement && `/ #${e.replacement}`}</p>))}{!data.runs.some(r=>r.recoveries.length) && <p>No recovery decisions have been recorded in this local workspace.</p>}</div>;
  if (section === "approvals") return <div className="detail-ledger"><h2>Pending decisions</h2><p>{data.runs.filter(r=>r.status==="paused").length} paused runs. Inspect a paused run above to select a validated replacement and approve resuming.</p></div>;
  return null;
}
