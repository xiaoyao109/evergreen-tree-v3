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

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float twinkle = 0.6 + 0.4 * sin(uTime * aSpeed + aPhase);
    float size = aSize * uSizeMul * (0.82 + 0.24 * twinkle);
    gl_PointSize = clamp(size * uViewScale / max(1.0, -mv.z), 1.0, 48.0);
    vAlpha = uOpacity * (0.32 + 0.68 * twinkle);
    vColor = aColor;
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
    gl_FragColor = vec4(vColor * (0.65 + 1.8 * glow), core * vAlpha);
  }
`;

const ORNAMENT_COLORS = ['#d8a63e', '#6e2430', '#efe5cf', '#1f5b45', '#c3d6d5', '#b8752f'];

export function createDecor(treeData) {
  const group = new THREE.Group();
  group.name = 'decor';
  const random = makeRandom(23);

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
    size[i] = random.range(0.032, 0.052);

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
      },
      vertexShader: lightVertex,
      fragmentShader: lightFragment,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });

  const coreMaterial = makeMaterial(1.0, 0.92);
  const haloMaterial = makeMaterial(5.4, 0.12);

  const corePoints = new THREE.Points(geometry, coreMaterial);
  corePoints.name = 'lights-core';
  corePoints.frustumCulled = false;
  const haloPoints = new THREE.Points(geometry, haloMaterial);
  haloPoints.name = 'lights-halo';
  haloPoints.frustumCulled = false;
  group.add(corePoints, haloPoints);

  // ---- ornaments -------------------------------------------------------
  const sphereGeometry = new THREE.SphereGeometry(1, 16, 12);
  const material = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: 0.2,
    metalness: 0.48,
    clearcoat: 1,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.5,
    vertexColors: false,
  });

  const candidates = treeData.tips
    .filter((tip) => tip.t < 0.9)
    .map((tip) => ({
      ...tip,
      score: random.next(),
    }))
    .sort((a, b) => a.score - b.score);

  const ornaments = [];
  const minDistance = 0.76;
  for (const candidate of candidates) {
    if (ornaments.length >= 42) break;
    const p = candidate.position;
    if (p.y < 0.7) continue;
    let tooClose = false;
    for (const o of ornaments) {
      if (o.position.distanceToSquared(p) < minDistance * minDistance) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    ornaments.push({ position: p.clone(), tier: candidate.t });
  }

  const mesh = new THREE.InstancedMesh(sphereGeometry, material, ornaments.length);
  mesh.name = 'ornaments';
  const dummy = new THREE.Object3D();
  const palette = ORNAMENT_COLORS.map((hex) => new THREE.Color(hex));

  ornaments.forEach((ornament, i) => {
    const radial = new THREE.Vector3(ornament.position.x, 0, ornament.position.z);
    if (radial.lengthSq() < 1e-4) radial.set(0, 0, 1);
    radial.normalize();
    const radius = clamp(0.065 + random.next() * 0.075, 0.065, 0.14);
    dummy.position.copy(ornament.position).addScaledVector(radial, 0.05);
    dummy.scale.setScalar(radius);
    dummy.rotation.set(random.range(0, 6.28), random.range(0, 6.28), 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, palette[random.int(0, palette.length - 1)]);
  });

  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = false;
  group.add(mesh);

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
    mesh,
    corePoints,
    haloPoints,
    setEnvironment(env) {
      material.envMap = env;
      material.needsUpdate = true;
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
      beadGeometry.dispose();
      coreMaterial.dispose();
      haloMaterial.dispose();
      material.dispose();
      beadMaterial.dispose();
    },
  };
}
