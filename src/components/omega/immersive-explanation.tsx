"use client";

import type { RunView } from "@/lib/run-model";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { portals, type PortalId } from "@/lib/portals";
import type { QualityTier } from "./quality";

const Scene = dynamic(() => import("./explanation-scene"), {
  ssr: false,
  loading: () => (
    <div className="omega-three-stage omega-static-scene">
      Loading architecture…
    </div>
  ),
});
const industries: PortalId[] = [
  "ecommerce",
  "pharmacy",
  "logistics",
  "hr",
  "students",
  "inventory",
  "facilities",
];
const journeys = {
  recorder: [
    "Materialize browser",
    "Activate optical capture",
    "Observe sample click",
    "Capture synthetic input",
    "Observe selection",
    "Observe navigation",
    "Extract safe metadata",
    "Assemble event timeline",
    "Finalize demonstration",
    "Export structured actions",
  ],
  workflows: [
    "Prepare architecture",
    "Load recorded actions",
    "Generate typed steps",
    "Validate workflow JSON",
    "Bind dataset columns",
    "Review intended submissions",
    "Grant one-use approval",
    "Execute sequential rows",
    "Verify persisted receipts",
    "Inspect actual run history",
  ],
  datasets: [
    "Choose CSV or XLSX",
    "Parse rows and columns",
    "Inspect column names",
    "Map typed form fields",
    "Review synthetic records",
    "Approve a separate browser run",
  ],
  demos: [
    "Select industry gateway",
    "Inspect supported fields",
    "Download synthetic dataset",
    "Open controlled portal",
    "Submit with explicit approval",
    "Verify a persisted receipt",
  ],
};
const events = [
  { action: "click", accessibleName: "Sample field", role: "textbox" },
  { action: "type", accessibleName: "Synthetic name", value: "Demo Person" },
  { action: "select", accessibleName: "Program", value: "Design" },
  { action: "navigate", path: "/demo/students" },
];
const journeyLinks = [
  ["Recorder", "recorder"],
  ["Command Prompt", "command-prompt"],
  ["Workflows", "workflows"],
  ["Execution", "execution"],
  ["Self-Healing", "self-healing"],
  ["Demo Portals", "demos"],
  ["Command Center", "dashboard"],
  ["Documentation", "docs"],
];
export function ImmersiveExplanation({
  mode,
  portal,
  run,
}: {
  run?: Pick<RunView, "status" | "skipped" | "verified" | "failed">;
  mode: keyof typeof journeys;
  portal?: PortalId;
}) {
  const [stopped, setStopped] = useState(false);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [quality, setQuality] = useState<QualityTier>("balanced");
  const [wireframe, setWireframe] = useState(false);
  const [industry, setIndustry] = useState<PortalId>(portal ?? "ecommerce");
  const stages = journeys[mode];
  const definition = portals[industry];
  useEffect(() => {
    const tier = localStorage.getItem("intentos-quality");
    if (
      tier === "performance" ||
      tier === "lightweight" ||
      tier === "high" ||
      tier === "ultra"
    )
      setQuality(tier);
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => {
      setReduced(query.matches);
      if (query.matches) setPlaying(false);
    };
    change();
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    if (!playing || reduced || !open) return;
    if (step === stages.length - 1) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setStep(step + 1), 1500);
    return () => window.clearTimeout(timer);
  }, [playing, reduced, open, step, stages.length]);
  const reset = () => {
    setStopped(false);
    setStep(0);
    setPlaying(false);
  };
  const changeStep = (value: number) => {
    setStopped(false);
    setStep(value);
    setPlaying(false);
  };
  const title =
    mode === "recorder"
      ? "Behavior capture engine"
      : mode === "workflows"
        ? "Automation architecture"
        : mode === "datasets"
          ? "From file to mapped fields"
          : "Seven connected industry worlds";
  return (
    <section
      className={`omega-explanation omega-explanation-${mode}`}
      aria-label={`${mode} cinematic demonstration`}
    >
      <div className="omega-explanation-header">
        <div>
          <p>OMEGA III / OPTIONAL EXPLANATION</p>
          <h2>{title}</h2>
        </div>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            setPlaying(false);
          }}
        >
          {open ? "Close demonstration" : "Explore demonstration"}
        </button>
      </div>
      <p className="omega-mode-notice">
        Illustrative only · synthetic examples · no recording, workflow
        execution or submission is triggered here.
      </p>
      {open && (
        <>
          {mode === "demos" && (
            <div
              className="omega-industry-selector"
              role="group"
              aria-label="Industry preview"
            >
              {industries.map((id) => (
                <button
                  type="button"
                  key={id}
                  aria-pressed={industry === id}
                  onClick={() => {
                    setIndustry(id);
                    setStep(1);
                    setPlaying(false);
                  }}
                >
                  {portals[id].industry}
                </button>
              ))}
            </div>
          )}
          {mode === "workflows" && (
            <p className="omega-run" data-state={run?.status}>
              Selected workflow ·{" "}
              {run ? (
                <>
                  Latest run {run.status} · {run.verified} verified ·{" "}
                  {run.skipped} skipped · {run.failed} failed
                </>
              ) : (
                "No run selected"
              )}
            </p>
          )}
          <div className="omega-explanation-display">
            <div className="omega-viewport">
              <Scene
                kind={
                  mode === "demos"
                    ? portal
                      ? industry
                      : step === 0
                        ? "demos"
                        : industry
                    : mode
                }
                step={step}
                playing={playing}
                reduced={reduced}
                quality={quality}
                wireframe={wireframe}
              />
              <div className="omega-telemetry" aria-hidden="true">
                {mode.toUpperCase()} // {String(step + 1).padStart(2, "0")}
                <br />[ SYNTHETIC EXPLANATION ]<br />
                {playing ? "SEQUENCE ACTIVE" : "INSPECTION / PAUSED"}
              </div>
            </div>
            <div className="omega-step-inspector">
              <p>INSPECT THE SEQUENCE</p>
              <ol>
                {stages.map((stage, index) => (
                  <li key={stage}>
                    <button
                      type="button"
                      aria-current={step === index ? "step" : undefined}
                      onClick={() => changeStep(index)}
                    >
                      <span>{String(index + 1).padStart(2, "0")}</span>
                      {stage}
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          </div>
          <p className="omega-current-step" role="status">
            {stopped && !playing ? "Sample stopped · " : ""}Illustrative step{" "}
            {step + 1}/{stages.length} · {stages[step]}
          </p>
          <div
            className="omega-playback"
            role="group"
            aria-label="Demonstration playback"
          >
            <button
              type="button"
              disabled={reduced}
              onClick={() => {
                setStopped(false);
                if (step === stages.length - 1) setStep(0);
                setPlaying(!playing);
              }}
            >
              {playing ? "Pause" : "Play"}
            </button>
            <button
              type="button"
              onClick={() => {
                setStopped(false);
                setStep(0);
                setPlaying(!reduced);
              }}
            >
              Replay
            </button>
            <button
              type="button"
              disabled={step === 0}
              onClick={() => changeStep(step - 1)}
            >
              Previous step
            </button>
            <button
              type="button"
              disabled={step === stages.length - 1}
              onClick={() => changeStep(step + 1)}
            >
              Next step
            </button>
            <button type="button" onClick={() => changeStep(stages.length - 1)}>
              Skip
            </button>
            <button type="button" onClick={reset}>
              Reset
            </button>
            {mode === "recorder" && (
              <>
                <button
                  type="button"
                  disabled={reduced}
                  onClick={() => {
                    setStopped(false);
                    setStep(1);
                    setPlaying(true);
                  }}
                >
                  Start sample recording
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStopped(true);
                    setPlaying(false);
                  }}
                >
                  Stop sample recording
                </button>
              </>
            )}
            <label>
              <input
                type="checkbox"
                checked={reduced}
                onChange={(e) => {
                  setReduced(e.target.checked);
                  setPlaying(false);
                }}
              />
              Reduce motion
            </label>
            <label>
              <input
                type="checkbox"
                checked={wireframe}
                onChange={(e) => setWireframe(e.target.checked)}
              />
              Wireframe
            </label>
            <label>
              Graphics quality
              <select
                value={quality}
                onChange={(e) => setQuality(e.target.value as QualityTier)}
              >
                <option value="ultra">Ultra</option>
                <option value="high">High</option>
                <option value="balanced">Balanced</option>
                <option value="performance">Performance</option>
                <option value="lightweight">Static</option>
              </select>
            </label>
          </div>
          {reduced && (
            <p>Motion disabled. Inspect each stage with the step controls.</p>
          )}
          {mode === "recorder" && (
            <details>
              <summary>View synthetic captured events</summary>
              <p>
                These examples show the export format using fixed sample values.
                Sensitive fields are excluded by the real extension.
              </p>
              <pre>
                {JSON.stringify(
                  events.slice(0, Math.max(0, Math.min(4, step - 1))),
                  null,
                  2,
                )}
              </pre>
            </details>
          )}
          {mode === "workflows" && (
            <p>
              Each row follows the same approved sequence. A receipt confirms
              the submission. Select a saved workflow below to see its latest
              run above.
            </p>
          )}
          {mode === "demos" && (
            <div className="omega-industry-description">
              <h3>{definition.title}</h3>
              <p>{definition.description}</p>
              <p>{definition.fields.map((f) => f.label).join(" · ")}</p>
              <p>
                Typed form validation, layout mutation, duplicate prevention and
                persisted {definition.entity} receipts. Architecture is
                illustrative; no live sensor, sales or medical analysis is
                shown.
              </p>
              <div>
                <Link href={`/demo/${industry}`}>Open Demo Portal ↗</Link>
                <a href={`/samples/${industry}.csv`} download>
                  Sample CSV
                </a>
                <a href={`/samples/${industry}.xlsx`} download>
                  Sample XLSX
                </a>
              </div>
            </div>
          )}
          <nav className="omega-journey" aria-label="Cinematic feature journey">
            {journeyLinks.map(([label, path]) => (
              <Link key={path} href={`/${path}`}>
                {label} ↗
              </Link>
            ))}
          </nav>
        </>
      )}
    </section>
  );
}
