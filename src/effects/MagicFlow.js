import * as THREE from 'three';
import { clamp, makeRandom } from '../utils/math.js';
import { makeGlowTexture, makeFlareTexture } from '../utils/textures.js';
import { profileRadius } from '../world/treeShape.js';

/**
 * V7 五幕魔法
 * ---------------------------------------------------------------------------
 * 不是把 V6 的粒子数翻倍，而是把一次点击拆成有因果的五段：
 *   1. 星光觉醒：星尘向星星收拢，星芒变强。
 *   2. 魔法绽放：多层星芒、扩散光环、带空间深度的爆发。
 *   3. 树体流动：三条贴着树冠轮廓的螺旋光带向下走。
 *   4. 回忆显形：由 Ribbon 在光带之后依次展开照片，魔法只负责余辉。
 *   5. 余韵：光带淡出，留少量金色星尘在树冠附近缓慢飘。
 *
 * 所有 GLSL 的 smoothstep 都使用 edge0 < edge1，避免移动 GPU 上出现
 * 未定义行为。低画质保留完整叙事，只降低粒子数、光带分段和光晕成本。
 */

const chargeVertex = /* glsl */ `
  attribute vec3 aStart;
  attribute float aSize;
  attribute float aSeed;
  uniform float uCharge;
  uniform float uOpacity;
  uniform float uScale;
  uniform float uTopY;
  varying float vAlpha;
  varying float vSeed;

  void main() {
    float delay = aSeed * 0.22;
    float t = smoothstep(0.0, 1.0, clamp((uCharge - delay) / max(0.01, 1.0 - delay), 0.0, 1.0));
    vec2 plane = aStart.xz;
    float radius = length(plane);
    float angle = atan(plane.y, plane.x) + t * (2.2 + aSeed * 2.2);
    float spiralRadius = radius * (1.0 - t);
    vec3 p = vec3(cos(angle) * spiralRadius, mix(aStart.y, uTopY, t), sin(angle) * spiralRadius);
    p.x += sin(aSeed * 31.0 + t * 8.0) * 0.025;
    p.z += cos(aSeed * 17.0 + t * 7.0) * 0.025;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z) * (0.7 + 0.5 * sin(aSeed * 20.0 + t * 8.0)), 1.0, 18.0);
    vAlpha = uOpacity * smoothstep(0.0, 0.08, t) * (0.5 + 0.5 * sin(aSeed * 19.0 + t * 11.0));
    vSeed = aSeed;
    gl_Position = projectionMatrix * mv;
  }
`;

const chargeFragment = /* glsl */ `
  precision highp float;
  varying float vAlpha;
  varying float vSeed;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = length(d);
    if (r > 0.5) discard;
    float core = 1.0 - smoothstep(0.0, 0.5, r);
    vec3 color = mix(vec3(1.0, 0.68, 0.28), vec3(1.0, 0.95, 0.8), vSeed);
    gl_FragColor = vec4(color * (0.8 + core * 1.8), core * vAlpha);
  }
`;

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
    float t = smoothstep(0.0, 1.0, clamp((uProgress - aDelay) / max(0.01, 1.0 - aDelay), 0.0, 1.0));
    vec3 p = uOrigin + aDir * (aSpeed * t * 2.9);
    p.y -= t * t * 2.8;
    p.x += sin(aSeed * 6.28 + t * 5.0) * 0.10 * t;
    p.z += cos(aSeed * 4.71 + t * 4.0) * 0.10 * t;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z) * (1.0 - t * 0.42), 1.0, 24.0);
    vAlpha = pow(1.0 - t, 1.55) * smoothstep(0.0, 0.04, t);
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
    float core = 1.0 - smoothstep(0.0, 0.5, r);
    vec3 color = mix(vec3(1.0, 0.58, 0.20), vec3(1.0, 0.86, 0.58), vSeed);
    gl_FragColor = vec4(color * (0.42 + core * 1.05), core * vAlpha * 0.8);
  }
`;

const ribbonVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ribbonFragment = /* glsl */ `
  precision highp float;
  uniform float uProgress;
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    float head = uProgress * 1.14;
    float lit = smoothstep(head - 0.2, head - 0.05, vUv.x) * (1.0 - smoothstep(head - 0.008, head + 0.012, vUv.x));
    float edge = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.78, 1.0, vUv.y));
    float streak = 0.62 + 0.38 * sin(vUv.x * 52.0 - uTime * 7.0 + vUv.y * 5.0);
    float core = 1.0 - smoothstep(0.0, 0.42, abs(vUv.y - 0.5) * 2.0);
    vec3 color = mix(vec3(0.86, 0.38, 0.06), vec3(1.0, 0.72, 0.28), pow(lit, 2.6));
    float alpha = lit * edge * (0.14 + core * 0.46) * streak * uOpacity;
    float spine = 1.0 - smoothstep(0.0, 0.18, abs(vUv.y - 0.5) * 2.0);
    vec3 col = color * (0.18 + core * 0.24) + vec3(1.0, 0.78, 0.46) * spine * 0.12;
    gl_FragColor = vec4(col, alpha * 0.9);
  }
`;

const trailVertex = /* glsl */ `
  attribute float aT;
  attribute float aSize;
  attribute float aSeed;
  uniform float uProgress;
  uniform float uTime;
  uniform float uScale;
  uniform float uOpacity;
  varying float vAlpha;
  varying float vSeed;

  void main() {
    float head = uProgress * 1.14;
    float lit = smoothstep(head - 0.22, head - 0.04, aT) * (1.0 - smoothstep(head - 0.01, head + 0.015, aT));
    vec3 p = position;
    p.x += sin(aSeed * 18.0 + uTime * 4.0) * 0.018;
    p.y += cos(aSeed * 12.0 + uTime * 3.0) * 0.018;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z) * (0.7 + 0.45 * sin(aSeed * 21.0 + uTime * 5.0)), 1.0, 14.0);
    vAlpha = lit * uOpacity;
    vSeed = aSeed;
    gl_Position = projectionMatrix * mv;
  }
`;

const trailFragment = /* glsl */ `
  precision highp float;
  varying float vAlpha;
  varying float vSeed;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = length(d);
    if (r > 0.5) discard;
    float core = 1.0 - smoothstep(0.0, 0.5, r);
    gl_FragColor = vec4(mix(vec3(1.0, 0.6, 0.22), vec3(1.0, 0.95, 0.8), vSeed) * (0.9 + core), core * vAlpha);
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
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float band = smoothstep(0.80, 0.96, d) * (1.0 - smoothstep(0.96, 1.0, d));
    float soft = 1.0 - smoothstep(0.0, 0.98, d);
    gl_FragColor = vec4(uColor * (0.65 + soft * 0.85), (band * 0.68 + soft * 0.05) * uOpacity);
  }
`;

function qualityPreset(quality, touch) {
  const level = Number(quality) || 2;
  const low = level >= 3;
  const mid = level === 2;
  const scale = low ? 0.48 : mid ? 0.72 : 1;
  return {
    level,
    low,
    chargeCount: Math.round((touch ? 90 : 150) * scale),
    burstCount: Math.round((touch ? 170 : 300) * scale),
    trailCount: Math.round((touch ? 100 : 180) * scale),
    flowCount: Math.round((touch ? 130 : 260) * scale),
    ribbonCount: low ? 2 : 3,
    ribbonSegments: low ? 64 : mid ? 96 : 132,
    ribbonRadial: low ? 4 : 6,
    rings: low ? 2 : 4,
    rays: low ? 4 : 7,
    afterglow: Math.round((touch ? 60 : 110) * scale),
  };
}

function makeCurve(angleOffset, { topY, height }) {
  const points = [];
  const steps = 46;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const fromTop = 1 - t;
    const y = topY - t * (height + 0.08);
    const radius = profileRadius(fromTop) * 1.08 + 0.72 + 0.08 * Math.sin(t * Math.PI * 5 + angleOffset);
    const angle = angleOffset + t * Math.PI * 4.55;
    points.push(new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius));
  }
  return new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5);
}

export function createMagicFlow({
  topY,
  baseY,
  height,
  quality = 2,
  touch = false,
} = {}) {
  const preset = qualityPreset(quality, touch);
  const group = new THREE.Group();
  group.name = 'magic-flow-v7';
  group.visible = false;
  const random = makeRandom(71211);
  const glowTexture = makeGlowTexture(128);
  const flareTexture = makeFlareTexture(256);

  // ---- 1. 星尘汇聚 -------------------------------------------------------
  const chargeGeometry = new THREE.BufferGeometry();
  const chargeStarts = new Float32Array(preset.chargeCount * 3);
  const chargeSizes = new Float32Array(preset.chargeCount);
  const chargeSeeds = new Float32Array(preset.chargeCount);
  for (let i = 0; i < preset.chargeCount; i += 1) {
    const angle = random.range(0, Math.PI * 2);
    const radius = random.range(0.55, 2.8);
    const y = random.range(0.2, 2.8);
    chargeStarts[i * 3] = Math.cos(angle) * radius;
    chargeStarts[i * 3 + 1] = topY - 0.4 + y;
    chargeStarts[i * 3 + 2] = Math.sin(angle) * radius;
    chargeSizes[i] = random.range(0.045, 0.13);
    chargeSeeds[i] = random.next();
  }
  chargeGeometry.setAttribute('position', new THREE.BufferAttribute(chargeStarts, 3));
  chargeGeometry.setAttribute('aStart', new THREE.BufferAttribute(chargeStarts, 3));
  chargeGeometry.setAttribute('aSize', new THREE.BufferAttribute(chargeSizes, 1));
  chargeGeometry.setAttribute('aSeed', new THREE.BufferAttribute(chargeSeeds, 1));
  const chargeMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uCharge: { value: 0 },
      uOpacity: { value: 0 },
      uScale: { value: 900 },
      uTopY: { value: topY },
    },
    vertexShader: chargeVertex,
    fragmentShader: chargeFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const charge = new THREE.Points(chargeGeometry, chargeMaterial);
  charge.frustumCulled = false;
  group.add(charge);

  // ---- 2. 魔法绽放 -------------------------------------------------------
  const burstGeometry = new THREE.BufferGeometry();
  const burstPositions = new Float32Array(preset.burstCount * 3);
  const burstDirs = new Float32Array(preset.burstCount * 3);
  const burstSpeeds = new Float32Array(preset.burstCount);
  const burstDelays = new Float32Array(preset.burstCount);
  const burstSizes = new Float32Array(preset.burstCount);
  const burstSeeds = new Float32Array(preset.burstCount);
  for (let i = 0; i < preset.burstCount; i += 1) {
    const theta = random.range(0, Math.PI * 2);
    const y = random.range(-0.55, 1);
    const length = Math.hypot(1, y);
    burstDirs[i * 3] = (Math.cos(theta) * (1 - Math.abs(y) * 0.36)) / length;
    burstDirs[i * 3 + 1] = (y * 0.8 + 0.18) / length;
    burstDirs[i * 3 + 2] = (Math.sin(theta) * (1 - Math.abs(y) * 0.36)) / length;
    burstSpeeds[i] = random.range(0.38, 1.5);
    burstDelays[i] = random.next() * 0.2;
    burstSizes[i] = random.range(0.045, 0.12);
    burstSeeds[i] = random.next();
  }
  burstGeometry.setAttribute('position', new THREE.BufferAttribute(burstPositions, 3));
  burstGeometry.setAttribute('aDir', new THREE.BufferAttribute(burstDirs, 3));
  burstGeometry.setAttribute('aSpeed', new THREE.BufferAttribute(burstSpeeds, 1));
  burstGeometry.setAttribute('aDelay', new THREE.BufferAttribute(burstDelays, 1));
  burstGeometry.setAttribute('aSize', new THREE.BufferAttribute(burstSizes, 1));
  burstGeometry.setAttribute('aSeed', new THREE.BufferAttribute(burstSeeds, 1));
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

  // 星芒不是贴一张全屏光斑，而是几片很薄、朝向不同的 flare。
  const rays = [];
  for (let i = 0; i < preset.rays; i += 1) {
    const material = new THREE.SpriteMaterial({
      map: flareTexture,
      color: i % 3 === 0 ? '#ffe4af' : '#ffc979',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.set(0, topY, 0);
    sprite.scale.setScalar(4.2);
    group.add(sprite);
    rays.push({
      sprite,
      material,
      angle: (i / preset.rays) * Math.PI * 2 + random.range(-0.2, 0.2),
      speed: random.range(0.7, 1.25),
      size: random.range(2.8, 5.4),
    });
  }

  // 扩散光环：水平面负责“空间扩散”，竖向光环负责“从星星向外打开”。
  const ringGeometry = new THREE.PlaneGeometry(1, 1);
  const rings = [];
  for (let i = 0; i < preset.rings; i += 1) {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uOpacity: { value: 0 },
        uColor: { value: new THREE.Color(i % 2 === 0 ? '#ffd38c' : '#fff0cd') },
      },
      vertexShader: ringVertex,
      fragmentShader: ringFragment,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(ringGeometry, material);
    if (i % 2 === 0) mesh.rotation.x = -Math.PI / 2;
    else mesh.rotation.set(0, 0, (i / preset.rings) * Math.PI + 0.2);
    mesh.position.y = topY - 0.15 - i * 0.36;
    mesh.visible = false;
    mesh.renderOrder = 5;
    group.add(mesh);
    rings.push({ mesh, material, delay: i * 0.11, span: i < 2 ? 1.0 : 1.35 });
  }

  // ---- 3. 沿树冠流动的光带 ----------------------------------------------
  const ribbons = [];
  const ribbonGlows = [];
  const trailPoints = [];
  const trailTs = [];
  const trailSeeds = [];
  const perRibbon = Math.max(1, Math.round(preset.flowCount / preset.ribbonCount));
  for (let i = 0; i < preset.ribbonCount; i += 1) {
    const curve = makeCurve(i * (Math.PI * 2 / preset.ribbonCount) + 0.36, {
      topY,
      height,
    });
    const geometry = new THREE.TubeGeometry(
      curve,
      preset.ribbonSegments,
      (preset.low ? 0.058 : 0.075) + (i % 2) * 0.011,
      preset.ribbonRadial,
      false,
    );
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uProgress: { value: 0 },
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
      vertexShader: ribbonVertex,
      fragmentShader: ribbonFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
    });
    const ribbon = new THREE.Mesh(geometry, material);
    ribbon.renderOrder = 3;
    group.add(ribbon);
    ribbons.push({ mesh: ribbon, material, curve, offset: i * 0.055 });

    // 高、中画质再给光带一层很薄的体积辉光；低画质只保留实心光带，避免填充率。
    if (!preset.low && preset.level === 0) {
      const glowGeometry = new THREE.TubeGeometry(
        curve,
        Math.max(28, Math.round(preset.ribbonSegments * 0.6)),
        0.2,
        4,
        false,
      );
      const glowMaterial = new THREE.ShaderMaterial({
        uniforms: {
          uProgress: { value: 0 },
          uTime: { value: 0 },
          uOpacity: { value: 0 },
        },
        vertexShader: ribbonVertex,
        fragmentShader: ribbonFragment,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const glow = new THREE.Mesh(glowGeometry, glowMaterial);
      glow.renderOrder = 2;
      group.add(glow);
      ribbonGlows.push({ mesh: glow, material: glowMaterial, offset: i * 0.055 });
    }

    for (let n = 0; n < perRibbon; n += 1) {
      const t = (n + random.range(0.15, 0.85)) / perRibbon;
      const point = curve.getPointAt(clamp(t, 0, 1));
      trailPoints.push(point.x + random.range(-0.12, 0.12), point.y, point.z + random.range(-0.12, 0.12));
      trailTs.push(t);
      trailSeeds.push(random.next());
    }
  }

  const trailGeometry = new THREE.BufferGeometry();
  const trailPositions = new Float32Array(trailPoints);
  const trailTsArray = new Float32Array(trailTs);
  const trailSeedsArray = new Float32Array(trailSeeds);
  const trailSizes = new Float32Array(trailTs.length);
  for (let i = 0; i < trailSizes.length; i += 1) trailSizes[i] = random.range(0.035, 0.095);
  trailGeometry.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
  trailGeometry.setAttribute('aT', new THREE.BufferAttribute(trailTsArray, 1));
  trailGeometry.setAttribute('aSeed', new THREE.BufferAttribute(trailSeedsArray, 1));
  trailGeometry.setAttribute('aSize', new THREE.BufferAttribute(trailSizes, 1));
  const trailMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uTime: { value: 0 },
      uScale: { value: 900 },
      uOpacity: { value: 0 },
    },
    vertexShader: trailVertex,
    fragmentShader: trailFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const trails = new THREE.Points(trailGeometry, trailMaterial);
  trails.frustumCulled = false;
  group.add(trails);

  // ---- 4. 余韵星尘（不抢照片） ------------------------------------------
  const afterGeometry = new THREE.BufferGeometry();
  const afterPositions = new Float32Array(preset.afterglow * 3);
  const afterSeeds = new Float32Array(preset.afterglow);
  const afterSizes = new Float32Array(preset.afterglow);
  for (let i = 0; i < preset.afterglow; i += 1) {
    const t = random.next();
    const angle = random.range(0, Math.PI * 2);
    const radius = profileRadius(t) + random.range(0.2, 1.3);
    afterPositions[i * 3] = Math.cos(angle) * radius;
    afterPositions[i * 3 + 1] = baseY + t * height + random.range(-0.2, 0.3);
    afterPositions[i * 3 + 2] = Math.sin(angle) * radius;
    afterSeeds[i] = random.next();
    afterSizes[i] = random.range(0.03, 0.075);
  }
  afterGeometry.setAttribute('position', new THREE.BufferAttribute(afterPositions, 3));
  afterGeometry.setAttribute('aSeed', new THREE.BufferAttribute(afterSeeds, 1));
  afterGeometry.setAttribute('aSize', new THREE.BufferAttribute(afterSizes, 1));
  const afterMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uScale: { value: 900 },
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      attribute float aSize;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uScale;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        p.y += sin(uTime * 0.22 + aSeed * 8.0) * 0.08;
        p.x += cos(uTime * 0.18 + aSeed * 5.0) * 0.04;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z), 1.0, 12.0);
        vAlpha = uOpacity * (0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 1.4 + aSeed * 13.0)));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vAlpha;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float r = length(d);
        if (r > 0.5) discard;
        float core = 1.0 - smoothstep(0.0, 0.5, r);
        gl_FragColor = vec4(vec3(1.0, 0.83, 0.54) * (0.7 + core * 1.5), core * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const afterglow = new THREE.Points(afterGeometry, afterMaterial);
  afterglow.frustumCulled = false;
  group.add(afterglow);

  // ---- 5. 星星附近的一盏局部补光 ----------------------------------------
  const crownLight = new THREE.PointLight('#ffc77a', 0, 9.5, 2);
  crownLight.position.set(0, topY - 0.25, 1.1);
  group.add(crownLight);

  let active = false;
  let clock = 0;
  const duration = 6.9;
  const state = {
    charge: 0,
    burst: 0,
    flow: 0,
    afterglow: 0,
  };

  return {
    group,
    duration,
    preset,
    get active() {
      return active;
    },
    get clock() {
      return clock;
    },
    trigger() {
      active = true;
      clock = 0;
      group.visible = true;
      chargeMaterial.uniforms.uCharge.value = 0;
      chargeMaterial.uniforms.uOpacity.value = 0;
      burstMaterial.uniforms.uProgress.value = 0;
      trailMaterial.uniforms.uProgress.value = 0;
      trailMaterial.uniforms.uOpacity.value = 0;
      rings.forEach((ring) => {
        ring.mesh.visible = true;
        ring.mesh.scale.setScalar(0.2);
      });
      rays.forEach((ray) => {
        ray.sprite.visible = true;
        ray.material.opacity = 0;
      });
      crownLight.intensity = 0;
    },
    stop() {
      active = false;
      clock = 0;
      group.visible = false;
      rings.forEach((ring) => { ring.mesh.visible = false; });
      rays.forEach((ray) => { ray.sprite.visible = false; });
    },
    update(dt, time, viewScale) {
      if (!active) return;
      clock += dt;
      const chargeT = clamp(clock / 0.62, 0, 1);
      const chargeOut = 1 - clamp((clock - 0.54) / 0.22, 0, 1);
      const burstT = clamp((clock - 0.55) / 1.12, 0, 1);
      const flowT = clamp((clock - 1.28) / 2.08, 0, 1);
      const afterT = clamp((clock - 4.7) / 1.4, 0, 1);
      state.charge = chargeT;
      state.burst = burstT;
      state.flow = flowT;
      state.afterglow = afterT;

      chargeMaterial.uniforms.uCharge.value = chargeT;
      chargeMaterial.uniforms.uOpacity.value = chargeOut * 0.8 * (preset.low ? 0.8 : 1);
      chargeMaterial.uniforms.uScale.value = viewScale;
      burstMaterial.uniforms.uProgress.value = burstT;
      burstMaterial.uniforms.uScale.value = viewScale;
      crownLight.intensity = burstT > 0
        ? (1 - Math.min(1, Math.max(0, (clock - 0.55 - 0.9) / 0.8))) * (preset.low ? 3.4 : 7.2)
        : 0;

      rays.forEach((ray, index) => {
        const local = clamp((clock - 0.56 - index * 0.025) / 0.75, 0, 1);
        const fade = 1 - clamp((clock - 1.0) / 0.7, 0, 1);
        ray.material.opacity = local * fade * (preset.low ? 0.22 : 0.35);
        ray.material.rotation = ray.angle + local * 0.6;
        ray.sprite.scale.setScalar(ray.size * (0.48 + local * 1.25));
      });

      rings.forEach((ring, index) => {
        const local = clamp((clock - 0.58 - ring.delay) / ring.span, 0, 1);
        ring.material.uniforms.uOpacity.value = local > 0 && local < 1
          ? Math.sin(Math.PI * local) * (preset.low ? 0.18 : 0.26)
          : 0;
        const scale = 0.2 + local * (preset.low ? 1.05 : 1.38);
        ring.mesh.scale.setScalar(scale);
        if (local >= 1) ring.mesh.visible = false;
      });

      const ribbonOpacity = smoothstep01((clock - 1.22) / 0.4) * (1 - clamp((clock - 4.55) / 1.55, 0, 1));
      ribbons.forEach((ribbon) => {
        const local = clamp(flowT - ribbon.offset, 0, 1);
        ribbon.material.uniforms.uProgress.value = local;
        ribbon.material.uniforms.uTime.value = time;
        ribbon.material.uniforms.uOpacity.value = ribbonOpacity * (preset.low ? 0.62 : 0.72);
        ribbon.mesh.visible = local > 0.001 && ribbonOpacity > 0.01;
      });
      ribbonGlows.forEach((glow) => {
        const local = clamp(flowT - glow.offset, 0, 1);
        glow.material.uniforms.uProgress.value = local;
        glow.material.uniforms.uTime.value = time;
        glow.material.uniforms.uOpacity.value = ribbonOpacity * 0.12;
        glow.mesh.visible = local > 0.001 && ribbonOpacity > 0.01;
      });
      trailMaterial.uniforms.uProgress.value = flowT;
      trailMaterial.uniforms.uTime.value = time;
      trailMaterial.uniforms.uScale.value = viewScale;
      trailMaterial.uniforms.uOpacity.value = ribbonOpacity * (preset.low ? 0.7 : 1);

      afterMaterial.uniforms.uTime.value = time;
      afterMaterial.uniforms.uScale.value = viewScale;
      afterMaterial.uniforms.uOpacity.value = afterT * (0.28 + 0.28 * Math.sin(time * 0.5));
      afterglow.visible = afterT > 0.01;

      if (clock > duration) {
        active = false;
        group.visible = false;
        rings.forEach((ring) => { ring.mesh.visible = false; });
        rays.forEach((ray) => { ray.sprite.visible = false; });
      }
    },
    debug() {
      return {
        active,
        clock: Number(clock.toFixed(2)),
        ...state,
        ribbons: ribbons.length,
        burst: preset.burstCount,
        charge: preset.chargeCount,
        quality: preset.level,
      };
    },
    dispose() {
      chargeGeometry.dispose();
      chargeMaterial.dispose();
      burstGeometry.dispose();
      burstMaterial.dispose();
      ringGeometry.dispose();
      rings.forEach((ring) => ring.material.dispose());
      rays.forEach((ray) => ray.material.dispose());
      ribbons.forEach((ribbon) => {
        ribbon.mesh.geometry.dispose();
        ribbon.material.dispose();
      });
      ribbonGlows.forEach((glow) => {
        glow.mesh.geometry.dispose();
        glow.material.dispose();
      });
      trailGeometry.dispose();
      trailMaterial.dispose();
      afterGeometry.dispose();
      afterMaterial.dispose();
      glowTexture.dispose();
      flareTexture.dispose();
    },
  };
}

function smoothstep01(x) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}
