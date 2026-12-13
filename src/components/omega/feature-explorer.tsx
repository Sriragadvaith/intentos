"use client";

import { useEffect, useState } from "react";
import type { RunView } from "@/lib/run-model";

type Feature = "prompt" | "execution" | "healing" | "docs";
const scenes: Record<Feature, { title: string; input: string; stages: string[]; output: string; note: string }> = {
  prompt: { title: "Intent recognition", input: "Analyze inventory and identify low-stock products.", stages: ["Observe command", "Identify intent", "Extract parameters", "Structure request"], output: "Illustrative request · inventory analysis", note: "Concept illustration. Inventory analysis is shown as an example. The operational prompt below plans supported local form workflows." },
  execution: { title: "Workflow execution", input: "Approved workflow + mapped CSV rows", stages: ["Approval", "Navigate", "Fill controls", "Submit", "Verify receipt"], output: "Each completed row requires a persisted receipt.", note: "This diagram describes the supported local Playwright runner." },
  healing: { title: "Selector recovery", input: "Recorded selector no longer matches", stages: ["Detect mismatch", "Inspect safe controls", "Ask Nebius", "Validate element", "Resume or pause"], output: "Two attempts maximum before human intervention.", note: "The animated fault is illustrative. Live decisions appear below in run history." },
  docs: { title: "Knowledge terminal", input: "Choose an architecture topic", stages: ["Record", "Generate", "Map", "Approve", "Execute", "Verify"], output: "The documentation remains readable below.", note: "Architecture diagram based on the current local implementation." },
};

export function FeatureExplorer({ initial = "execution", live = false }: { initial?: Feature; live?: boolean }) {
  const [feature, setFeature] = useState<Feature>(initial);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [runs, setRuns] = useState<RunView[]>([]);
  const scene = scenes[feature];
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setStep((value) => value >= scene.stages.length - 1 ? 0 : value + 1), 1150);
    return () => window.clearInterval(timer);
  }, [playing, scene.stages.length]);
  useEffect(() => {
    if (!live) return;
    let alive = true;
    const refresh = async () => { try { const response = await fetch("/api/intentos", { cache: "no-store" }); if (response.ok && alive) setRuns((await response.json()).runs); } catch {} };
    void refresh();
    const timer = window.setInterval(refresh, 1800);
    return () => { alive = false; window.clearInterval(timer); };
  }, [live]);
  const latest = runs[0];
  return <section className="feature-explorer" aria-label="Interactive feature explanation">
    <div className="feature-heading"><p>OMEGA / FEATURE EXPLORER</p><h2>{scene.title}</h2><span>{live && latest ? `Live run · ${latest.status}` : "Illustrative sequence"}</span></div>
    <div className="feature-stage">
      <nav aria-label="Feature scenes">{(Object.keys(scenes) as Feature[]).map((key) => <button key={key} aria-current={feature === key ? "page" : undefined} onClick={() => { setFeature(key); setStep(0); setPlaying(false); }}>{scenes[key].title}</button>)}</nav>
      <div className={`feature-console feature-${feature}`}>
        <div className="console-bezel"><div className="console-screen">
          <div className="scanlines" aria-hidden="true" />
          <p className="console-label">INTENTOS / {feature.toUpperCase()}</p>
          <p className="console-input"><span>›</span> {scene.input}<i aria-hidden="true">▌</i></p>
          <div className="console-path" role="list" aria-label="Explanation stages">{scene.stages.map((stage, index) => <div role="listitem" key={stage} className={index === step ? "selected" : index < step ? "passed" : ""}><b>{String(index + 1).padStart(2,"0")}</b><span>{stage}</span><small>{index < step ? "✓" : index === step ? "◈" : "○"}</small></div>)}</div>
          <p className="console-output">{step === scene.stages.length - 1 ? scene.output : `Current stage · ${scene.stages[step]}`}</p>
          {live && latest && <div className="console-live">ACTUAL RUN · {latest.verified} verified · {latest.skipped} skipped · {latest.failed} failed
            <progress aria-label="Live run progress" value={latest.verified + latest.skipped + latest.failed} max={Math.max(latest.total, 1)} />
            {feature === "healing" && latest.recoveries.at(-1) && <p>Latest decision · {latest.recoveries.at(-1)?.result} · {latest.recoveries.at(-1)?.target}</p>}
          </div>}
        </div></div>
        <div className="console-hardware"><span>INTENT CORE / VISUALIZATION</span><span>◉ &nbsp; ◯ &nbsp; ◯</span></div>
      </div>
    </div>
    <div className="feature-controls"><p>{scene.note}</p><div><button onClick={() => setPlaying(!playing)}>{playing ? "Pause" : "Play"}</button><button onClick={() => { setPlaying(false); setStep(0); }}>Replay</button><button onClick={() => { setPlaying(false); setStep(Math.max(0,step - 1)); }} aria-label="Previous stage">←</button><button onClick={() => { setPlaying(false); setStep(Math.min(scene.stages.length - 1,step + 1)); }} aria-label="Next stage">→</button></div></div>
  </section>;
}
