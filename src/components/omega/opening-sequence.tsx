"use client";

import { useEffect, useState } from "react";
import { omegaAudio } from "./audio";
import { resolveQualityProfile } from "./quality";

const STEPS = [
  "01 // DIGITAL INITIALIZATION",
  "02 // ASCII COMPUTATIONAL MATRIX ONLINE",
  "03 // CENTRAL PROCESSOR LAYERS LOCKED",
  "04 // 7 INDUSTRY PATHWAYS ENERGIZED",
];

/**
 * Short, skippable, non-blocking opening sequence shown once per browser session.
 * Automatically bypassed for reduced motion, lightweight quality, and repeat visits.
 */
export function OpeningSequence() {
  const [phase, setPhase] = useState<"hidden" | "playing" | "fading">("hidden");
  const [stepIndex, setStepIndex] = useState(0);

  const dismiss = () => {
    setPhase("fading");
    try {
      sessionStorage.setItem("intentos-omega-intro", "seen");
    } catch {
      /* Ignore storage failure. */
    }
    window.setTimeout(() => setPhase("hidden"), 420);
  };

  useEffect(() => {
    const quality = resolveQualityProfile();
    if (!quality.webglEnabled) return;
    try {
      if (sessionStorage.getItem("intentos-omega-intro") === "seen") return;
    } catch {
      return;
    }
    setPhase("playing");
    omegaAudio.playStartupChord();

    const timers = [
      window.setTimeout(() => setStepIndex(1), 360),
      window.setTimeout(() => setStepIndex(2), 780),
      window.setTimeout(() => setStepIndex(3), 1200),
      window.setTimeout(() => dismiss(), 1750),
    ];

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  if (phase === "hidden") return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-none fixed inset-x-0 top-18 z-30 flex justify-center px-4 transition-opacity duration-400 ${
        phase === "fading" ? "opacity-0" : "opacity-100"
      }`}
    >
      <div className="pointer-events-auto flex flex-wrap items-center gap-3 rounded-full border border-[#D4FF00]/40 bg-[#050607]/92 px-4 py-2 text-[11px] font-mono tracking-[0.14em] text-[#F4F6F8] shadow-[0_0_32px_rgba(212,255,0,0.18)] backdrop-blur-md">
        <span className="inline-block h-2 w-2 rounded-full bg-[#D4FF00] animate-pulse" aria-hidden="true" />
        <span className="text-[#D4FF00]">INTENTOS // OMEGA</span>
        <span className="text-[#9299A3]">{STEPS[stepIndex]}</span>
        <button
          type="button"
          onClick={dismiss}
          className="!rounded-full !border !border-white/20 !bg-transparent !px-2.5 !py-0.5 !text-[10px] !font-mono !text-[#F4F6F8] hover:!border-[#D4FF00] hover:!text-[#D4FF00]"
        >
          Skip intro
        </button>
      </div>
    </div>
  );
}
