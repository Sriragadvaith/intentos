"use client";

import { useEffect, useRef } from "react";

/** A small procedural sculpture. WebGL is optional and never gates the UI. */
export function IntentCore({ state = "idle", className = "" }: { state?: string; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    const node = canvas.current;
    if (!node || window.matchMedia("(prefers-reduced-motion: reduce)").matches || localStorage.getItem("intentos-quality") === "lightweight") return;
    import("three").then((T) => {
      if (disposed || !node) return;
      let renderer: InstanceType<typeof T.WebGLRenderer>;
      try { renderer = new T.WebGLRenderer({ canvas: node, antialias: true, alpha: true, powerPreference: "low-power" }); }
      catch { return; }
      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.toneMapping = T.ACESFilmicToneMapping;
      const scene = new T.Scene();
      const camera = new T.PerspectiveCamera(36, 1, 0.1, 100);
      camera.position.set(0, 0, 11);
      const group = new T.Group();
      scene.add(group);
      scene.add(new T.AmbientLight(0xd6dce0, 1.5));
      const key = new T.DirectionalLight(0xffffff, 5);
      key.position.set(-3, 5, 7);
      scene.add(key);
      const rim = new T.DirectionalLight(0x82958a, 2.7);
      rim.position.set(4, -3, -4);
      scene.add(rim);
      const metal = new T.MeshStandardMaterial({ color: 0xa8afb7, metalness: 0.84, roughness: 0.24, side: T.DoubleSide });
      const dark = new T.MeshStandardMaterial({ color: 0x262d31, metalness: 0.75, roughness: 0.3, flatShading: true });
      const glass = new T.MeshPhysicalMaterial({ color: state === "failed" ? 0x8b625d : state === "paused" ? 0xb5a18a : 0x82958a, metalness: 0.45, roughness: 0.16, transparent: true, opacity: 0.78, clearcoat: 1 });
      const geometries: { dispose: () => void }[] = [];
      const add = (geometry: InstanceType<typeof T.TorusGeometry> | InstanceType<typeof T.IcosahedronGeometry>, material: InstanceType<typeof T.Material>, rotation: [number, number, number]) => {
        geometries.push(geometry);
        const mesh = new T.Mesh(geometry, material);
        mesh.rotation.set(...rotation);
        group.add(mesh);
      };
      add(new T.IcosahedronGeometry(1.4, 1), dark, [0.3, 0.4, 0]);
      add(new T.IcosahedronGeometry(0.91, 2), glass, [0.2, 0, 0.2]);
      for (let i = 0; i < 4; i++) {
        add(new T.TorusGeometry(2.05 + i * 0.2, i % 2 ? 0.025 : 0.065, 12, 96), metal, [i * 0.68, i * 0.43, i * 0.23]);
      }
      for (let i = 0; i < 12; i++) {
        const angle = i * Math.PI * 2 / 12;
        const fragment = new T.Mesh(new T.BoxGeometry(0.17, 0.4, 0.09), i % 3 ? metal : glass);
        geometries.push(fragment.geometry);
        fragment.position.set(Math.cos(angle) * 2.75, Math.sin(angle) * 2.75, Math.sin(angle * 3) * 0.35);
        fragment.rotation.z = angle;
        group.add(fragment);
      }
      let frame = 0;
      let visible = true;
      let pointerX = 0, pointerY = 0;
      const onPointer = (event: PointerEvent) => {
        const bounds = node.getBoundingClientRect();
        pointerX = ((event.clientX - bounds.left) / Math.max(1, bounds.width) - 0.5) * 0.22;
        pointerY = ((event.clientY - bounds.top) / Math.max(1, bounds.height) - 0.5) * 0.14;
      };
      const resize = () => {
        const rect = node.getBoundingClientRect();
        const width = Math.max(1, Math.round(rect.width)), height = Math.max(1, Math.round(rect.height));
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, localStorage.getItem("intentos-quality") === "ultra" ? 2 : 1.5));
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      };
      const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
      observer.observe(node);
      const draw = () => {
        frame = requestAnimationFrame(draw);
        if (!visible || document.hidden) return;
        group.rotation.y += state === "running" ? 0.008 : 0.0025;
        group.rotation.x += state === "paused" ? 0 : 0.0009;
        group.position.x += (pointerX - group.position.x) * 0.025;
        group.position.y += (-pointerY - group.position.y) * 0.025;
        renderer.render(scene, camera);
      };
      resize();
      window.addEventListener("resize", resize);
      node.addEventListener("pointermove", onPointer);
      draw();
      cleanup = () => {
        cancelAnimationFrame(frame);
        observer.disconnect();
        window.removeEventListener("resize", resize);
        node.removeEventListener("pointermove", onPointer);
        geometries.forEach((geometry) => geometry.dispose());
        [metal, dark, glass].forEach((material) => material.dispose());
        renderer.dispose();
      };
    }).catch(() => {});
    return () => { disposed = true; cleanup(); };
  }, [state]);
  return <div className={`core-frame ${className}`} aria-label="Intent Core computational sculpture"><div className="core-fallback" aria-hidden="true"><i /><i /><i /><b /></div><canvas ref={canvas} aria-hidden="true" /></div>;
}
