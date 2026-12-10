import * as THREE from 'three';
import { config } from '../config.js';
import { shared } from '../core/shared.js';
import { makeRandom, clamp } from '../utils/math.js';

const lightVertex = /* glsl */ `
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aSize;
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uViewScale;
  uniform float uSizeMul;
  uniform float uOpacity;
  uniform float uWave;
  uniform float uWaveStrength;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float twinkle = 0.6 + 0.4 * sin(uTime * aSpeed + aPhase);
    // 光波经过时灯泡依次被点亮：位置越接近波前，亮度越高。
    float dw = (position.y - uWave) / 0.5;
    float wave = exp(-dw * dw) * uWaveStrength;
    float size = aSize * uSizeMul * (0.82 + 0.24 * twinkle + wave * 0.85);
    gl_PointSize = clamp(size * uViewScale / max(1.0, -mv.z), 1.0, 34.0);
    vAlpha = uOpacity * (0.32 + 0.68 * twinkle) + wave * 0.5;
    vColor = aColor + vec3(0.22, 0.12, 0.0) * wave;
    gl_Position = projectionMatrix * mv;
  }
`;

const lightFragment = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 p = gl_PointCoord - vec2(0.5);
    float d = length(p);
    if (d > 0.5) discard;
    float core = smoothstep(0.5, 0.0, d);
    float glow = exp(-d * 7.0);
    gl_FragColor = vec4(vColor * (0.6 + 1.25 * glow), core * vAlpha);
  }
`;

const ORNAMENT_COLORS = ['#d8a63e', '#6e2430', '#efe5cf', '#1f5b45', '#c3d6d5', '#b8752f'];

export function createDecor(treeData) {
  const group = new THREE.Group();
  group.name = 'decor';
  const random = makeRandom(23);
  const ornamentMeshes = [];

  const lights = treeData.lightPoints;
  const count = lights.length;

  const position = new Float32Array(count * 3);
  const phase = new Float32Array(count);
  const speed = new Float32Array(count);
  const size = new Float32Array(count);
  const color = new Float32Array(count * 3);

  const warm = new THREE.Color(config.theme.warm);
  const gold = new THREE.Color(config.theme.gold);
  const ember = new THREE.Color(config.theme.ember);
  const cool = new THREE.Color(config.theme.cool);

  lights.forEach((light, i) => {
    position[i * 3] = light.position.x;
    position[i * 3 + 1] = light.position.y;
    position[i * 3 + 2] = light.position.z;
    phase[i] = light.phase;
    speed[i] = light.speed;
    size[i] = random.range(0.026, 0.042);

    const roll = random.next();
    const c = new THREE.Color();
    if (roll < 0.58) c.copy(warm);
    else if (roll < 0.85) c.copy(gold);
    else if (roll < 0.95) c.copy(ember);
    else c.copy(cool);
    color[i * 3] = c.r;
    color[i * 3 + 1] = c.g;
    color[i * 3 + 2] = c.b;
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(color, 3));

  const makeMaterial = (sizeMul, opacity) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: shared.time,
        uEgg: shared.egg,
        uViewScale: { value: 1000 },
        uSizeMul: { value: sizeMul },
        uOpacity: { value: opacity },
        uWave: { value: -20 },
        uWaveStrength: { value: 0 },
      },
      vertexShader: lightVertex,
      fragmentShader: lightFragment,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });

  const coreMaterial = makeMaterial(1.0, 0.92);
  const haloMaterial = makeMaterial(2.8, 0.08);

  const corePoints = new THREE.Points(geometry, coreMaterial);
  corePoints.name = 'lights-core';
  corePoints.frustumCulled = false;
  const haloPoints = new THREE.Points(geometry, haloMaterial);
  haloPoints.name = 'lights-halo';
  haloPoints.frustumCulled = false;
  group.add(corePoints, haloPoints);

  // ---- ornaments -------------------------------------------------------
  // 参考图 R03 / R09：装饰球不是同一种塑料，而是金属、玻璃、珠光哑面、
  // 酒红漆面四类材质混用，粗糙度和反射差异才是「贵」的来源。
  const sphereGeometry = new THREE.SphereGeometry(1, 20, 14);
  const capGeometry = new THREE.CylinderGeometry(0.2, 0.26, 0.2, 8);
  const capMaterial = new THREE.MeshPhysicalMaterial({
    color: '#c9a45c',
    metalness: 1,
    roughness: 0.28,
    envMapIntensity: 1.4,
  });

  const families = {
    gold: new THREE.MeshPhysicalMaterial({
      color: '#d8a63e',
      metalness: 1,
      roughness: 0.2,
      clearcoat: 0.5,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.6,
      emissive: '#3a2408',
      emissiveIntensity: 0.22,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: '#0f5b45',
      metalness: 0.25,
      roughness: 0.07,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      envMapIntensity: 2.4,
      emissive: '#06271c',
      emissiveIntensity: 0.3,
    }),
    pearl: new THREE.MeshPhysicalMaterial({
      color: '#d3bd94',
      metalness: 0.22,
      roughness: 0.4,
      clearcoat: 0.55,
      clearcoatRoughness: 0.24,
      envMapIntensity: 1.2,
      emissive: '#241a0d',
      emissiveIntensity: 0.1,
    }),
    berry: new THREE.MeshPhysicalMaterial({
      color: '#6e2430',
      metalness: 0.4,
      roughness: 0.16,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.7,
      emissive: '#2a0509',
      emissiveIntensity: 0.24,
    }),
  };
  const familyOrder = ['gold', 'glass', 'pearl', 'berry'];
  const familyWeights = [0.42, 0.28, 0.18, 0.12];

  const candidates = treeData.tips
    .filter((tip) => tip.t < 0.92 && tip.position.y > 0.75)
    .map((tip) => ({ ...tip, score: random.next() }))
    .sort((a, b) => a.score - b.score);

  const placed = [];
  const minDistance = 0.74;
  for (const candidate of candidates) {
    if (placed.length >= 48) break;
    const p = candidate.position;
    let tooClose = false;
    for (const o of placed) {
      if (o.position.distanceToSquared(p) < minDistance * minDistance) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    const radial = new THREE.Vector3(p.x, 0, p.z);
    if (radial.lengthSq() < 1e-4) radial.set(0, 0, 1);
    radial.normalize();
    const radius = clamp(0.072 + random.next() * 0.072, 0.072, 0.146);
    placed.push({
      position: p.clone().addScaledVector(radial, 0.06),
      radius,
      family: pickFamily(random.next()),
    });
  }

  function pickFamily(roll) {
    for (let i = 0; i < familyOrder.length; i += 1) {
      if (roll < familyWeights[i]) return familyOrder[i];
      roll -= familyWeights[i];
    }
    return 'gold';
  }

  const dummy = new THREE.Object3D();
  const caps = new THREE.InstancedMesh(capGeometry, capMaterial, placed.length);
  caps.name = 'ornament-caps';

  let capIndex = 0;
  for (const family of familyOrder) {
    const items = placed.filter((item) => item.family === family);
    if (items.length === 0) continue;
    const mesh = new THREE.InstancedMesh(sphereGeometry, families[family], items.length);
    mesh.name = `ornaments-${family}`;
    items.forEach((item, i) => {
      dummy.position.copy(item.position);
      dummy.scale.setScalar(item.radius);
      dummy.rotation.set(0, random.range(0, 6.28), 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      dummy.position.copy(item.position).add(new THREE.Vector3(0, item.radius * 0.98, 0));
      dummy.scale.setScalar(item.radius);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      caps.setMatrixAt(capIndex, dummy.matrix);
      capIndex += 1;
    });
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
    ornamentMeshes.push(mesh);
  }
  caps.instanceMatrix.needsUpdate = true;
  group.add(caps);

  // a few glowing beads hanging among the baubles add depth at night
  const beadGeometry = new THREE.BufferGeometry();
  const beadPositions = [];
  const beadColors = [];
  for (let i = 0; i < 34; i += 1) {
    const source = treeData.tips[random.int(0, treeData.tips.length - 1)];
    const p = source.position;
    beadPositions.push(p.x, p.y - random.range(0.05, 0.22), p.z);
    const c = new THREE.Color(config.theme.gold).multiplyScalar(1.2);
    beadColors.push(c.r, c.g, c.b);
  }
  beadGeometry.setAttribute('position', new THREE.Float32BufferAttribute(beadPositions, 3));
  beadGeometry.setAttribute('aColor', new THREE.Float32BufferAttribute(beadColors, 3));
  const beadMaterial = new THREE.PointsMaterial({
    size: 0.035,
    color: new THREE.Color('#ffd9a0'),
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const beads = new THREE.Points(beadGeometry, beadMaterial);
  group.add(beads);

  return {
    group,
    ornamentMeshes,
    corePoints,
    haloPoints,
    setEnvironment(env) {
      for (const family of Object.values(families)) {
        family.envMap = env;
        family.needsUpdate = true;
      }
      capMaterial.envMap = env;
      capMaterial.needsUpdate = true;
    },
    setWave(y, strength) {
      coreMaterial.uniforms.uWave.value = y;
      coreMaterial.uniforms.uWaveStrength.value = strength;
      haloMaterial.uniforms.uWave.value = y;
      haloMaterial.uniforms.uWaveStrength.value = strength;
    },
    update(camera, heightPx, eggStrength = 0) {
      const fov = THREE.MathUtils.degToRad(camera.fov);
      const viewScale = heightPx / (2 * Math.tan(fov / 2));
      coreMaterial.uniforms.uViewScale.value = viewScale;
      haloMaterial.uniforms.uViewScale.value = viewScale;
      coreMaterial.uniforms.uOpacity.value = 0.92 + eggStrength * 0.4;
      haloMaterial.uniforms.uOpacity.value = 0.12 + eggStrength * 0.12;
    },
    dispose() {
      geometry.dispose();
      sphereGeometry.dispose();
      capGeometry.dispose();
      beadGeometry.dispose();
      coreMaterial.dispose();
      haloMaterial.dispose();
      beadMaterial.dispose();
      for (const family of Object.values(families)) family.dispose();
      capMaterial.dispose();
    },
  };
}
