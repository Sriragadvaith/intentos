"use client";

import { useEffect, useRef } from "react";
import { resolveQualityProfile } from "./quality";

const GLYPHS = ["0", "1", "◈", "◇", "⌁", "▤", "⬡", "┼", ":", "·"];

interface AsciiMatrixProps {
  seed?: number;
  highlight?: string;
  className?: string;
}

/**
 * Scroll- and pointer-reactive computational ASCII field with semantic geometric transitions.
 * Automatically degrades to static typographic glyphs under reduced motion or lightweight mode.
 */
export function AsciiMatrix({ seed = 0, highlight = "#D4FF00", className = "" }: AsciiMatrixProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const profile = resolveQualityProfile();
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let visible = true;
    let raf = 0;
    let pointerX = 0.5;
    let pointerY = 0.5;
    let time = seed * 1.7;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(profile.dpr, 1.5);
      canvas.width = Math.max(120, Math.round(rect.width * dpr));
      canvas.height = Math.max(90, Math.round(rect.height * dpr));
    };

    const drawStatic = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      const step = profile.asciiDensity > 1 ? 18 : 22;
      ctx.font = `${Math.max(10, Math.round(step * 0.58))}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const cols = Math.ceil(w / step);
      const rows = Math.ceil(h / step);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const nx = c / Math.max(1, cols - 1);
          const ny = r / Math.max(1, rows - 1);
          const dx = nx - pointerX;
          const dy = ny - pointerY;
          const dist = Math.hypot(dx, dy);
          const wave = Math.sin(nx * 5.2 + time * 1.1 + seed) * Math.cos(ny * 4.4 - time * 0.8);
          const pulse = Math.max(0, 1 - dist * 2.4) + (wave + 1) * 0.25;
          if (pulse < 0.22) continue;
          const idx = Math.abs(Math.floor((wave + dist * 4 + seed) * 10)) % GLYPHS.length;
          if (pulse > 0.78) {
            ctx.fillStyle = highlight;
            ctx.globalAlpha = Math.min(0.95, pulse * 0.85);
          } else {
            ctx.fillStyle = "#9299A3";
            ctx.globalAlpha = Math.min(0.62, pulse * 0.5);
          }
          ctx.fillText(GLYPHS[idx], c * step + step * 0.5, r * step + step * 0.5);
        }
      }
      ctx.globalAlpha = 1;
    };

    resize();
    drawStatic();
    if (!profile.webglEnabled) return;

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
    });
    observer.observe(canvas);

    const onPointer = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      pointerX = (e.clientX - r.left) / Math.max(1, r.width);
      pointerY = (e.clientY - r.top) / Math.max(1, r.height);
    };
    window.addEventListener("resize", resize);
    canvas.addEventListener("pointermove", onPointer, { passive: true });

    let last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || document.hidden || now - last < 45) return;
      last = now;
      time += 0.04;
      drawStatic();
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("pointermove", onPointer);
    };
  }, [seed, highlight]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`h-full w-full block ${className}`}
    />
  );
}
