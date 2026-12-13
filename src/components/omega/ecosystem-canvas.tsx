"use client";

import { useEffect, useRef, useState } from "react";
import type * as THREE from "three";
import { portals, type PortalId } from "@/lib/portals";
import { omegaAudio } from "./audio";
import { resolveQualityProfile, type QualityTier } from "./quality";
import { createCircuitPulseMaterial, createHologramMaterial, createParticleFieldMaterial } from "./shaders";

const ORDERED_PORTALS: PortalId[] = ["ecommerce", "pharmacy", "logistics", "hr", "students", "inventory", "facilities"];

export type PipelinePhase = "idle" | "uploading" | "validating" | "processing" | "completed" | "failed" | "paused";

interface EcosystemCanvasProps {
  /** Normalized scroll progress (0..1) for the 12-scene landing journey, or static height for compact views. */
  scrollDriven?: boolean;
  /** Live pipeline phase from actual backend state (never fabricated). */
  pipelinePhase?: PipelinePhase;
  /** Currently focused or hovered industry portal. */
  activePortal?: PortalId | null;
  /** Callback when user clicks a 3D industry world inside the canvas. */
  onSelectPortal?: (portal: PortalId) => void;
  /** Callback when scroll crosses narrative scene boundaries (0..11) or hover changes. */
  onTelemetry?: (info: { sceneIndex: number; activeLayer: number; hoveredPortal: PortalId | null }) => void;
  /** Override quality tier if toggled live in Preferences. */
  qualityOverride?: QualityTier;
  className?: string;
}

const CORE_LAYERS = [
  { name: "01 · Data Ingestion", y: -0.92 },
  { name: "02 · Context Understanding", y: -0.66 },
  { name: "03 · Intent Recognition", y: -0.4 },
  { name: "04 · AI Reasoning", y: -0.14 },
  { name: "05 · Decision Intelligence", y: 0.12 },
  { name: "06 · Workflow Orchestration", y: 0.38 },
  { name: "07 · Execution", y: 0.64 },
  { name: "08 · Monitoring & Feedback", y: 0.9 },
];

export function EcosystemCanvas({
  scrollDriven = true,
  pipelinePhase = "idle",
  activePortal = null,
  onSelectPortal,
  onTelemetry,
  qualityOverride,
  className = "",
}: EcosystemCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activePortalRef = useRef<PortalId | null>(activePortal);
  const phaseRef = useRef<PipelinePhase>(pipelinePhase);
  const [hoveredWorld, setHoveredWorld] = useState<PortalId | null>(null);
  const [webglReady, setWebglReady] = useState(false);

  activePortalRef.current = activePortal;
  phaseRef.current = pipelinePhase;

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;

    const quality = resolveQualityProfile(qualityOverride);
    if (!quality.webglEnabled) {
      setWebglReady(false);
      return;
    }

    let disposed = false;
    let cleanup = () => {};

    void (async () => {
      const T = await import("three");
      if (disposed || !canvas || !host) return;

      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new T.WebGLRenderer({
          canvas,
          antialias: quality.tier !== "performance",
          alpha: true,
          powerPreference: quality.tier === "performance" ? "low-power" : "high-performance",
        });
      } catch {
        setWebglReady(false);
        return;
      }

      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.setPixelRatio(quality.dpr);

      const scene = new T.Scene();
      scene.fog = new T.FogExp2(0x050607, 0.028);

      const camera = new T.PerspectiveCamera(38, 1, 0.1, 120);
      camera.position.set(0, 3.6, 11.2);
      const lookTarget = new T.Vector3(0, 0, 0);

      const disposables: Array<{ dispose: () => void }> = [];
      const track = <D extends { dispose: () => void }>(item: D): D => {
        disposables.push(item);
        return item;
      };

      // HDR studio environment map
      let envTarget: THREE.WebGLRenderTarget | null = null;
      if (quality.envMap) {
        try {
          const { RoomEnvironment } = await import("three/examples/jsm/environments/RoomEnvironment.js");
          if (!disposed) {
            const pmrem = new T.PMREMGenerator(renderer);
            const envScene = new RoomEnvironment();
            envTarget = pmrem.fromScene(envScene, 0.04);
            scene.environment = envTarget.texture;
            scene.environmentIntensity = 0.75;
            envScene.dispose();
            pmrem.dispose();
          }
        } catch {
          /* Fallback to direct studio lights cleanly. */
        }
      }

      // Studio lighting
      scene.add(new T.AmbientLight(0xdbe2e8, 0.65));
      const keyLight = new T.DirectionalLight(0xf4f6f8, 3.4);
      keyLight.position.set(-5, 9, 8);
      scene.add(keyLight);
      const rimLight = new T.DirectionalLight(0xd4ff00, 1.45);
      rimLight.position.set(7, 3, -6);
      scene.add(rimLight);
      const fillLight = new T.PointLight(0x83ff42, 2.2, 18);
      fillLight.position.set(0, 1.8, 0);
      scene.add(fillLight);

      // Materials: Physical industrial hardware finish
      const matAnodized = track(
        new T.MeshStandardMaterial({ color: 0x0c1014, metalness: 0.9, roughness: 0.24 }),
      );
      const matTitanium = track(
        new T.MeshStandardMaterial({ color: 0x9299a3, metalness: 0.88, roughness: 0.25 }),
      );
      const matCeramic = track(
        new T.MeshStandardMaterial({ color: 0x1c2228, metalness: 0.35, roughness: 0.5 }),
      );
      const matChromeBevel = track(
        new T.MeshStandardMaterial({ color: 0xf4f6f8, metalness: 0.94, roughness: 0.14 }),
      );
      const matGlass = track(
        new T.MeshPhysicalMaterial({
          color: 0x253030,
          metalness: 0.12,
          roughness: 0.08,
          transparent: true,
          opacity: 0.44,
          clearcoat: 1,
          clearcoatRoughness: 0.06,
        }),
      );
      const matLime = track(
        new T.MeshStandardMaterial({
          color: 0xd4ff00,
          emissive: 0xd4ff00,
          emissiveIntensity: 1.5,
          metalness: 0.25,
          roughness: 0.2,
        }),
      );
      const matHologram = track(createHologramMaterial(T, 0xd4ff00));

      const root = new T.Group();
      scene.add(root);

      // Base architectural motherboard chassis
      const chassisBase = new T.Mesh(track(new T.CylinderGeometry(3.2, 3.55, 0.32, 8)), matAnodized);
      chassisBase.position.y = -1.35;
      root.add(chassisBase);

      const chassisRim = new T.Mesh(track(new T.TorusGeometry(3.32, 0.032, 8, 8)), matTitanium);
      chassisRim.rotation.x = Math.PI / 2;
      chassisRim.rotation.z = Math.PI / 8;
      chassisRim.position.y = -1.18;
      root.add(chassisRim);

      const outerBoardRing = new T.Mesh(track(new T.RingGeometry(4.95, 5.85, 56)), matCeramic);
      outerBoardRing.rotation.x = -Math.PI / 2;
      outerBoardRing.position.y = -1.5;
      root.add(outerBoardRing);

      const gridFloor = new T.GridHelper(28, 28, 0x293238, 0x13171b);
      gridFloor.position.y = -1.54;
      scene.add(gridFloor);

      // Instanced motherboard pins around processor socket
      const pinGeom = track(new T.BoxGeometry(0.045, 0.18, 0.045));
      const pinMesh = new T.InstancedMesh(pinGeom, matTitanium, 64);
      const dummy = new T.Object3D();
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        const r = i % 2 === 0 ? 2.15 : 2.38;
        dummy.position.set(Math.cos(a) * r, -1.12, Math.sin(a) * r);
        dummy.rotation.set(0, -a, 0);
        dummy.updateMatrix();
        pinMesh.setMatrixAt(i, dummy.matrix);
      }
      pinMesh.instanceMatrix.needsUpdate = true;
      root.add(pinMesh);

      // 8-Layer Central IntentOS Processor Assembly (supports scroll-driven exploded view)
      const processorGroup = new T.Group();
      root.add(processorGroup);

      interface LayerNode {
        group: THREE.Group;
        baseY: number;
        ring: THREE.Mesh;
        ringMat: THREE.MeshStandardMaterial;
        spin: number;
      }
      const layerNodes: LayerNode[] = [];

      CORE_LAYERS.forEach((layer, idx) => {
        const g = new T.Group();
        g.position.y = layer.y;
        const ringMat = track(
          new T.MeshStandardMaterial({
            color: 0x3b4440,
            emissive: 0xd4ff00,
            emissiveIntensity: idx === 3 ? 1.1 : 0.25,
            metalness: 0.7,
            roughness: 0.25,
          }),
        );
        const radius = 1.65 - idx * 0.07;
        const plate = new T.Mesh(
          track(idx % 2 === 0 ? new T.CylinderGeometry(radius, radius * 1.03, 0.11, 8) : new T.BoxGeometry(radius * 1.45, 0.09, radius * 1.45)),
          idx === 4 ? matGlass : idx % 3 === 0 ? matAnodized : matCeramic,
        );
        g.add(plate);

        const emissiveRing = new T.Mesh(
          track(new T.TorusGeometry(radius * 0.94, 0.024, 10, 48)),
          ringMat,
        );
        emissiveRing.rotation.x = Math.PI / 2;
        emissiveRing.position.y = 0.065;
        g.add(emissiveRing);

        if (idx === 3 || idx === 4) {
          const innerCore = new T.Mesh(track(new T.OctahedronGeometry(0.54, 1)), idx === 3 ? matHologram : matLime);
          g.add(innerCore);
        }

        if (idx === 5 || idx === 6) {
          for (let b = 0; b < 4; b++) {
            const fin = new T.Mesh(track(new T.BoxGeometry(0.14, 0.06, radius * 0.65)), matChromeBevel);
            const ang = (b * Math.PI) / 2;
            fin.position.set(Math.cos(ang) * radius * 0.72, 0.07, Math.sin(ang) * radius * 0.72);
            fin.rotation.y = ang;
            g.add(fin);
          }
        }

        processorGroup.add(g);
        layerNodes.push({
          group: g,
          baseY: layer.y,
          ring: emissiveRing,
          ringMat,
          spin: (idx % 2 === 0 ? 1 : -1) * (0.18 + idx * 0.04),
        });
      });

      // Outer titanium orbital gimbal rings around processor
      const gimbalRingA = new T.Mesh(track(new T.TorusGeometry(2.25, 0.04, 12, 96)), matTitanium);
      gimbalRingA.rotation.x = Math.PI / 3.2;
      processorGroup.add(gimbalRingA);

      const gimbalRingB = new T.Mesh(track(new T.TorusGeometry(2.55, 0.028, 12, 96)), matGlass);
      gimbalRingB.rotation.y = Math.PI / 4;
      processorGroup.add(gimbalRingB);

      // 7 Connected Industry Worlds + Circuit Pathways + Moving Signal Packets
      interface WorldNode {
        portal: PortalId;
        group: THREE.Group;
        heroMesh: THREE.Object3D;
        hitMesh: THREE.Mesh;
        circuitMat: THREE.ShaderMaterial;
        packetMesh: THREE.Mesh;
        curve: THREE.CatmullRomCurve3;
        ringMat: THREE.MeshStandardMaterial;
        angle: number;
      }
      const worldNodes: WorldNode[] = [];
      const interactiveMeshes: THREE.Mesh[] = [];

      ORDERED_PORTALS.forEach((portal, index) => {
        const angle = (index / ORDERED_PORTALS.length) * Math.PI * 2 - Math.PI / 2;
        const radius = 5.4;
        const wx = Math.cos(angle) * radius;
        const wz = Math.sin(angle) * radius;

        const worldGroup = new T.Group();
        worldGroup.position.set(wx, -1.2, wz);
        root.add(worldGroup);

        const plinth = new T.Mesh(track(new T.CylinderGeometry(0.74, 0.84, 0.2, 6)), matAnodized);
        worldGroup.add(plinth);

        const ringMat = track(
          new T.MeshStandardMaterial({
            color: 0x3b4440,
            emissive: 0xd4ff00,
            emissiveIntensity: 0.45,
            metalness: 0.65,
            roughness: 0.25,
          }),
        );
        const halo = new T.Mesh(track(new T.TorusGeometry(0.76, 0.022, 8, 36)), ringMat);
        halo.rotation.x = Math.PI / 2;
        halo.position.y = 0.12;
        worldGroup.add(halo);

        // Industry-specific miniature 3D architecture
        const heroGroup = new T.Group();
        heroGroup.position.y = 0.56;
        worldGroup.add(heroGroup);

        if (portal === "ecommerce") {
          for (let c = 0; c < 3; c++) {
            const box = new T.Mesh(track(new T.BoxGeometry(0.32, 0.32, 0.32)), c === 1 ? matLime : matTitanium);
            box.position.set((c - 1) * 0.26, c * 0.18 - 0.1, (c % 2) * 0.14);
            heroGroup.add(box);
          }
        } else if (portal === "pharmacy") {
          const capL = new T.Mesh(track(new T.CylinderGeometry(0.16, 0.16, 0.55, 16)), matGlass);
          capL.position.x = -0.18;
          const capR = new T.Mesh(track(new T.CylinderGeometry(0.16, 0.16, 0.68, 16)), matTitanium);
          capR.position.x = 0.18;
          const badge = new T.Mesh(track(new T.BoxGeometry(0.42, 0.12, 0.12)), matLime);
          badge.position.y = 0.28;
          heroGroup.add(capL, capR, badge);
        } else if (portal === "logistics") {
          const c1 = new T.Mesh(track(new T.BoxGeometry(0.52, 0.28, 0.28)), matCeramic);
          const c2 = new T.Mesh(track(new T.BoxGeometry(0.52, 0.28, 0.28)), matTitanium);
          c2.position.y = 0.3;
          const crane = new T.Mesh(track(new T.TorusGeometry(0.46, 0.03, 8, 24, Math.PI)), matLime);
          heroGroup.add(c1, c2, crane);
        } else if (portal === "hr") {
          const coords: Array<[number, number, number]> = [
            [0, 0.28, 0],
            [-0.28, -0.16, 0.15],
            [0.28, -0.16, 0.15],
            [0, -0.16, -0.25],
          ];
          coords.forEach(([x, y, z], ci) => {
            const node = new T.Mesh(track(new T.OctahedronGeometry(ci === 0 ? 0.2 : 0.14, 0)), ci === 0 ? matLime : matChromeBevel);
            node.position.set(x, y, z);
            heroGroup.add(node);
          });
        } else if (portal === "students") {
          const spire = new T.Mesh(track(new T.ConeGeometry(0.28, 0.65, 4)), matTitanium);
          const orbit = new T.Mesh(track(new T.TorusGeometry(0.42, 0.025, 8, 32)), matLime);
          orbit.rotation.x = Math.PI / 3;
          heroGroup.add(spire, orbit);
        } else if (portal === "inventory") {
          for (let r = 0; r < 2; r++) {
            for (let col = 0; col < 2; col++) {
              const crate = new T.Mesh(track(new T.BoxGeometry(0.24, 0.24, 0.24)), (r + col) % 2 === 0 ? matTitanium : matCeramic);
              crate.position.set((col - 0.5) * 0.32, (r - 0.3) * 0.32, 0);
              heroGroup.add(crate);
            }
          }
          const scanner = new T.Mesh(track(new T.BoxGeometry(0.75, 0.03, 0.42)), matLime);
          scanner.position.y = 0.24;
          heroGroup.add(scanner);
        } else {
          // facilities architectural building complex
          const towerA = new T.Mesh(track(new T.BoxGeometry(0.32, 0.72, 0.32)), matCeramic);
          towerA.position.x = -0.16;
          const towerB = new T.Mesh(track(new T.BoxGeometry(0.26, 0.48, 0.26)), matTitanium);
          towerB.position.x = 0.18;
          const spire = new T.Mesh(track(new T.CylinderGeometry(0.02, 0.02, 0.38, 8)), matLime);
          spire.position.set(-0.16, 0.52, 0);
          heroGroup.add(towerA, towerB, spire);
        }

        // Invisible clickable/hoverable bounding sphere
        const hitMesh = new T.Mesh(
          track(new T.SphereGeometry(0.95, 12, 12)),
          track(new T.MeshBasicMaterial({ visible: false })),
        );
        hitMesh.position.y = 0.45;
        hitMesh.userData.portal = portal;
        worldGroup.add(hitMesh);
        interactiveMeshes.push(hitMesh);

        // Curved Conductive Circuit Conduit connecting core socket to this Industry World
        const startPt = new T.Vector3(Math.cos(angle) * 2.1, -1.06, Math.sin(angle) * 2.1);
        const midPt1 = new T.Vector3(Math.cos(angle) * 3.4, -1.35, Math.sin(angle) * 3.4);
        const midPt2 = new T.Vector3(Math.cos(angle) * 4.4, -1.28, Math.sin(angle) * 4.4);
        const endPt = new T.Vector3(Math.cos(angle) * (radius - 0.72), -1.12, Math.sin(angle) * (radius - 0.72));
        const curve = new T.CatmullRomCurve3([startPt, midPt1, midPt2, endPt]);

        const circuitMat = track(createCircuitPulseMaterial(T, 0x1c2228, 0xd4ff00));
        const conduit = new T.Mesh(track(new T.TubeGeometry(curve, 32, 0.042, 8, false)), circuitMat);
        root.add(conduit);

        // Luminous traveling signal packet along conduit
        const packetMesh = new T.Mesh(track(new T.SphereGeometry(0.09, 10, 10)), matLime);
        root.add(packetMesh);

        worldNodes.push({
          portal,
          group: worldGroup,
          heroMesh: heroGroup,
          hitMesh,
          circuitMat,
          packetMesh,
          curve,
          ringMat,
          angle,
        });
      });

      // GPU-accelerated Atmospheric Particle Field
      let particlePoints: THREE.Points | null = null;
      let particleMat: THREE.ShaderMaterial | null = null;
      if (quality.particles > 0) {
        const count = quality.particles;
        const pGeom = track(new T.BufferGeometry());
        const positions = new Float32Array(count * 3);
        const scales = new Float32Array(count);
        const seeds = new Float32Array(count);
        const colors = new Float32Array(count * 3);
        const lime = new T.Color(0xd4ff00);
        const green = new T.Color(0x83ff42);
        const silver = new T.Color(0x9299a3);

        for (let i = 0; i < count; i++) {
          const r = 2.6 + Math.random() * 11.5;
          const theta = Math.random() * Math.PI * 2;
          positions[i * 3] = Math.cos(theta) * r;
          positions[i * 3 + 1] = (Math.random() - 0.45) * 6.5;
          positions[i * 3 + 2] = Math.sin(theta) * r;
          scales[i] = 0.6 + Math.random() * 1.4;
          seeds[i] = Math.random();
          const c = i % 7 === 0 ? lime : i % 11 === 0 ? green : silver;
          colors[i * 3] = c.r;
          colors[i * 3 + 1] = c.g;
          colors[i * 3 + 2] = c.b;
        }
        pGeom.setAttribute("position", new T.BufferAttribute(positions, 3));
        pGeom.setAttribute("aScale", new T.BufferAttribute(scales, 1));
        pGeom.setAttribute("aSeed", new T.BufferAttribute(seeds, 1));
        pGeom.setAttribute("aColor", new T.BufferAttribute(colors, 3));
        particleMat = track(createParticleFieldMaterial(T));
        particleMat.uniforms.uPixelRatio.value = quality.dpr;
        particlePoints = new T.Points(pGeom, particleMat);
        scene.add(particlePoints);
      }

      // Optional Selective Bloom Postprocessing
      let composer: { render: () => void; setSize: (w: number, h: number) => void; dispose: () => void } | null = null;
      let bloomEnabled = quality.postprocessing;
      if (bloomEnabled) {
        try {
          const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
            import("three/examples/jsm/postprocessing/EffectComposer.js"),
            import("three/examples/jsm/postprocessing/RenderPass.js"),
            import("three/examples/jsm/postprocessing/UnrealBloomPass.js"),
            import("three/examples/jsm/postprocessing/OutputPass.js"),
          ]);
          if (!disposed) {
            const c = new EffectComposer(renderer);
            c.addPass(new RenderPass(scene, camera));
            const bloom = new UnrealBloomPass(new T.Vector2(host.clientWidth || 1, host.clientHeight || 1), quality.bloomStrength, 0.55, 0.82);
            c.addPass(bloom);
            c.addPass(new OutputPass());
            composer = c;
          }
        } catch {
          bloomEnabled = false;
        }
      }

      // Pointer & Raycaster Interactions
      const raycaster = new T.Raycaster();
      const pointerNdc = new T.Vector2(99, 99);
      let pointerPxX = 0;
      let pointerPxY = 0;
      let currentHover: PortalId | null = null;
      let pointerMoved = false;

      const onPointerMove = (e: PointerEvent) => {
        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        pointerPxX = (e.clientX - rect.left) / rect.width - 0.5;
        pointerPxY = (e.clientY - rect.top) / rect.height - 0.5;
        pointerMoved = true;
      };

      const onClick = () => {
        if (!currentHover) return;
        omegaAudio.playPulse(420, 0.08, 0.025);
        onSelectPortal?.(currentHover);
      };

      canvas.addEventListener("pointermove", onPointerMove, { passive: true });
      canvas.addEventListener("click", onClick);

      const resize = () => {
        const rect = host.getBoundingClientRect();
        const w = Math.max(1, Math.round(rect.width));
        const h = Math.max(1, Math.round(rect.height));
        renderer.setPixelRatio(quality.dpr);
        renderer.setSize(w, h, false);
        composer?.setSize(w, h);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      };
      resize();
      window.addEventListener("resize", resize);

      let visible = true;
      const observer = new IntersectionObserver(([entry]) => {
        visible = entry?.isIntersecting ?? true;
      });
      observer.observe(host);

      let raf = 0;
      let smoothScroll = 0;
      let lastTime = performance.now();
      let slowFrames = 0;
      let lastTelemetryAt = 0;
      const tmpPos = new T.Vector3();

      const animate = (now: number) => {
        raf = requestAnimationFrame(animate);
        if (!visible || document.hidden) {
          lastTime = now;
          return;
        }
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        // Automatic FPS safety downscale
        if (bloomEnabled && dt > 0.044) {
          slowFrames++;
          if (slowFrames > 22) bloomEnabled = false;
        } else {
          slowFrames = 0;
        }

        const timeSec = now * 0.001;
        const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const targetScroll = scrollDriven ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0.42;
        smoothScroll += (targetScroll - smoothScroll) * Math.min(1, dt * 6);

        // Phase & activity drive speed + emissive accent (real runtime state vs calm idle)
        const livePhase = phaseRef.current;
        const activityFactor =
          livePhase === "processing" || livePhase === "uploading"
            ? 1.0
            : livePhase === "validating"
              ? 0.78
              : livePhase === "completed"
                ? 0.65
                : 0.35;

        const phaseHex = livePhase === "failed" ? 0xff5a4f : livePhase === "paused" ? 0xffb347 : 0xd4ff00;
        matLime.color.setHex(phaseHex);
        matLime.emissive.setHex(phaseHex);
        matHologram.uniforms.uTime.value = timeSec;
        matHologram.uniforms.uTint.value.setHex(phaseHex);

        // Reversible 12-scene Scroll Choreography
        // Scene 0..11: Peak processor explosion happens around 0.28..0.62, reassembles by 0.85
        const explodeCurve = Math.sin(Math.min(1, Math.max(0, (smoothScroll - 0.12) / 0.68)) * Math.PI);
        const activeLayerIndex = Math.min(
          CORE_LAYERS.length - 1,
          Math.floor(smoothScroll * CORE_LAYERS.length * 1.1) % CORE_LAYERS.length,
        );

        layerNodes.forEach((node, idx) => {
          const offsetFromCenter = idx - 3.5;
          node.group.position.y = node.baseY + offsetFromCenter * explodeCurve * 0.28;
          node.group.rotation.y += dt * node.spin * (0.4 + activityFactor);
          const isHighlightedLayer = idx === activeLayerIndex || livePhase === "processing";
          node.ringMat.emissive.setHex(phaseHex);
          node.ringMat.emissiveIntensity += ((isHighlightedLayer ? 1.45 : 0.22) - node.ringMat.emissiveIntensity) * Math.min(1, dt * 5);
        });

        gimbalRingA.rotation.z += dt * (0.28 + activityFactor * 0.3);
        gimbalRingB.rotation.x -= dt * (0.22 + activityFactor * 0.2);

        // Camera Dolly, Isometric Orbit & Subtle Banking
        const orbitAngle = smoothScroll * Math.PI * 1.25 + pointerPxX * 0.28;
        const dollyRadius =
          smoothScroll < 0.45
            ? 11.4 - smoothScroll * 6.5 // Dolly in towards exploded core
            : smoothScroll < 0.78
              ? 8.5 + (smoothScroll - 0.45) * 14 // Wide isometric panorama of 7 Industry Worlds
              : 13.1 - (smoothScroll - 0.78) * 9; // Final heroic close reveal
        const camHeight =
          smoothScroll < 0.45
            ? 3.4 - smoothScroll * 2.2
            : smoothScroll < 0.78
              ? 2.4 + (smoothScroll - 0.45) * 11
              : 6.0 - (smoothScroll - 0.78) * 8;

        const targetCamX = Math.sin(orbitAngle) * dollyRadius;
        const targetCamZ = Math.cos(orbitAngle) * dollyRadius;
        camera.position.x += (targetCamX - camera.position.x) * Math.min(1, dt * 4.5);
        camera.position.y += (camHeight - pointerPxY * 1.1 - camera.position.y) * Math.min(1, dt * 4.5);
        camera.position.z += (targetCamZ - camera.position.z) * Math.min(1, dt * 4.5);
        lookTarget.y += (explodeCurve * 0.25 - lookTarget.y) * Math.min(1, dt * 4);
        camera.lookAt(lookTarget);

        // Raycast 7 Industry Worlds only when pointer moved
        if (pointerMoved) {
          pointerMoved = false;
          raycaster.setFromCamera(pointerNdc, camera);
          const hits = raycaster.intersectObjects(interactiveMeshes, false);
          const nextHover = (hits[0]?.object?.userData?.portal as PortalId | undefined) ?? null;
          if (nextHover !== currentHover) {
            currentHover = nextHover;
            setHoveredWorld(nextHover);
            canvas.style.cursor = nextHover ? "pointer" : "default";
            if (nextHover) omegaAudio.playPulse(340, 0.045, 0.015);
          }
        }

        const focusPortal = activePortalRef.current ?? currentHover;
        worldNodes.forEach((node, idx) => {
          const highlighted = focusPortal === node.portal;
          node.heroMesh.rotation.y += dt * (highlighted ? 1.35 : 0.42);
          node.heroMesh.position.y = 0.56 + Math.sin(timeSec * 1.8 + idx) * (highlighted ? 0.1 : 0.04);
          node.ringMat.emissive.setHex(phaseHex);
          node.ringMat.emissiveIntensity += ((highlighted ? 1.8 : 0.4) - node.ringMat.emissiveIntensity) * Math.min(1, dt * 6);
          node.circuitMat.uniforms.uTime.value = timeSec;
          node.circuitMat.uniforms.uActivity.value = activityFactor;
          node.circuitMat.uniforms.uHighlight.value += ((highlighted ? 1.0 : 0.0) - node.circuitMat.uniforms.uHighlight.value) * Math.min(1, dt * 6);
          node.circuitMat.uniforms.uPulseColor.value.setHex(phaseHex);

          // Traveling data packet along circuit pathway (core -> industry or back)
          const t = (timeSec * (highlighted ? 0.52 : 0.24) + idx * 0.14) % 1;
          node.curve.getPointAt(t, tmpPos);
          node.packetMesh.position.copy(tmpPos);
          const packetScale = highlighted ? 1.45 : 0.85;
          node.packetMesh.scale.setScalar(packetScale);
        });

        if (particleMat) {
          particleMat.uniforms.uTime.value = timeSec;
          particleMat.uniforms.uConverge.value = livePhase === "processing" ? 0.55 : explodeCurve * 0.35;
        }

        if (now - lastTelemetryAt > 180) {
          lastTelemetryAt = now;
          const sceneIndex = Math.min(11, Math.floor(smoothScroll * 12));
          onTelemetry?.({ sceneIndex, activeLayer: activeLayerIndex, hoveredPortal: currentHover });
        }

        if (bloomEnabled && composer) {
          composer.render();
        } else {
          renderer.render(scene, camera);
        }
      };

      setWebglReady(true);
      raf = requestAnimationFrame(animate);

      cleanup = () => {
        cancelAnimationFrame(raf);
        observer.disconnect();
        window.removeEventListener("resize", resize);
        canvas.removeEventListener("pointermove", onPointerMove);
        canvas.removeEventListener("click", onClick);
        composer?.dispose();
        envTarget?.dispose();
        disposables.forEach((item) => item.dispose());
        renderer.dispose();
      };
    })().catch(() => {
      setWebglReady(false);
    });

    return () => {
      disposed = true;
      cleanup();
    };
  }, [scrollDriven, qualityOverride, onSelectPortal, onTelemetry]);

  const hoveredDef = hoveredWorld ? portals[hoveredWorld] : null;

  return (
    <div ref={hostRef} className={`omega-canvas-host relative h-full w-full select-none ${className}`}>
      {!webglReady && (
        <div className="omega-fallback" aria-hidden="true">
          <div className="core-fallback">
            <i />
            <i />
            <i />
            <b />
          </div>
        </div>
      )}
      <canvas ref={canvasRef} className="block h-full w-full" aria-label="IntentOS 3D Intelligence Ecosystem" />
      {hoveredDef && (
        <div className="pointer-events-none absolute bottom-6 left-1/2 z-10 -translate-x-1/2 rounded-full border border-[#D4FF00]/45 bg-[#050607]/90 px-4 py-1.5 text-xs tracking-wider text-[#F4F6F8] shadow-lg backdrop-blur-md">
          <span className="text-[#D4FF00]">●</span> {hoveredDef.industry.toUpperCase()} · {hoveredDef.title} — Click module to open portal
        </div>
      )}
    </div>
  );
}
