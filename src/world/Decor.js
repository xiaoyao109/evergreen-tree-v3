import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { shared } from '../core/shared.js';
import { makeRandom, clamp } from '../utils/math.js';

/**
 * V5 装饰层
 * ---------------------------------------------------------------------------
 * V4 的灯只是很小的点精灵，正常距离几乎看不见。V5 把灯拆成三层：
 *   1. 3D 发光球：有实体大小和灯壳高光，负责近景；
 *   2. 亮核点精灵：负责中远景还能看到的金色光点；
 *   3. 加法混合柔光：负责空气里的光晕。
 * 三者共用树冠包络面上的真实坐标，不做无深度的穿透。
 */

const haloVertex = /* glsl */ `
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aSize;
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uViewScale;
  uniform float uSizeMul;
  uniform float uOpacity;
  uniform float uWaveY;
  uniform float uWaveStrength;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float waveBand = exp(-pow((position.y - uWaveY) / 0.48, 2.0)) * uWaveStrength;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float twinkle = 0.55 + 0.45 * sin(uTime * aSpeed + aPhase);
    gl_PointSize = clamp(aSize * uSizeMul * uViewScale / max(1.0, -mv.z), 2.0, 32.0) * (1.0 + waveBand * 0.12);
    vAlpha = clamp(uOpacity * (0.25 + 0.75 * twinkle) + waveBand * 0.04, 0.0, uOpacity * 1.12 + 0.02);
    vColor = mix(aColor, vec3(1.0, 0.88, 0.62), min(1.0, waveBand * 0.32));
    gl_Position = projectionMatrix * mv;
  }
`;

const haloFragment = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 p = gl_PointCoord - vec2(0.5);
    float d = length(p);
    if (d > 0.5) discard;
    float core = exp(-d * 10.0);
    float halo = exp(-d * 4.2);
    gl_FragColor = vec4(vColor * (0.75 + 1.5 * core), (core * 0.9 + halo * 0.22) * vAlpha);
  }
`;

const ORNAMENT_FAMILIES = {
  gold: {
    color: '#d8a63e',
    metalness: 1,
    roughness: 0.17,
    clearcoat: 0.4,
    envMapIntensity: 1.6,
  },
  glass: {
    color: '#14614c',
    metalness: 0.2,
    roughness: 0.06,
    clearcoat: 1,
    envMapIntensity: 2.3,
  },
  pearl: {
    color: '#d8c6a4',
    metalness: 0.22,
    roughness: 0.42,
    clearcoat: 0.5,
    envMapIntensity: 1.2,
  },
  wine: {
    color: '#6e2430',
    metalness: 0.38,
    roughness: 0.15,
    clearcoat: 0.9,
    envMapIntensity: 1.7,
  },
};

function makeStarShape(outer = 0.11, inner = 0.045) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function makeBellGeometry() {
  const profile = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(0.065, 0.012),
    new THREE.Vector2(0.085, 0.07),
    new THREE.Vector2(0.055, 0.12),
    new THREE.Vector2(0.022, 0.14),
  ];
  const bell = new THREE.LatheGeometry(profile, 14);
  const loop = new THREE.TorusGeometry(0.022, 0.0065, 4, 10);
  loop.translate(0, 0.155, 0);
  const clapper = new THREE.SphereGeometry(0.024, 8, 6);
  clapper.translate(0, 0.035, 0);
  const merged = mergeGeometries(
    [bell, loop, clapper].map((part) => part.toNonIndexed()),
    false,
  );
  bell.dispose();
  loop.dispose();
  clapper.dispose();
  merged.computeVertexNormals();
  return merged;
}

function makePineconeGeometry() {
  const parts = [];
  const body = new THREE.SphereGeometry(0.15, 9, 8);
  body.scale(1, 1.55, 1);
  parts.push(body);
  const dir = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const matrix = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0);
  for (let ring = 0; ring < 4; ring += 1) {
    const y = -0.17 + ring * 0.115;
    const radius = 0.145 - Math.abs(y + 0.02) * 0.16;
    const count = 7 + (ring % 2);
    for (let j = 0; j < count; j += 1) {
      const angle = (j / count) * Math.PI * 2 + ring * 0.55;
      dir.set(Math.cos(angle) * 0.92, -0.28, Math.sin(angle) * 0.92).normalize();
      const scale = new THREE.ConeGeometry(0.034, 0.085, 3, 1);
      scale.translate(0, 0.038, 0);
      quat.setFromUnitVectors(up, dir);
      matrix.compose(
        new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius),
        quat,
        new THREE.Vector3(1, 1, 1),
      );
      scale.applyMatrix4(matrix);
      parts.push(scale);
    }
  }
  const stem = new THREE.CylinderGeometry(0.022, 0.028, 0.08, 5);
  stem.translate(0, 0.26, 0);
  parts.push(stem);
  const merged = mergeGeometries(parts.map((part) => part.toNonIndexed()), false);
  parts.forEach((part) => part.dispose());
  // 归一化到约 1 宽、1.8 高的松果轮廓，实例缩放才有可预期的真实尺寸。
  merged.scale(3.4, 3.4, 3.4);
  merged.computeVertexNormals();
  return merged;
}

function makeBowGeometry() {
  const parts = [];
  // 每一侧两片有宽度的缎带环：不是细圆环，而是带孔椭圆挤出片，
  // 正反面都有可见宽度，近景才会像真正的布艺蝴蝶结。
  for (const side of [-1, 1]) {
    for (let i = 0; i < 2; i += 1) {
      const scale = i === 0 ? 1 : 0.82;
      const shape = new THREE.Shape();
      shape.absellipse(0, 0, 0.19 * scale, 0.115 * scale, 0, Math.PI * 2, false, 0);
      const hole = new THREE.Path();
      hole.absellipse(0, 0, 0.125 * scale, 0.06 * scale, 0, Math.PI * 2, true, 0);
      shape.holes.push(hole);
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.024,
        bevelEnabled: true,
        bevelSize: 0.006,
        bevelThickness: 0.005,
        bevelSegments: 2,
        curveSegments: 24,
        steps: 1,
      });
      geo.translate(0, 0, -0.012);
      geo.rotateZ(side * (0.18 + i * 0.28));
      geo.rotateY(side * (i === 0 ? -0.38 : 0.28));
      geo.rotateX(-0.16 - i * 0.08);
      geo.translate(side * (0.115 + i * 0.025), 0.04 + i * 0.028, i === 0 ? 0.015 : -0.012);
      parts.push(geo);
    }
  }
  // 中央结：略带圆角的布结，体积明显大于缎带厚度。
  const knot = new THREE.SphereGeometry(1, 18, 12);
  knot.scale(0.082, 0.058, 0.055);
  knot.translate(0, 0.045, 0.02);
  parts.push(knot);
  // 两条燕尾：有厚度、末端开 V 口。
  const tailShape = new THREE.Shape();
  tailShape.moveTo(-0.045, 0);
  tailShape.lineTo(0.045, 0);
  tailShape.lineTo(0.062, -0.26);
  tailShape.lineTo(0.018, -0.225);
  tailShape.lineTo(0, -0.285);
  tailShape.lineTo(-0.018, -0.225);
  tailShape.lineTo(-0.062, -0.26);
  tailShape.closePath();
  for (const side of [-1, 1]) {
    const geo = new THREE.ExtrudeGeometry(tailShape, {
      depth: 0.02,
      bevelEnabled: true,
      bevelSize: 0.004,
      bevelThickness: 0.004,
      bevelSegments: 1,
      curveSegments: 4,
      steps: 1,
    });
    geo.translate(0, 0, -0.01);
    geo.rotateZ(side * 0.26);
    geo.rotateY(side * 0.16);
    geo.translate(side * 0.065, -0.015, 0.0);
    parts.push(geo);
  }
  const flatParts = parts.map((part) => {
    if (!part.index) return part;
    const flat = part.toNonIndexed();
    part.dispose();
    return flat;
  });
  const merged = mergeGeometries(flatParts, false);
  flatParts.forEach((p) => p.dispose());
  return merged;
}

export function createDecor(treeData) {
  const group = new THREE.Group();
  group.name = 'decor-v5';
  const random = makeRandom(2301);
  const lights = treeData.lightPoints ?? [];
  const ornamentMeshes = [];
  let waveY = -20;
  let waveStrength = 0;

  // ---- 灯串 -------------------------------------------------------------
  const lightPositions = [];
  const lightColors = [];
  const lightPhases = [];
  const lightSpeeds = [];
  const lightSizes = [];
  const bulbMatrices = [];
  const bulbColors = [];
  const warmColors = ['#ffd7a1', '#ffc46b', '#ff9f58', '#ffe6bb', '#bcefe6'];

  lights.forEach((light, index) => {
    const roll = random.next();
    const color = new THREE.Color(warmColors[roll < 0.4 ? 0 : roll < 0.7 ? 1 : roll < 0.88 ? 2 : roll < 0.96 ? 3 : 4]);
    lightPositions.push(light.position.x, light.position.y, light.position.z);
    lightColors.push(color.r, color.g, color.b);
    lightPhases.push(light.phase);
    lightSpeeds.push(light.speed);
    lightSizes.push(random.range(0.07, 0.13));
    const s = random.range(0.016, 0.032);
    const m = new THREE.Matrix4().compose(
      light.position.clone(),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(random.range(-0.35, 0.35), random.range(0, Math.PI * 2), random.range(-0.35, 0.35))),
      new THREE.Vector3(s, s * random.range(1.0, 1.5), s),
    );
    bulbMatrices.push(m);
    bulbColors.push(color);
  });

  const lightGeometry = new THREE.BufferGeometry();
  lightGeometry.setAttribute('position', new THREE.Float32BufferAttribute(lightPositions, 3));
  lightGeometry.setAttribute('aColor', new THREE.Float32BufferAttribute(lightColors, 3));
  lightGeometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(lightPhases, 1));
  lightGeometry.setAttribute('aSpeed', new THREE.Float32BufferAttribute(lightSpeeds, 1));
  lightGeometry.setAttribute('aSize', new THREE.Float32BufferAttribute(lightSizes, 1));

  const makeHaloMaterial = (sizeMul, opacity) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: shared.time,
        uViewScale: { value: 1000 },
        uSizeMul: { value: sizeMul },
        uOpacity: { value: opacity },
        uWaveY: { value: -20 },
        uWaveStrength: { value: 0 },
      },
      vertexShader: haloVertex,
      fragmentShader: haloFragment,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });

  const haloMaterial = makeHaloMaterial(0.95, 0.1);
  const coreMaterial = makeHaloMaterial(0.38, 0.48);
  const haloPoints = new THREE.Points(lightGeometry, haloMaterial);
  haloPoints.name = 'v5-lights-halo';
  haloPoints.frustumCulled = false;
  const corePoints = new THREE.Points(lightGeometry, coreMaterial);
  corePoints.name = 'v5-lights-core';
  corePoints.frustumCulled = false;
  group.add(haloPoints, corePoints);

  // 灯串电线：让 372 个灯泡看起来是连续缠绕的灯串，而不是漂浮的萤火。
  const wireMaterial = new THREE.MeshStandardMaterial({
    color: '#6d4a24',
    emissive: '#c07a35',
    emissiveIntensity: 0.45,
    roughness: 0.52,
    metalness: 0.35,
    toneMapped: true,
  });
  const wireMeshes = [];
  for (let s = 0; s < 4; s += 1) {
    const pts = lights
      .filter((light) => light.strand === s)
      .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
      .map((light, index, list) => {
        const p = light.position.clone();
        // 灯线在相邻灯点之间轻微下垂，灯泡仍贴着枝叶表面；
        // 3cm 左右的垂度足以打断“规则几何螺旋”的观感。
        const u = list.length > 1 ? index / (list.length - 1) : 0;
        p.y -= Math.sin(u * Math.PI) * 0.032;
        return p;
      });
    if (pts.length < 3) continue;
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.08);
    const wireGeo = new THREE.TubeGeometry(curve, pts.length * 2, 0.006, 5, false);
    const wire = new THREE.Mesh(wireGeo, wireMaterial);
    wire.name = `v5-light-wire-${s}`;
    wire.frustumCulled = false;
    wireMeshes.push(wire);
    group.add(wire);
  }

  // 3D 发光球：近景能看出灯泡的实体和暖色灯壳。
  const bulbGeometry = new THREE.SphereGeometry(1, 8, 6);
  const bulbMaterial = new THREE.MeshStandardMaterial({
    color: '#ffe0ad',
    emissive: '#ffb15c',
    emissiveIntensity: 1.3,
    roughness: 0.28,
    metalness: 0.08,
    toneMapped: false,
  });
  const bulbs = new THREE.InstancedMesh(bulbGeometry, bulbMaterial, bulbMatrices.length);
  bulbMatrices.forEach((matrix, i) => {
    bulbs.setMatrixAt(i, matrix);
    bulbs.setColorAt(i, bulbColors[i]);
  });
  bulbs.instanceMatrix.needsUpdate = true;
  if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
  bulbs.name = 'v5-bulbs';
  bulbs.frustumCulled = false;
  group.add(bulbs);

  // 魔法光流经过时，这盏局部暖光跟着高度移动。它不做全树补光，
  // 只在光带所在高度让枝叶、灯壳和装饰球同时亮一下，形成因果。
  const waveLight = new THREE.PointLight('#ffbd72', 0, 5.2, 2);
  waveLight.name = 'v5-wave-light';
  waveLight.position.set(0, 5.5, 5.8);
  group.add(waveLight);

  // ---- 装饰球 -----------------------------------------------------------
  const candidates = [...(treeData.tips ?? [])]
    .filter((tip) => tip.t < 0.93 && tip.position.y > 0.72)
    .map((tip) => ({ ...tip, score: random.next() }))
    .sort((a, b) => a.score - b.score);

  const placed = [];
  for (const candidate of candidates) {
    if (placed.length >= 68) break;
    const p = candidate.position;
    let tooClose = false;
    for (const other of placed) {
      if (other.position.distanceToSquared(p) < 0.52 * 0.52) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    const radial = new THREE.Vector3(p.x, 0, p.z);
    if (radial.lengthSq() < 1e-4) radial.set(0, 0, 1);
    radial.normalize();
    const radius = clamp(0.12 + random.next() * 0.095, 0.12, 0.215);
    const familyRoll = random.next();
    const family = familyRoll < 0.4 ? 'gold' : familyRoll < 0.68 ? 'wine' : familyRoll < 0.88 ? 'glass' : 'pearl';
    placed.push({
      position: p.clone().addScaledVector(radial, 0.13).add(new THREE.Vector3(0, -radius * 1.15, 0)),
      anchor: p.clone(),
      radius,
      family,
    });
  }

  const sphereGeometry = new THREE.SphereGeometry(1, 20, 14);
  const capGeometry = new THREE.CylinderGeometry(0.2, 0.26, 0.2, 8);
  const capMaterial = new THREE.MeshPhysicalMaterial({
    color: '#c9a45c',
    metalness: 1,
    roughness: 0.26,
    envMapIntensity: 1.4,
  });
  const caps = new THREE.InstancedMesh(capGeometry, capMaterial, placed.length);
  caps.name = 'v5-ornament-caps';
  const hangerPositions = [];
  const dummy = new THREE.Object3D();
  let capIndex = 0;

  for (const [familyName, family] of Object.entries(ORNAMENT_FAMILIES)) {
    const items = placed.filter((item) => item.family === familyName);
    if (items.length === 0) continue;
    const material = new THREE.MeshPhysicalMaterial({
      color: family.color,
      metalness: family.metalness,
      roughness: family.roughness,
      clearcoat: family.clearcoat,
      clearcoatRoughness: 0.08,
      envMapIntensity: family.envMapIntensity,
      emissive: new THREE.Color(family.color).multiplyScalar(0.08),
      emissiveIntensity: 0.16,
    });
    const mesh = new THREE.InstancedMesh(sphereGeometry, material, items.length);
    mesh.name = `v5-ornaments-${familyName}`;
    items.forEach((item, i) => {
      dummy.position.copy(item.position);
      dummy.scale.setScalar(item.radius);
      dummy.rotation.set(0, random.range(0, Math.PI * 2), 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      dummy.position.copy(item.position).add(new THREE.Vector3(0, item.radius * 0.92, 0));
      dummy.scale.setScalar(item.radius);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      caps.setMatrixAt(capIndex, dummy.matrix);
      capIndex += 1;

      hangerPositions.push(item.anchor.x, item.anchor.y - 0.03, item.anchor.z);
      hangerPositions.push(item.position.x, item.position.y + item.radius * 1.1, item.position.z);
    });
    mesh.instanceMatrix.needsUpdate = true;
    ornamentMeshes.push(mesh);
    group.add(mesh);
  }
  caps.instanceMatrix.needsUpdate = true;
  group.add(caps);

  const hangerGeometry = new THREE.BufferGeometry();
  hangerGeometry.setAttribute('position', new THREE.Float32BufferAttribute(hangerPositions, 3));
  const hangerMaterial = new THREE.LineBasicMaterial({
    color: '#b99758',
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const hangers = new THREE.LineSegments(hangerGeometry, hangerMaterial);
  hangers.name = 'v5-ornament-hangers';
  group.add(hangers);

  // ---- 松果 -------------------------------------------------------------
  const pineconeGeometry = makePineconeGeometry();
  const pineconeMaterial = new THREE.MeshStandardMaterial({
    color: '#5a3a24',
    roughness: 0.9,
    metalness: 0,
    flatShading: true,
  });
  const frontTips = (treeData.tips ?? []).filter((tip) => tip.position.z > 0.12 && tip.position.y > 1.1);
  const pineconeCount = 36;
  const pinecones = new THREE.InstancedMesh(pineconeGeometry, pineconeMaterial, pineconeCount);
  for (let i = 0; i < pineconeCount; i += 1) {
    const tip = frontTips[random.int(0, Math.max(0, frontTips.length - 1))] ?? treeData.tips?.[random.int(0, (treeData.tips?.length ?? 1) - 1)] ?? { position: new THREE.Vector3(0, 2, 0) };
    const radial = new THREE.Vector3(tip.position.x, 0, tip.position.z);
    if (radial.lengthSq() < 1e-4) radial.set(0, 0, 1);
    radial.normalize();
    const s = random.range(0.09, 0.14);
    dummy.position.copy(tip.position)
      .addScaledVector(radial, 0.22)
      .add(new THREE.Vector3(random.range(-0.04, 0.04), -s * 1.6, random.range(-0.04, 0.04)));
    dummy.scale.set(s * 0.7, s * 1.05, s * 0.7);
    dummy.rotation.set(random.range(-0.3, 0.3), random.range(0, Math.PI * 2), random.range(-0.3, 0.3));
    dummy.updateMatrix();
    pinecones.setMatrixAt(i, dummy.matrix);
  }
  pinecones.instanceMatrix.needsUpdate = true;
  pinecones.name = 'v5-pinecones';
  group.add(pinecones);

  // ---- 小铃铛 -----------------------------------------------------------
  const bellGeometry = makeBellGeometry();
  const bellMaterial = new THREE.MeshPhysicalMaterial({
    color: '#c9a45c',
    metalness: 1,
    roughness: 0.24,
    clearcoat: 0.35,
    envMapIntensity: 1.4,
  });
  const bellCount = 18;
  const bells = new THREE.InstancedMesh(bellGeometry, bellMaterial, bellCount);
  for (let i = 0; i < bellCount; i += 1) {
    const tip = frontTips[random.int(0, Math.max(0, frontTips.length - 1))] ?? treeData.tips?.[random.int(0, (treeData.tips?.length ?? 1) - 1)] ?? { position: new THREE.Vector3(0, 2, 0) };
    const radial = new THREE.Vector3(tip.position.x, 0, tip.position.z);
    if (radial.lengthSq() < 1e-4) radial.set(0, 0, 1);
    radial.normalize();
    const s = random.range(1.4, 1.9);
    dummy.position.copy(tip.position)
      .addScaledVector(radial, 0.2)
      .add(new THREE.Vector3(random.range(-0.06, 0.06), -0.24, random.range(-0.06, 0.06)));
    dummy.scale.setScalar(s);
    dummy.rotation.set(0, random.range(0, Math.PI * 2), 0);
    dummy.updateMatrix();
    bells.setMatrixAt(i, dummy.matrix);
  }
  bells.instanceMatrix.needsUpdate = true;
  bells.name = 'v5-bells';
  group.add(bells);

  // ---- 糖果杖 -----------------------------------------------------------
  const caneCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.14, 0),
    new THREE.Vector3(0.015, 0.02, 0),
    new THREE.Vector3(0.04, 0.14, 0),
    new THREE.Vector3(0.11, 0.18, 0),
    new THREE.Vector3(0.16, 0.12, 0),
  ]);
  const caneGeometry = new THREE.TubeGeometry(caneCurve, 12, 0.018, 5, false);
  const caneMaterial = new THREE.MeshPhysicalMaterial({
    color: '#7c2638',
    roughness: 0.3,
    metalness: 0.05,
    clearcoat: 0.5,
    clearcoatRoughness: 0.15,
    sheen: 0.7,
    sheenColor: new THREE.Color('#d98c9a'),
  });
  const canes = new THREE.InstancedMesh(caneGeometry, caneMaterial, 10);
  for (let i = 0; i < 10; i += 1) {
    const tip = treeData.tips?.[random.int(0, (treeData.tips?.length ?? 1) - 1)] ?? { position: new THREE.Vector3(0, 2, 0) };
    dummy.position.copy(tip.position).add(new THREE.Vector3(random.range(-0.1, 0.1), -0.16, random.range(-0.1, 0.1)));
    dummy.scale.setScalar(random.range(0.8, 1.2));
    dummy.rotation.set(0, random.range(0, Math.PI * 2), random.range(-0.2, 0.2));
    dummy.updateMatrix();
    canes.setMatrixAt(i, dummy.matrix);
  }
  canes.instanceMatrix.needsUpdate = true;
  canes.name = 'v5-candy-canes';
  group.add(canes);

  // ---- 金色小星 ---------------------------------------------------------
  const starGeometry = new THREE.ShapeGeometry(makeStarShape(0.1, 0.042));
  const starMaterial = new THREE.MeshPhysicalMaterial({
    color: '#d8b06a',
    metalness: 0.9,
    roughness: 0.24,
    clearcoat: 0.3,
    side: THREE.DoubleSide,
    envMapIntensity: 1.4,
  });
  const littleStars = new THREE.InstancedMesh(starGeometry, starMaterial, 10);
  for (let i = 0; i < 10; i += 1) {
    const tip = treeData.tips?.[random.int(0, (treeData.tips?.length ?? 1) - 1)] ?? { position: new THREE.Vector3(0, 2, 0) };
    dummy.position.copy(tip.position).add(new THREE.Vector3(random.range(-0.06, 0.06), -0.18, random.range(-0.06, 0.06)));
    dummy.scale.setScalar(random.range(0.75, 1.1));
    dummy.rotation.set(0, random.range(0, Math.PI * 2), 0);
    dummy.updateMatrix();
    littleStars.setMatrixAt(i, dummy.matrix);
  }
  littleStars.instanceMatrix.needsUpdate = true;
  littleStars.name = 'v5-little-stars';
  group.add(littleStars);

  // ---- 酒红丝绒蝴蝶结 ---------------------------------------------------
  const bowGeometry = makeBowGeometry();
  const bowMaterial = new THREE.MeshPhysicalMaterial({
    color: '#6e1f2f',
    roughness: 0.52,
    metalness: 0,
    clearcoat: 0.18,
    clearcoatRoughness: 0.5,
    sheen: 1,
    sheenRoughness: 0.58,
    sheenColor: new THREE.Color('#d78a98'),
    side: THREE.DoubleSide,
  });
  const bowTips = (treeData.tips ?? []).filter((tip) => tip.t > 0.28 && tip.t < 0.78);
  const bows = new THREE.InstancedMesh(bowGeometry, bowMaterial, 12);
  for (let i = 0; i < 12; i += 1) {
    const tip = bowTips.length ? bowTips[random.int(0, bowTips.length - 1)] : { position: new THREE.Vector3(0, 3, 0) };
    const radial = new THREE.Vector3(tip.position.x, 0, tip.position.z).normalize();
    dummy.position.copy(tip.position).addScaledVector(radial, 0.2);
    dummy.scale.setScalar(random.range(0.8, 1.2));
    dummy.rotation.set(random.range(-0.3, 0.3), random.range(0, Math.PI * 2), random.range(-0.3, 0.3));
    dummy.updateMatrix();
    bows.setMatrixAt(i, dummy.matrix);
  }
  bows.instanceMatrix.needsUpdate = true;
  bows.name = 'v5-velvet-bows';
  group.add(bows);

  return {
    group,
    ornamentMeshes,
    bulbs,
    corePoints,
    haloPoints,
    setEnvironment(env) {
      bulbMaterial.envMap = env;
      bulbMaterial.needsUpdate = true;
      for (const mesh of ornamentMeshes) {
        mesh.material.envMap = env;
        mesh.material.needsUpdate = true;
      }
      capMaterial.envMap = env;
      capMaterial.needsUpdate = true;
      bellMaterial.envMap = env;
      bellMaterial.needsUpdate = true;
      starMaterial.envMap = env;
      starMaterial.needsUpdate = true;
      bowMaterial.envMap = env;
      bowMaterial.needsUpdate = true;
    },
    setWave(y = -20, strength = 0) {
      waveY = Number.isFinite(y) ? y : -20;
      waveStrength = clamp(Number(strength) || 0, 0, 2.2);
      haloMaterial.uniforms.uWaveY.value = waveY;
      haloMaterial.uniforms.uWaveStrength.value = waveStrength;
      coreMaterial.uniforms.uWaveY.value = waveY;
      coreMaterial.uniforms.uWaveStrength.value = waveStrength;
      waveLight.position.y = waveY;
      waveLight.intensity = waveStrength * 0.16;
    },
    update(camera, heightPx, eggStrength = 0) {
      const fov = THREE.MathUtils.degToRad(camera.fov);
      const viewScale = heightPx / (2 * Math.tan(fov / 2));
      haloMaterial.uniforms.uViewScale.value = viewScale;
      coreMaterial.uniforms.uViewScale.value = viewScale;
      haloMaterial.uniforms.uOpacity.value = 0.07 + eggStrength * 0.035 + waveStrength * 0.012;
      coreMaterial.uniforms.uOpacity.value = 0.46 + eggStrength * 0.12 + waveStrength * 0.09;
      bulbMaterial.emissiveIntensity = 1.15 + Math.sin(shared.time.value * 1.8) * 0.08 + waveStrength * 0.22;
      // 波纹所在高度前后摆动一点，避免灯串只像整体调亮。
      waveLight.position.z = 5.8 + Math.sin(shared.time.value * 2.2) * 0.2;
    },
    dispose() {
      lightGeometry.dispose();
      haloMaterial.dispose();
      coreMaterial.dispose();
      bulbGeometry.dispose();
      bulbMaterial.dispose();
      wireMaterial.dispose();
      for (const mesh of wireMeshes) mesh.geometry.dispose();
      sphereGeometry.dispose();
      capGeometry.dispose();
      capMaterial.dispose();
      for (const mesh of ornamentMeshes) mesh.material.dispose();
      hangerGeometry.dispose();
      hangerMaterial.dispose();
      pineconeGeometry.dispose();
      pineconeMaterial.dispose();
      bellGeometry.dispose();
      bellMaterial.dispose();
      caneGeometry.dispose();
      caneMaterial.dispose();
      starGeometry.dispose();
      starMaterial.dispose();
      bowGeometry.dispose();
      bowMaterial.dispose();
    },
  };
}
