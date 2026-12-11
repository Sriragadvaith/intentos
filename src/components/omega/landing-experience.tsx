"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { portals, type PortalId } from "@/lib/portals";
import { AsciiMatrix } from "./ascii-matrix";
import { omegaAudio } from "./audio";
import { EcosystemCanvas, type PipelinePhase } from "./ecosystem-canvas";
import { OpeningSequence } from "./opening-sequence";
import { IndustryCards } from "../../app/industry-cards";

const SCENES = [
  { id: "01", code: "SCENE 01 · AWAKENING", title: "Every action begins with intention.", body: "A person defines the outcome by performing the workflow once across any authorized web application.", glyph: "◌ → ◇" },
  { id: "02", code: "SCENE 02 · PROCESSOR", title: "IntentOS Central Processor.", body: "An eight-layer orchestration engine turns raw DOM interactions and spreadsheet schemas into structured executable plans.", glyph: "⬡ ─ ◈" },
  { id: "03", code: "SCENE 03 · ECOSYSTEM", title: "The Connected Enterprise Ecosystem.", body: "Seven autonomous industry worlds sit along conductive circuit channels rooted into one shared intelligence core.", glyph: "◈ ─ ◇ ─ ◈" },
  { id: "04", code: "SCENE 04 · CORE FLIGHT", title: "Inside the Intelligence Core.", body: "Each neural layer separates cleanly on scroll—isolating observation, context understanding, intent recognition, and reasoning.", glyph: "⌁ ⇢ ⌁" },
  { id: "05", code: "SCENE 05 · ARCHITECTURE", title: "Exploded AI Architecture.", body: "Every step from data ingestion to monitored Playwright execution travels through validated Zod contracts and explicit human gates.", glyph: "▤ → ⬡" },
  { id: "06", code: "SCENE 06 · TRANSMISSION", title: "Data Transmission Across Industries.", body: "Excel, CSV, and JSON payloads normalize locally and route into verified submission permits without leaking secrets.", glyph: "◈ ═ ◈" },
  { id: "07", code: "SCENE 07 · WORLDS", title: "Seven Interactive Industry Worlds.", body: "Select any module in the 3D ecosystem or card grid below to launch its live portal and batch dataset.", glyph: "● ◇ ●" },
  { id: "08", code: "SCENE 08 · EXECUTION", title: "Deterministic Browser Execution.", body: "Isolated Playwright workers enforce loopback allowlists, one-use human approvals, and atomic duplicate prevention.", glyph: "✓ ◇ ✓" },
  { id: "09", code: "SCENE 09 · ADAPTATION", title: "Intelligent Self-Healing 2.0.", body: "When selectors or forms shift, semantic fingerprints, cached recovery memory, and Nebius reasoning repair paths safely.", glyph: "⌁ ╳ ⌁" },
  { id: "10", code: "SCENE 10 · MISSION CONTROL", title: "Command Center Telemetry.", body: "Inspect SSE execution streams, workflow versions, schedules, and SQLite operational analytics in real time.", glyph: "▤ ◈ ▤" },
  { id: "11", code: "SCENE 11 · SECURITY", title: "Zero-Trust Local Boundaries.", body: "Credentials stay server-side. Untrusted webpage text is sanitized. External sites remain disabled until explicit review.", glyph: "⬢ ─ ■" },
  { id: "12", code: "SCENE 12 · INTENTOS OMEGA", title: "Teach once. Automate forever.", body: "All eight core processor layers lock back into position—one unified intelligence platform across every workflow.", glyph: "◇ ★ ◇" },
] as const;

const PROCESSOR_LAYERS = [
  "01 · Data Ingestion",
  "02 · Context Understanding",
  "03 · Intent Recognition",
  "04 · AI Reasoning",
  "05 · Decision Intelligence",
  "06 · Workflow Orchestration",
  "07 · Execution",
  "08 · Monitoring & Feedback",
];

const ORDERED_PORTALS: PortalId[] = ["ecommerce", "pharmacy", "logistics", "hr", "students", "inventory", "facilities"];

export function OmegaLandingExperience() {
  const router = useRouter();
  const [sceneIndex, setSceneIndex] = useState(0);
  const [activeLayer, setActiveLayer] = useState(3);
  const [activePortal, setActivePortal] = useState<PortalId | null>(null);
  const [hoveredWorld, setHoveredWorld] = useState<PortalId | null>(null);
  const [audioOn, setAudioOn] = useState(false);
  useEffect(() => {
    try {
      setAudioOn(omegaAudio.syncFromStorage());
    } catch {
      /* Ignore storage failure. */
    }
  }, []);
  const [pipelinePhase] = useState<PipelinePhase>("idle");

  const handleTelemetry = useCallback((info: { sceneIndex: number; activeLayer: number; hoveredPortal: PortalId | null }) => {
    setSceneIndex(info.sceneIndex);
    setActiveLayer(info.activeLayer);
    setHoveredWorld(info.hoveredPortal);
  }, []);

  const handleSelectPortal = useCallback(
    (portal: PortalId) => {
      router.push(`/demo/${portal}`);
    },
    [router],
  );

  const focusedPortal = activePortal ?? hoveredWorld;
  const activeScene = SCENES[sceneIndex] ?? SCENES[0];

  return (
    <div className="website omega-world">
      <OpeningSequence />

      {/* Persistent 3D Ecosystem Background Viewport across Landing Narrative */}
      <div className="omega-stage-backdrop" aria-hidden="true">
        <EcosystemCanvas
          scrollDriven
          pipelinePhase={pipelinePhase}
          activePortal={focusedPortal}
          onSelectPortal={handleSelectPortal}
          onTelemetry={handleTelemetry}
        />
      </div>

      {/* Holographic Ambient Scene & Core Layer Telemetry Pill (Desktop HUD) */}
      <aside className="omega-hud-rail hidden xl:flex" aria-label="3D Ecosystem Telemetry">
        <div className="omega-hud-card">
          <div className="flex items-center justify-between gap-2 text-[10px] font-mono tracking-[0.18em] text-[#9299A3]">
            <span>ILLUSTRATIVE 3D CORE</span>
            <span className="text-[#D4FF00]">{activeScene.id} / 12</span>
          </div>
          <p className="mt-1.5 text-xs font-medium text-[#F4F6F8]">{activeScene.code}</p>
          <div className="mt-2.5 grid grid-cols-1 gap-1 border-t border-white/10 pt-2">
            {PROCESSOR_LAYERS.map((layer, idx) => (
              <div
                key={layer}
                className={`flex items-center justify-between text-[10px] font-mono transition-colors ${
                  idx === activeLayer ? "text-[#D4FF00]" : "text-[#9299A3]/75"
                }`}
              >
                <span>{layer}</span>
                <span>{idx === activeLayer ? "ACTIVE" : "·"}</span>
              </div>
            ))}
          </div>
          <div className="mt-2.5 flex items-center justify-between border-t border-white/10 pt-2">
            <span className="text-[10px] font-mono text-[#9299A3]">AUDIO SYNTH</span>
            <button
              type="button"
              aria-pressed={audioOn}
              onClick={() => setAudioOn(omegaAudio.setEnabled(!audioOn))}
              className="!rounded-full !border !border-white/20 !bg-[#0C1014] !px-2.5 !py-0.5 !text-[10px] !font-mono !text-[#F4F6F8] hover:!border-[#D4FF00]"
            >
              {audioOn ? "Sound: On" : "Muted"}
            </button>
          </div>
        </div>
      </aside>

      {/* Scene 01 — Ultra-Premium 3D Hero */}
      <section className="hero-scene omega-hero" aria-labelledby="hero-heading">
        <div className="hero-copy omega-hero-copy">
          <p className="eyebrow">INTENTOS OMEGA · UNIVERSAL AGENTIC AUTOMATION PLATFORM</p>
          <h1 id="hero-heading">
            TEACH ONCE.<br />
            <em>AUTOMATE FOREVER.</em>
          </h1>
          <p className="hero-lede">One reusable browser intelligence core powering every enterprise industry.</p>
          <p className="hero-description">
            IntentOS learns from human demonstrations and Excel workbooks, generates typed Nebius workflows, and repairs shifted interfaces through layered semantic intelligence.
          </p>
          <div className="hero-actions">
            <Link className="action-primary omega-cta-primary" href="/dashboard">
              Launch IntentOS <span>↗</span>
            </Link>
            <a className="action-quiet" href="#industries">
              Explore 7 industry worlds ↓
            </a>
            <button
              type="button"
              aria-pressed={audioOn}
              onClick={() => setAudioOn(omegaAudio.setEnabled(!audioOn))}
              className="!rounded-full !border !border-white/20 !bg-[#0C1014]/85 !px-3.5 !py-2 !text-[11px] !font-mono !tracking-wider !text-[#9299A3] hover:!border-[#D4FF00] hover:!text-[#D4FF00] xl:hidden"
            >
              {audioOn ? "Audio: On" : "Audio: Muted"}
            </button>
          </div>
          {/* Direct 3D Ecosystem Node Selector Pills */}
          <div className="mt-7 flex flex-wrap gap-2" role="group" aria-label="Focus 3D industry node">
            {ORDERED_PORTALS.map((id) => (
              <button
                key={id}
                type="button"
                onMouseEnter={() => setActivePortal(id)}
                onMouseLeave={() => setActivePortal(null)}
                onFocus={() => setActivePortal(id)}
                onBlur={() => setActivePortal(null)}
                onClick={() => handleSelectPortal(id)}
                className={`!rounded-full !border !px-3 !py-1 !text-[11px] !font-mono !tracking-wider transition-all ${
                  focusedPortal === id
                    ? "!border-[#D4FF00] !bg-[#D4FF00]/15 !text-[#D4FF00]"
                    : "!border-white/15 !bg-[#0C1014]/75 !text-[#F4F6F8] hover:!border-[#D4FF00]/60"
                }`}
              >
                {portals[id].industry}
              </button>
            ))}
          </div>
        </div>
        <div className="hero-index">
          <span>{activeScene.code}</span>
          <span>SCROLL TO EXPLODE CORE &amp; INSPECT ECOSYSTEM</span>
        </div>
      </section>

      {/* Scenes 02 — 11 Continuous Scroll Narrative over Persistent 3D Ecosystem */}
      <div id="intelligence" className="story omega-story">
        {SCENES.slice(1, 11).map((scene, idx) => (
          <section key={scene.id} className={`story-chapter omega-chapter chapter-${idx + 1}`}>
            <div className="chapter-ascii omega-ascii-panel" aria-hidden="true">
              <AsciiMatrix seed={idx + 1} highlight={idx % 2 === 0 ? "#D4FF00" : "#83FF42"} />
              <div className="omega-ascii-badge">{scene.glyph}</div>
            </div>
            <div className="chapter-copy omega-glass-panel">
              <p className="eyebrow text-[#D4FF00]">{scene.code}</p>
              <h2>{scene.title}</h2>
              <p>{scene.body}</p>
              {scene.id === "05" && (
                <div className="mt-5 grid grid-cols-2 gap-2 border-t border-white/15 pt-4 text-[11px] font-mono text-[#9299A3]">
                  {PROCESSOR_LAYERS.map((layer) => (
                    <span key={layer} className="truncate">
                      <span className="text-[#D4FF00]">›</span> {layer}
                    </span>
                  ))}
                </div>
              )}
              {scene.id === "10" && (
                <div className="benchmark omega-benchmark">
                  <strong>
                    7 <small>industry portals</small>
                  </strong>
                  <strong>
                    SQLite <small>versioning &amp; recovery memory</small>
                  </strong>
                  <strong>
                    XLSX · CSV <small>direct batch ingestion</small>
                  </strong>
                  <p>
                    All operational metrics in Command Center &amp; Analytics reflect live SQLite state.{" "}
                    <Link href="/analytics">Inspect live analytics ↗</Link>
                  </p>
                </div>
              )}
            </div>
          </section>
        ))}

        {/* Scene 07 / Interactive Industry Worlds Directory */}
        <section id="industries" className="applications omega-industries-section">
          <p className="eyebrow text-[#D4FF00]">INDUSTRY WORLDS · 01 — 07</p>
          <h2>Seven autonomous enterprise environments.</h2>
          <p className="applications-lead">
            Hover any world to illuminate its conductive circuit pathway in the 3D infrastructure, open its live portal, or download its 10-row Excel and CSV sample datasets.
          </p>
          <div
            onMouseOver={(e) => {
              const card = (e.target as HTMLElement).closest("[data-portal]") as HTMLElement | null;
              const p = card?.dataset.portal as PortalId | undefined;
              if (p) setActivePortal(p);
            }}
            onMouseLeave={() => setActivePortal(null)}
          >
            <IndustryCards />
          </div>
        </section>

        <section className="team omega-glass-section">
          <p className="eyebrow">ARCHITECTURE &amp; ENGINEERING</p>
          <h2>Engineered with intent.</h2>
          <div>
            <p>
              <strong>Advaith</strong>Technical Lead
            </p>
            <p>
              <strong>Kishan</strong>Research and Innovation
            </p>
            <p>
              <strong>Basheer</strong>Documentation and Presentation
            </p>
          </div>
        </section>

        <section className="final-scene omega-final-scene">
          <p className="eyebrow text-[#D4FF00]">{SCENES[11].code}</p>
          <h2>{SCENES[11].title}</h2>
          <p>{SCENES[11].body}</p>
          <Link className="action-primary omega-cta-primary" href="/dashboard">
            Enter Command Center ↗
          </Link>
        </section>
      </div>
    </div>
  );
}
