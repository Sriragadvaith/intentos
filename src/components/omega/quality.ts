"use client";

export type QualityTier = "ultra" | "high" | "balanced" | "performance" | "lightweight";

export interface QualityProfile {
  tier: QualityTier;
  webglEnabled: boolean;
  dpr: number;
  particles: number;
  postprocessing: boolean;
  bloomStrength: number;
  envMap: boolean;
  asciiDensity: number;
}

export function normalizeQualityTier(raw: string | null | undefined): QualityTier {
  if (raw === "ultra" || raw === "high" || raw === "balanced" || raw === "performance" || raw === "lightweight") {
    return raw;
  }
  return "balanced";
}

export function resolveQualityProfile(overrideTier?: QualityTier): QualityProfile {
  if (typeof window === "undefined") {
    return {
      tier: "balanced",
      webglEnabled: false,
      dpr: 1,
      particles: 0,
      postprocessing: false,
      bloomStrength: 0,
      envMap: false,
      asciiDensity: 1,
    };
  }

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const stored = normalizeQualityTier(overrideTier ?? localStorage.getItem("intentos-quality"));
  if (reduced || stored === "lightweight") {
    return {
      tier: "lightweight",
      webglEnabled: false,
      dpr: 1,
      particles: 0,
      postprocessing: false,
      bloomStrength: 0,
      envMap: false,
      asciiDensity: 0,
    };
  }

  const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 4 : 4;
  const smallViewport = window.innerWidth < 768;
  let effective: QualityTier = stored;
  if (smallViewport && effective === "ultra") effective = "high";
  if (cores <= 2 && (effective === "ultra" || effective === "high")) effective = "balanced";

  const deviceDpr = window.devicePixelRatio || 1;
  switch (effective) {
    case "ultra":
      return {
        tier: "ultra",
        webglEnabled: true,
        dpr: Math.min(deviceDpr, 2),
        particles: 1400,
        postprocessing: true,
        bloomStrength: 0.42,
        envMap: true,
        asciiDensity: 1.25,
      };
    case "high":
      return {
        tier: "high",
        webglEnabled: true,
        dpr: Math.min(deviceDpr, 1.75),
        particles: 960,
        postprocessing: true,
        bloomStrength: 0.34,
        envMap: true,
        asciiDensity: 1,
      };
    case "performance":
      return {
        tier: "performance",
        webglEnabled: true,
        dpr: 1,
        particles: 220,
        postprocessing: false,
        bloomStrength: 0,
        envMap: false,
        asciiDensity: 0.5,
      };
    case "balanced":
    default:
      return {
        tier: "balanced",
        webglEnabled: true,
        dpr: Math.min(deviceDpr, smallViewport ? 1.25 : 1.5),
        particles: smallViewport ? 360 : 680,
        postprocessing: !smallViewport,
        bloomStrength: 0.28,
        envMap: !smallViewport,
        asciiDensity: 0.85,
      };
  }
}
