import type * as THREE from "three";

export function createCircuitPulseMaterial(T: typeof THREE, baseHex = 0x1c2228, pulseHex = 0xd4ff00): THREE.ShaderMaterial {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uActivity: { value: 0.55 },
      uHighlight: { value: 0 },
      uBaseColor: { value: new T.Color(baseHex) },
      uPulseColor: { value: new T.Color(pulseHex) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uActivity;
      uniform float uHighlight;
      uniform vec3 uBaseColor;
      uniform vec3 uPulseColor;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;

      void main() {
        float fresnel = pow(1.0 - abs(dot(normalize(vViewPos), normalize(vNormal))), 2.2);
        float speed = 0.45 + uActivity * 0.75 + uHighlight * 0.65;
        float traceA = fract(vUv.x * 2.5 - uTime * speed);
        float traceB = fract(vUv.x * 2.5 - uTime * speed + 0.5);
        float packetA = smoothstep(0.18, 0.0, abs(traceA - 0.5));
        float packetB = smoothstep(0.12, 0.0, abs(traceB - 0.5));
        float wave = 0.2 + 0.8 * max(packetA, packetB * 0.7);
        float boost = clamp(0.28 + uActivity * 0.45 + uHighlight * 0.85, 0.2, 1.5);
        vec3 col = mix(uBaseColor, uPulseColor, clamp(wave * boost + fresnel * 0.45, 0.0, 1.0));
        float alpha = clamp(0.32 + wave * 0.55 + fresnel * 0.35 + uHighlight * 0.25, 0.25, 0.96);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function createHologramMaterial(T: typeof THREE, tintHex = 0xd4ff00): THREE.ShaderMaterial {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.45 },
      uTint: { value: new T.Color(tintHex) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uTint;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;

      void main() {
        float fresnel = pow(1.0 - abs(dot(normalize(vViewPos), normalize(vNormal))), 2.6);
        float scan = 0.68 + 0.32 * sin(vUv.y * 84.0 - uTime * 3.5);
        float grid = step(0.92, fract(vUv.x * 16.0)) * 0.35;
        float alpha = clamp((fresnel * 0.85 + grid + 0.1) * scan * uOpacity, 0.04, 0.88);
        gl_FragColor = vec4(uTint * (0.85 + fresnel * 0.5), alpha);
      }
    `,
  });
}

export function createParticleFieldMaterial(T: typeof THREE): THREE.ShaderMaterial {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uConverge: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aScale;
      attribute float aSeed;
      attribute vec3 aColor;
      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uConverge;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vColor = aColor;
        vec3 pos = position;
        float angle = uTime * (0.06 + aSeed * 0.08);
        float s = sin(angle);
        float c = cos(angle);
        pos.xz = mat2(c, -s, s, c) * pos.xz;
        pos.y += sin(uTime * 0.45 + aSeed * 12.0) * 0.22;
        pos *= mix(1.0, 0.62, clamp(uConverge, 0.0, 1.0));
        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = clamp(aScale * uPixelRatio * (52.0 / max(1.0, -mvPosition.z)), 1.5, 9.0);
        vAlpha = 0.35 + 0.45 * sin(uTime * 0.9 + aSeed * 6.283);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float dist = length(gl_PointCoord - vec2(0.5));
        if (dist > 0.5) discard;
        float glow = smoothstep(0.5, 0.05, dist);
        gl_FragColor = vec4(vColor, glow * vAlpha);
      }
    `,
  });
}
