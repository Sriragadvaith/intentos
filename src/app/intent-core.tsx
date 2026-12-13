"use client";

import { useEffect, useRef } from "react";
import { resolveQualityProfile } from "@/components/omega/quality";
import { createCircuitPulseMaterial, createHologramMaterial } from "@/components/omega/shaders";

/**
 * Compact Omega 3D Intelligence Core for Command Center & Workspace headers.
 * WebGL is optional, respects reduced motion and quality settings, and never gates functionality.
 */
export function IntentCore({ state = "idle", className = "" }: { state?: string; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    const node = canvas.current;
    const profile = resolveQualityProfile();
    if (!node || !profile.webglEnabled) return;

    import("three")
      .then(async (T) => {
        if (disposed || !node) return;
        let renderer: InstanceType<typeof T.WebGLRenderer>;
        try {
          renderer = new T.WebGLRenderer({ canvas: node, antialias: true, alpha: true, powerPreference: "low-power" });
        } catch {
          return;
        }
        renderer.outputColorSpace = T.SRGBColorSpace;
        renderer.toneMapping = T.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.1;

        const scene = new T.Scene();
        const camera = new T.PerspectiveCamera(36, 1, 0.1, 100);
        camera.position.set(0, 0.9, 10.6);
        camera.lookAt(0, 0, 0);

        const group = new T.Group();
        scene.add(group);
        scene.add(new T.AmbientLight(0xd6dce0, 1.1));
        const key = new T.DirectionalLight(0xf4f6f8, 4.2);
        key.position.set(-3, 6, 7);
        scene.add(key);

        const accentHex =
          state === "failed" ? 0xff5a4f : state === "paused" ? 0xffb347 : state === "running" || state === "processing" ? 0x83ff42 : 0xd4ff00;

        const rim = new T.DirectionalLight(accentHex, 2.5);
        rim.position.set(4, -3, -4);
        scene.add(rim);

        const anodized = new T.MeshStandardMaterial({ color: 0x0c1014, metalness: 0.9, roughness: 0.24 });
        const titanium = new T.MeshStandardMaterial({ color: 0x9299a3, metalness: 0.88, roughness: 0.24, side: T.DoubleSide });
        const dark = new T.MeshStandardMaterial({ color: 0x1c2228, metalness: 0.72, roughness: 0.34, flatShading: true });
        const glass = new T.MeshPhysicalMaterial({
          color: accentHex,
          metalness: 0.35,
          roughness: 0.14,
          transparent: true,
          opacity: 0.65,
          clearcoat: 1,
        });
        const limeEmissive = new T.MeshStandardMaterial({
          color: accentHex,
          emissive: accentHex,
          emissiveIntensity: state === "running" ? 1.8 : 1.1,
          metalness: 0.2,
          roughness: 0.25,
        });
        const hologram = createHologramMaterial(T, accentHex);
        const pulse = createCircuitPulseMaterial(T, 0x1c2228, accentHex);

        const geometries: { dispose: () => void }[] = [];
        const add = (
          geometry: InstanceType<typeof T.IcosahedronGeometry> | InstanceType<typeof T.OctahedronGeometry> | InstanceType<typeof T.CylinderGeometry> | InstanceType<typeof T.TorusGeometry> | InstanceType<typeof T.BoxGeometry>,
          material: InstanceType<typeof T.Material>,
          rotation: [number, number, number] = [0, 0, 0],
        ) => {
          geometries.push(geometry);
          const mesh = new T.Mesh(geometry, material);
          mesh.rotation.set(...rotation);
          group.add(mesh);
          return mesh;
        };

        add(new T.IcosahedronGeometry(1.25, 1), dark, [0.3, 0.4, 0]);
        add(new T.OctahedronGeometry(0.76, 1), hologram, [0.2, 0, 0.2]);
        add(new T.CylinderGeometry(1.72, 1.82, 0.14, 8), anodized);
        add(new T.TorusGeometry(1.88, 0.045, 12, 96), titanium, [0.68, 0.43, 0.23]);
        add(new T.TorusGeometry(2.22, 0.03, 12, 96), pulse, [-0.52, 0.35, 0.12]);
        add(new T.TorusGeometry(2.55, 0.025, 10, 72), glass, [Math.PI / 2.2, 0.25, 0]);

        for (let i = 0; i < 8; i++) {
          const angle = (i * Math.PI * 2) / 8;
          const fragment = new T.Mesh(new T.BoxGeometry(0.16, 0.38, 0.08), i % 2 ? titanium : limeEmissive);
          geometries.push(fragment.geometry);
          fragment.position.set(Math.cos(angle) * 2.68, Math.sin(angle) * 2.68, Math.sin(angle * 2) * 0.25);
          fragment.rotation.z = angle;
          group.add(fragment);
        }

        let frame = 0;
        let visible = true;
        let pointerX = 0;
        let pointerY = 0;
        const onPointer = (event: PointerEvent) => {
          const bounds = node.getBoundingClientRect();
          pointerX = ((event.clientX - bounds.left) / Math.max(1, bounds.width) - 0.5) * 0.28;
          pointerY = ((event.clientY - bounds.top) / Math.max(1, bounds.height) - 0.5) * 0.18;
        };
        const resize = () => {
          const rect = node.getBoundingClientRect();
          const width = Math.max(1, Math.round(rect.width));
          const height = Math.max(1, Math.round(rect.height));
          renderer.setPixelRatio(Math.min(profile.dpr, 1.6));
          renderer.setSize(width, height, false);
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
        };
        const observer = new IntersectionObserver(([entry]) => {
          visible = entry.isIntersecting;
        });
        observer.observe(node);

        const started = performance.now();
        const draw = (now: number) => {
          frame = requestAnimationFrame(draw);
          if (!visible || document.hidden) return;
          const t = (now - started) * 0.001;
          hologram.uniforms.uTime.value = t;
          pulse.uniforms.uTime.value = t;
          pulse.uniforms.uActivity.value = state === "running" || state === "processing" ? 1.0 : 0.45;
          group.rotation.y += state === "running" || state === "processing" ? 0.011 : 0.003;
          group.rotation.x += state === "paused" ? 0 : 0.001;
          group.position.x += (pointerX - group.position.x) * 0.03;
          group.position.y += (-pointerY - group.position.y) * 0.03;
          renderer.render(scene, camera);
        };
        resize();
        window.addEventListener("resize", resize);
        node.addEventListener("pointermove", onPointer, { passive: true });
        frame = requestAnimationFrame(draw);

        cleanup = () => {
          cancelAnimationFrame(frame);
          observer.disconnect();
          window.removeEventListener("resize", resize);
          node.removeEventListener("pointermove", onPointer);
          geometries.forEach((geometry) => geometry.dispose());
          [anodized, titanium, dark, glass, limeEmissive, hologram, pulse].forEach((material) => material.dispose());
          renderer.dispose();
        };
      })
      .catch(() => {});

    return () => {
      disposed = true;
      cleanup();
    };
  }, [state]);

  return (
    <div className={`core-frame ${className}`} aria-label="Intent Core computational sculpture">
      <div className="core-fallback" aria-hidden="true">
        <i />
        <i />
        <i />
        <b />
      </div>
      <canvas ref={canvas} aria-hidden="true" />
    </div>
  );
}
