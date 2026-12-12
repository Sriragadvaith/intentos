"use client";

import { useEffect, useRef, useState } from "react";
import { resolveQualityProfile, type QualityTier } from "./quality";
import { createCircuitPulseMaterial } from "./shaders";

export default function ExplanationScene({
  kind,
  step,
  playing,
  reduced,
  quality,
  wireframe,
}: {
  kind: string;
  step: number;
  playing: boolean;
  reduced: boolean;
  quality: QualityTier;
  wireframe: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const state = useRef({ step, playing });
  state.current = { step, playing };
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let disposed = false;
    let cleanup = () => {};
    setReady(false);
    const profile = resolveQualityProfile(quality);
    if (reduced || !profile.webglEnabled) return;
    void import("three")
      .then((T) => {
        if (disposed) return;
        let renderer: InstanceType<typeof T.WebGLRenderer>;
        try {
          const canvas = document.createElement("canvas");
          const context = canvas.getContext("webgl2", {
            antialias: profile.dpr > 1,
            alpha: true,
          });
          if (!context) return;
          renderer = new T.WebGLRenderer({
            canvas,
            context,
            antialias: profile.dpr > 1,
            alpha: true,
          });
        } catch {
          return;
        }
        renderer.setPixelRatio(profile.dpr);
        element.appendChild(renderer.domElement);
        const scene = new T.Scene();
        const camera = new T.PerspectiveCamera(38, 1, 0.1, 100);
        camera.position.set(8, 7, 10);
        scene.add(new T.HemisphereLight(0xaeefff, 0x151524, 3));
        const light = new T.DirectionalLight(0xffffff, 5);
        light.position.set(2, 8, 4);
        scene.add(light);
        const root = new T.Group();
        scene.add(root);
        const metal = new T.MeshStandardMaterial({
          color: 0x333d4a,
          metalness: 0.8,
          roughness: 0.3,
          wireframe,
        });
        const cyan = new T.MeshStandardMaterial({
          color: 0x64e7ef,
          emissive: 0x148a99,
          emissiveIntensity: 1.6,
          wireframe,
        });
        const red = new T.MeshStandardMaterial({
          color: 0xff5168,
          emissive: 0xb51c35,
          wireframe,
        });
        const glass = new T.MeshPhysicalMaterial({
          color: 0x7fdbe4,
          transparent: true,
          opacity: 0.16,
          metalness: 0.2,
          roughness: 0.1,
          wireframe,
        });
        const circuit = createCircuitPulseMaterial(T, 0x16252b, 0x64e7ef);
        const cube = new T.BoxGeometry(1, 1, 1);
        const ring = new T.TorusGeometry(0.65, 0.06, 8, 36);
        const ivory = new T.MeshStandardMaterial({
          color: 0xe1e8ef,
          metalness: 0.32,
          roughness: 0.34,
          wireframe,
        });
        const amber = new T.MeshBasicMaterial({ color: 0xffb456, wireframe });
        const keyLight = new T.PointLight(0x68dfff, 38, 12);
        keyLight.position.set(0, 3, -2);
        scene.add(keyLight);
        const moving: ((t: number) => void)[] = [];
        const nodes: InstanceType<typeof T.Group>[] = [];
        function box(
          parent: InstanceType<typeof T.Group>,
          x: number,
          y: number,
          z: number,
          w: number,
          h: number,
          d: number,
          material: import("three").Material = metal,
        ) {
          const mesh = new T.Mesh(cube, material);
          mesh.position.set(x, y, z);
          mesh.scale.set(w, h, d);
          parent.add(mesh);
          return mesh;
        }

        const isRecorder = kind === "recorder";
        const isWorkflow = kind === "workflows" || kind === "datasets";
        const gateway = !isRecorder && !isWorkflow;
        if (gateway) {
          for (const [radius, y, material] of [
            [4.35, -0.45, metal],
            [4.15, -0.29, cyan],
            [4.08, -0.18, metal],
          ] as const) {
            const disk = new T.Mesh(
              new T.CylinderGeometry(radius, radius, 0.16, 64),
              material,
            );
            disk.position.y = y;
            root.add(disk);
          }
        } else {
          box(root, 0, -0.34, 0, 9, 0.33, 5);
          for (const side of [-1, 1]) {
            box(root, 0, -0.13, side * 2.3, 8.8, 0.06, 0.05, cyan);
            for (let j = 0; j < 24; j++)
              box(
                root,
                j * 0.35 - 4,
                -0.12,
                side * 2.12,
                0.04,
                0.045,
                j % 4 === 0 ? 0.2 : 0.1,
                ivory,
              );
          }
        }
        const focus = [
          "ecommerce",
          "pharmacy",
          "logistics",
          "hr",
          "students",
          "inventory",
          "facilities",
        ].indexOf(kind);
        for (let i = 0; i < (isRecorder ? 5 : 7); i++) {
          const group = new T.Group();
          root.add(group);
          nodes.push(group);
          const angle = ((i - Math.max(0, focus)) / 7) * Math.PI * 2 + 1.15;
          group.position.set(
            isWorkflow || isRecorder
              ? (i - (isRecorder ? 2 : 3)) * 1.2
              : Math.cos(angle) * 3,
            0,
            isWorkflow || isRecorder ? (i % 2) * 0.7 : Math.sin(angle) * 3,
          );
          box(group, 0, 0.15, 0, 1.15, 0.3, 1.1);
          if (isRecorder) {
            box(group, 0, 1, 0, 1.1, 1.4, 0.08, glass);
            box(group, 0, 0.75, 0.08, 0.7, 0.05, 0.07, cyan);
            box(group, -0.3, 1.1, 0.08, 0.09, 0.09, 0.09, red);
          } else if (isWorkflow) {
            box(group, 0, 0.55, 0, 0.7, 0.45, 0.7);
            box(group, 0, 0.82, 0, 0.5, 0.05, 0.5, cyan);
            for (let j = 0; j < 4; j++)
              box(group, -0.48 + j * 0.3, 0.35, 0.65, 0.08, 0.08, 0.25, cyan);
            if (kind === "datasets") group.position.z = 1;
          } else {
            const industry = i;
            const arch = new T.Mesh(ring, i === focus ? amber : cyan);
            arch.position.set(0, 0.85, -0.45);
            arch.scale.setScalar(1.32);
            group.add(arch);
            if (i === 1) {
              box(group, 0, 1.52, 0, 0.57, 0.16, 0.15, ivory);
              box(group, 0, 1.52, 0, 0.16, 0.57, 0.15, ivory);
              for (const y of [0.28, 0.6, 0.92])
                box(group, 0, y, 0, 1.1, 0.05, 0.65, metal);
            }
            if (i === 5) {
              for (let j = 0; j < 8; j++)
                box(
                  group,
                  -0.36 + j * 0.1,
                  0.53,
                  0.27,
                  j % 3 === 0 ? 0.07 : 0.025,
                  0.21,
                  0.03,
                  ivory,
                );
              const beam = box(group, 0, 1, 0.32, 1, 0.035, 0.03, red);
              moving.push(
                (t) => (beam.position.y = 0.8 + Math.sin(t * 3) * 0.39),
              );
            }
            if (i === 2) {
              const cargo = box(group, 0, 0.53, 0.49, 0.46, 0.31, 0.28, amber);
              moving.push((t) => (cargo.position.x = Math.sin(t * 1.7) * 0.46));
            }
            if (i === 3)
              for (let j = -1; j <= 1; j++) {
                const head = new T.Mesh(
                  new T.SphereGeometry(0.13, 10, 8),
                  ivory,
                );
                head.position.set(j * 0.35, j === 0 ? 1.36 : 0.91, 0);
                group.add(head);
              }
            if (i === 4) {
              for (let j = -2; j <= 2; j++)
                box(group, j * 0.19, 0.64, 0.38, 0.09, 0.78, 0.12, ivory);
              for (const side of [-1, 1])
                box(
                  group,
                  side * 0.21,
                  1.55,
                  0,
                  0.45,
                  0.065,
                  0.44,
                  ivory,
                ).rotation.z = side * 0.35;
            }
            if (i === 6)
              for (let j = 0; j < 5; j++)
                box(
                  group,
                  -0.2,
                  0.4 + j * 0.17,
                  0.34,
                  0.32,
                  0.055,
                  0.03,
                  amber,
                );
            if (i === 0) {
              const parcel = box(group, 0, 1.34, 0, 0.49, 0.49, 0.49, amber);
              moving.push((t) => (parcel.rotation.y = t));
              for (let j = -2; j <= 2; j++)
                box(group, j * 0.17, 0.62, 0.34, 0.04, 0.48, 0.04, ivory);
            }
            if (industry === 1 || industry === 5) {
              for (let a = 0; a < 3; a++)
                for (let b = 0; b < 2; b++)
                  box(
                    group,
                    -0.32 + b * 0.6,
                    0.4 + a * 0.32,
                    0,
                    0.4,
                    0.25,
                    0.5,
                    a === 2 ? cyan : metal,
                  );
            } else if (industry === 2) {
              box(group, 0, 0.5, 0, 0.95, 0.5, 0.6);
              box(group, 0.4, 0.85, 0, 0.2, 0.15, 0.6, cyan);
            } else if (industry === 3) {
              for (let a = 0; a < 3; a++)
                box(
                  group,
                  (a - 1) * 0.35,
                  0.55 + (a === 1 ? 0.4 : 0),
                  0,
                  0.22,
                  0.4,
                  0.22,
                  cyan,
                );
            } else if (industry === 4) {
              box(group, 0, 0.6, 0, 0.9, 0.8, 0.7);
              const roof = box(group, 0, 1.12, 0, 0.8, 0.15, 0.9, cyan);
              roof.rotation.z = 0.18;
            } else if (industry === 0) {
              box(group, 0, 0.55, 0, 0.5, 0.6, 0.5, glass);
              box(group, 0, 0.9, 0, 0.8, 0.08, 0.6, cyan);
            } else {
              box(group, -0.2, 0.65, 0, 0.4, 1, 0.65);
              box(group, 0.28, 0.45, 0, 0.35, 0.6, 0.65, glass);
            }
          }
          const halo = new T.Mesh(ring, cyan);
          halo.rotation.x = -Math.PI / 2;
          halo.position.y = 0.03;
          group.add(halo);
          const start = gateway || !i ? new T.Vector3() : nodes[i - 1].position;
          const direction = group.position.clone().sub(start);
          const trace = new T.Mesh(cube, i === focus ? amber : circuit);
          trace.position.copy(start).addScaledVector(direction, 0.5);
          trace.position.y = gateway ? 0.02 : 0.2;
          trace.rotation.y = -Math.atan2(direction.z, direction.x);
          trace.scale.set(direction.length(), 0.04, 0.085);
          root.add(trace);
        }
        if (isRecorder) {
          box(root, -3, 1.2, 1.7, 1.2, 1.5, 1);
          const lens = new T.Mesh(ring, red);
          lens.position.set(-3, 1.2, 2.25);
          root.add(lens);
        }
        if (!isRecorder && !isWorkflow) {
          box(root, 0, 0.35, 0, 1.3, 0.7, 1.3);
          box(root, 0, 0.75, 0, 1, 0.1, 1, cyan);
        }
        if (isRecorder) {
          for (let j = 0; j < 30; j++) {
            const bar = box(
              root,
              j * 0.19 - 2.8,
              0.2,
              -1.3,
              0.07,
              0.1,
              0.07,
              j % 5 ? cyan : red,
            );
            moving.push((t) => {
              bar.scale.y =
                0.13 +
                Math.abs(Math.sin(j * 0.51 + t * 4) * Math.sin(j * 0.28 + t)) *
                  0.92;
            });
          }
          for (const panel of nodes) {
            box(panel, 0, 1.57, 0.06, 1.1, 0.08, 0.05, ivory);
            for (let j = 0; j < 3; j++)
              box(
                panel,
                0.04,
                1.28 - j * 0.16,
                0.09,
                0.55 + j * 0.09,
                0.035,
                0.05,
                ivory,
              );
          }
        }
        const cursor = new T.Mesh(new T.ConeGeometry(0.12, 0.32, 3), cyan);
        cursor.rotation.z = -0.65;
        cursor.visible = isRecorder;
        root.add(cursor);
        const scan = box(
          root,
          0,
          0.7,
          0,
          isRecorder ? 7 : 8,
          0.025,
          0.025,
          cyan,
        );
        const capsules: InstanceType<typeof T.Mesh>[] = [];
        if (isRecorder)
          for (let i = 0; i < 4; i++)
            capsules.push(
              box(root, (i - 1.5) * 1.2, 0.5, 1.4, 0.5, 0.22, 0.3, glass),
            );
        if (kind === "datasets") {
          const file = new T.Group();
          root.add(file);
          file.position.set(-2.7, 1.55, -1.1);
          box(file, 0, 0, 0, 2.2, 2.8, 0.11, glass);
          box(file, 0, 1.12, 0.1, 1.9, 0.19, 0.06, cyan);
          for (let row = 0; row < 5; row++)
            for (let col = 0; col < 4; col++) {
              const cell = box(
                file,
                0,
                0,
                0,
                0.39,
                0.25,
                0.07,
                row === 0 ? amber : ivory,
              );
              moving.push((t) => {
                const stage = state.current.step;
                const spread =
                  stage < 1 ? 0 : stage === 1 ? 0.1 : stage === 2 ? 0.48 : 1;
                cell.position.set(
                  (col - 1.5) * 0.46 + spread * (col + 1) * 1.22,
                  0.62 - row * 0.39,
                  0.12 + spread * 0.8,
                );
                if (stage >= 3)
                  cell.position.z += Math.sin(t * 2 + row * 0.4) * 0.18;
              });
            }
        }
        const particles = new T.InstancedMesh(
          new T.SphereGeometry(0.035, 4, 4),
          cyan,
          32,
        );
        const dummy = new T.Object3D();
        root.add(particles);
        let frame = 0,
          time = 0,
          visible = true,
          last = 0;
        let cameraDistance = 1,
          previousStep = -1,
          transition = 0;
        const resize = new ResizeObserver(() => {
          const w = element.clientWidth;
          const h = element.clientHeight;
          previousStep = -1;
          renderer.setSize(w, h);
          camera.aspect = w / h;
          cameraDistance = Math.max(1, 1.35 / camera.aspect);
          camera.updateProjectionMatrix();
        });
        resize.observe(element);
        const observer = new IntersectionObserver((entries) => {
          visible = entries[0].isIntersecting;
        });
        observer.observe(element);
        const draw = (now: number) => {
          frame = requestAnimationFrame(draw);
          const delta = Math.min((now - last) / 1000, 0.05);
          last = now;
          if (!visible || document.hidden) return;
          const stage = state.current.step;
          if (previousStep !== stage) {
            previousStep = stage;
            transition = 0;
            if (stage === 0) time = 0;
          } else if (!state.current.playing && transition >= 1) return;
          transition = Math.min(1, transition + delta * 2);
          if (state.current.playing) time += delta;
          moving.forEach((update) => update(time));
          red.emissiveIntensity = 1.1 + 0.75 * Math.sin(time * 6);
          circuit.uniforms.uTime.value = time;
          cursor.position.set(
            -2.4 + Math.min(4, state.current.step) * 1.2,
            1.3 + Math.sin(time * 2) * 0.08,
            0.24,
          );
          scan.position.z = Math.sin(time) * 1.5;
          scan.visible = state.current.step > 0;
          capsules.forEach((capsule, i) => {
            capsule.visible = state.current.step >= i + 2;
            capsule.position.y =
              state.current.step >= 6 ? 0.45 : 1 + Math.sin(time + i) * 0.12;
            capsule.position.z = state.current.step >= 6 ? 1.4 : 0.6;
          });
          nodes.forEach((node, i) => {
            const active = gateway
              ? focus === i
              : i ===
                Math.round(
                  (stage * (nodes.length - 1)) / (kind === "datasets" ? 5 : 9),
                );
            const size = active
              ? gateway
                ? 1.45
                : 1.1
              : isWorkflow &&
                  i > Math.round((stage * 6) / (kind === "datasets" ? 5 : 9))
                ? 0.32
                : 1;
            node.scale.lerp(new T.Vector3(size, size, size), transition);
            if (kind === "workflows" && stage === 9) node.rotation.y = 0.18;
            else node.rotation.y = 0;
            node.position.y +=
              ((active ? 0.22 : 0) - node.position.y) * transition;
          });
          for (let i = 0; i < 32; i++) {
            dummy.position.set(
              ((i * 0.29 + time) % 8) - 4,
              0.3 + Math.sin(i) * 0.08,
              1.7,
            );
            dummy.updateMatrix();
            particles.setMatrixAt(i, dummy.matrix);
          }
          particles.instanceMatrix.needsUpdate = true;
          const zoom = focus >= 0 ? 1 - 0.38 * (1 - (1 - transition) ** 3) : 1;
          const orbit = gateway
            ? 0.42 + Math.sin(time * 0.29) * 0.26
            : 0.33 + Math.sin(time * 0.28) * 0.21;
          const radius = (gateway ? 12 : 10.9) * cameraDistance * zoom;
          camera.position.set(
            Math.sin(orbit) * radius,
            radius * (gateway ? 0.83 : 0.54),
            Math.cos(orbit) * radius,
          );
          camera.lookAt(0, 0.55, focus >= 0 ? (2.1 * (1 - zoom)) / 0.38 : 0);
          renderer.render(scene, camera);
        };
        const lost = (event: Event) => {
          event.preventDefault();
          setReady(false);
          cancelAnimationFrame(frame);
        };
        renderer.domElement.addEventListener("webglcontextlost", lost);
        frame = requestAnimationFrame(draw);
        setReady(true);
        cleanup = () => {
          cancelAnimationFrame(frame);
          observer.disconnect();
          resize.disconnect();
          renderer.domElement.removeEventListener("webglcontextlost", lost);
          scene.traverse((object) => {
            if (object instanceof T.Mesh) object.geometry.dispose();
          });
          particles.dispose();
          [metal, cyan, red, glass, circuit, ivory, amber].forEach((m) =>
            m.dispose(),
          );
          renderer.dispose();
          renderer.forceContextLoss();
          renderer.domElement.remove();
        };
      })
      .catch(() => setReady(false));
    return () => {
      disposed = true;
      cleanup();
    };
  }, [kind, reduced, quality, wireframe]);
  return (
    <div className="omega-three-stage" ref={host} aria-hidden="true">
      {!ready && (
        <div className="omega-static-scene">
          <svg width="90%" viewBox="0 0 420 165" fill="none" stroke="currentColor">
            {kind === "recorder" ? <>
              <rect x="36" y="24" width="178" height="112" rx="9"/>
              <path d="M36 45H214M56 64H167M56 80H134M56 96H180M216 78H377"/>
              <circle cx="294" cy="78" r="32" fill="#132830" stroke="#ff546d" strokeWidth="5"/>
              <circle cx="294" cy="78" r="16"/>
              <path d="M134 94l25 13-12 3-5 13Z" fill="currentColor"/>
            </> : kind==="datasets" ? <>
              <path d="M40 20H180V144H40ZM40 51H180M40 82H180M40 113H180M87 20V144M134 20V144M190 82H300L288 71M300 82L288 93"/>
              <rect x="314" y="53" width="60" height="60" rx="7" fill="#193642"/>
            </> : Array.from({length:7},(_,i)=>{
              const angle=i*Math.PI*2/7;
              const x=kind==="workflows"?42+i*56:Math.round(210+142*Math.cos(angle));
              const y=kind==="workflows"?82:Math.round(82+61*Math.sin(angle));
              return <g key={i}>
                <path d={`M210 82L${x} ${y}`}/>
                <rect x={x-17} y={y-15} width="34" height="30" rx="6" fill={i===Math.round(step*6/(kind==="workflows"?9:5))?"#87d5df":"#193642"}/>
              </g>;
            })}
          </svg>
          <small>STATIC ARCHITECTURE / {kind.toUpperCase()}</small>
        </div>
      )}
    </div>
  );
}
