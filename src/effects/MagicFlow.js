import * as THREE from 'three';
import { clamp } from '../utils/math.js';
import { makeGlowTexture } from '../utils/textures.js';

/**
 * 点星后的魔法反馈：星芒爆发 + 两道扩散光环 + 沿树冠下行的金色光流。
 * 单独成模块，是因为它必须能在任意时刻被销毁而不影响主循环。
 */

const burstVertex = /* glsl */ `
  attribute vec3 aDir;
  attribute float aSpeed;
  attribute float aDelay;
  attribute float aSize;
  attribute float aSeed;

  uniform float uProgress;
  uniform float uScale;
  uniform vec3 uOrigin;

  varying float vAlpha;
  varying float vSeed;

  void main() {
    float t = clamp((uProgress - aDelay) * 1.45, 0.0, 1.0);
    vec3 p = uOrigin + aDir * (aSpeed * t * 2.4);
    p.y -= t * t * 3.4;
    p.x += sin(aSeed * 6.28 + t * 4.0) * 0.12 * t;
    p.z += cos(aSeed * 4.71 + t * 4.0) * 0.12 * t;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z) * (1.0 - t * 0.55), 1.0, 26.0);
    vAlpha = pow(1.0 - t, 1.6);
    vSeed = aSeed;
    gl_Position = projectionMatrix * mv;
  }
`;

const burstFragment = /* glsl */ `
  precision highp float;
  varying float vAlpha;
  varying float vSeed;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = length(d);
    if (r > 0.5) discard;
    float core = smoothstep(0.5, 0.0, r);
    vec3 color = mix(vec3(1.0, 0.72, 0.36), vec3(1.0, 0.94, 0.78), vSeed);
    gl_FragColor = vec4(color, core * vAlpha);
  }
`;

const flowVertex = /* glsl */ `
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aRadius;
  attribute float aSize;

  uniform float uProgress;
  uniform float uTime;
  uniform float uScale;
  uniform float uHeight;
  uniform float uTopY;

  varying float vAlpha;

  void main() {
    float t = clamp(uProgress * 1.22 - aPhase, 0.0, 1.0);
    float y = uTopY - t * uHeight;
    float angle = aPhase * 6.283 + t * 5.2 * aSpeed + uTime * 0.35;
    float radius = aRadius * (0.86 + 0.14 * sin(t * 9.0 + aPhase * 12.0));
    vec3 p = vec3(cos(angle) * radius, y, sin(angle) * radius);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z), 1.0, 18.0);
    vAlpha = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.82, 1.0, t));
    gl_Position = projectionMatrix * mv;
  }
`;

const flowFragment = /* glsl */ `
  precision highp float;
  varying float vAlpha;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = length(d);
    if (r > 0.5) discard;
    float core = smoothstep(0.5, 0.0, r);
    gl_FragColor = vec4(vec3(1.0, 0.82, 0.52) * (0.7 + 1.6 * core), core * vAlpha);
  }
`;

const ringVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ringFragment = /* glsl */ `
  precision highp float;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float band = smoothstep(0.72, 0.98, d) * (1.0 - smoothstep(0.98, 1.0, d));
    gl_FragColor = vec4(vec3(1.0, 0.84, 0.58), band * uOpacity);
  }
`;

export function createMagicFlow({ topY, baseY, height, touch = false }) {
  const group = new THREE.Group();
  group.name = 'magic-flow';
  const glowTexture = makeGlowTexture(128);

  // ---- burst ------------------------------------------------------------
  const burstCount = touch ? 190 : 380;
  const burstGeometry = new THREE.BufferGeometry();
  const positions = new Float32Array(burstCount * 3);
  const dirs = new Float32Array(burstCount * 3);
  const speeds = new Float32Array(burstCount);
  const delays = new Float32Array(burstCount);
  const sizes = new Float32Array(burstCount);
  const seeds = new Float32Array(burstCount);

  for (let i = 0; i < burstCount; i += 1) {
    const theta = Math.random() * Math.PI * 2;
    const y = Math.random() * 2 - 1;
    const r = Math.sqrt(1 - y * y);
    dirs[i * 3] = Math.cos(theta) * r;
    dirs[i * 3 + 1] = y * 0.7 + 0.32;
    dirs[i * 3 + 2] = Math.sin(theta) * r;
    speeds[i] = 0.35 + Math.random() * 1.1;
    delays[i] = Math.random() * 0.16;
    sizes[i] = 0.05 + Math.random() * 0.075;
    seeds[i] = Math.random();
  }
  burstGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  burstGeometry.setAttribute('aDir', new THREE.BufferAttribute(dirs, 3));
  burstGeometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
  burstGeometry.setAttribute('aDelay', new THREE.BufferAttribute(delays, 1));
  burstGeometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  burstGeometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  const burstMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uScale: { value: 900 },
      uOrigin: { value: new THREE.Vector3(0, topY, 0) },
    },
    vertexShader: burstVertex,
    fragmentShader: burstFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const burst = new THREE.Points(burstGeometry, burstMaterial);
  burst.frustumCulled = false;
  group.add(burst);

  // ---- flow -------------------------------------------------------------
  const flowCount = touch ? 240 : 520;
  const flowGeometry = new THREE.BufferGeometry();
  const flowPositions = new Float32Array(flowCount * 3);
  const flowPhase = new Float32Array(flowCount);
  const flowSpeed = new Float32Array(flowCount);
  const flowRadius = new Float32Array(flowCount);
  const flowSize = new Float32Array(flowCount);
  for (let i = 0; i < flowCount; i += 1) {
    flowPhase[i] = Math.random() * 0.55;
    flowSpeed[i] = 0.7 + Math.random() * 0.9;
    flowRadius[i] = 0.35 + Math.random() * 2.9;
    flowSize[i] = 0.05 + Math.random() * 0.09;
  }
  flowGeometry.setAttribute('position', new THREE.BufferAttribute(flowPositions, 3));
  flowGeometry.setAttribute('aPhase', new THREE.BufferAttribute(flowPhase, 1));
  flowGeometry.setAttribute('aSpeed', new THREE.BufferAttribute(flowSpeed, 1));
  flowGeometry.setAttribute('aRadius', new THREE.BufferAttribute(flowRadius, 1));
  flowGeometry.setAttribute('aSize', new THREE.BufferAttribute(flowSize, 1));
  const flowMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uTime: { value: 0 },
      uScale: { value: 900 },
      uHeight: { value: height },
      uTopY: { value: topY },
    },
    vertexShader: flowVertex,
    fragmentShader: flowFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const flow = new THREE.Points(flowGeometry, flowMaterial);
  flow.frustumCulled = false;
  group.add(flow);

  // ---- shockwave rings --------------------------------------------------
  const ringGeometry = new THREE.PlaneGeometry(1, 1);
  const rings = [];
  for (let i = 0; i < 2; i += 1) {
    const material = new THREE.ShaderMaterial({
      uniforms: { uOpacity: { value: 0 } },
      vertexShader: ringVertex,
      fragmentShader: ringFragment,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(ringGeometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = topY - 0.1 - i * 0.55;
    mesh.visible = false;
    group.add(mesh);
    rings.push({ mesh, material, delay: i * 0.22 });
  }

  // ---- a soft halo puff at the crown ------------------------------------
  const puffMaterial = new THREE.SpriteMaterial({
    map: glowTexture,
    color: '#ffd79b',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const puff = new THREE.Sprite(puffMaterial);
  puff.position.set(0, topY, 0);
  puff.scale.set(5, 5, 1);
  group.add(puff);

  let active = false;
  let clock = 0;
  let duration = 2.2;

  return {
    group,
    get active() {
      return active;
    },
    trigger() {
      active = true;
      clock = 0;
      group.visible = true;
      burstMaterial.uniforms.uProgress.value = 0;
      flowMaterial.uniforms.uProgress.value = 0;
      rings.forEach((ring) => {
        ring.mesh.visible = true;
        ring.mesh.scale.setScalar(0.6);
      });
    },
    stop() {
      active = false;
      group.visible = false;
      rings.forEach((ring) => {
        ring.mesh.visible = false;
      });
    },
    update(dt, time, viewScale) {
      if (!active) return;
      clock += dt;
      const p = clamp(clock / duration, 0, 1);
      burstMaterial.uniforms.uProgress.value = p * 1.35;
      burstMaterial.uniforms.uScale.value = viewScale;
      flowMaterial.uniforms.uProgress.value = p;
      flowMaterial.uniforms.uTime.value = time;
      flowMaterial.uniforms.uScale.value = viewScale;

      rings.forEach((ring) => {
        const t = clamp((clock - ring.delay) / 1.15, 0, 1);
        ring.material.uniforms.uOpacity.value = t > 0 && t < 1 ? (1 - t) * 0.55 : 0;
        ring.mesh.scale.setScalar(0.6 + t * 6.4);
        if (t >= 1) ring.mesh.visible = false;
      });

      puffMaterial.opacity = Math.max(0, 0.55 * (1 - clock / 0.75));
      puff.scale.setScalar(4.6 + clock * 2.2);

      if (clock > duration) {
        active = false;
        group.visible = false;
      }
    },
    dispose() {
      burstGeometry.dispose();
      burstMaterial.dispose();
      flowGeometry.dispose();
      flowMaterial.dispose();
      ringGeometry.dispose();
      rings.forEach((ring) => ring.material.dispose());
      glowTexture.dispose();
      puffMaterial.dispose();
    },
    // 防止未使用变量被摇树误删：保留基准高度供调试面板读取
    baseline: { topY, baseY, height },
  };
}
