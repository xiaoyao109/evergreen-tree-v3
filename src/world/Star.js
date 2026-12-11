import * as THREE from 'three';
import { shared } from '../core/shared.js';
import { config } from '../config.js';
import { clamp, damp } from '../utils/math.js';
import { makeFlareTexture, makeGlowTexture } from '../utils/textures.js';
import { TREE } from './treeShape.js';

/**
 * 立体五角星（V3）
 * ---------------------------------------------------------------------
 * v29 的星是一张 billboard 贴图，正面看是星，侧看就消失，也没有厚度和
 * 金属反射。V3 改成真正挤出的五角星：十个外角、两条斜边、带倒角的前后
 * 面，金属度 0.9，靠环境贴图出高光；光晕和十字星芒只是辅助，不能盖住
 * 星本身的轮廓。
 */

const GOLD = new THREE.Color('#f4c66d');
const GOLD_DEEP = new THREE.Color('#a8761f');

function makeStarGeometry(outer = 0.49, inner = 0.194, depth = 0.15) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = Math.PI / 2 + (i / 10) * Math.PI * 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.026,
    bevelSize: 0.03,
    bevelSegments: 2,
    steps: 1,
    curveSegments: 2,
  });
  geometry.center();
  return geometry;
}

const sparkleVertex = /* glsl */ `
  attribute float aPhase;
  attribute float aRadius;
  attribute float aSpeed;
  attribute float aSize;
  uniform float uTime;
  uniform float uScale;
  varying float vAlpha;

  void main() {
    float a = uTime * aSpeed + aPhase;
    vec3 p = vec3(cos(a) * aRadius, sin(a * 1.7) * aRadius * 0.34, sin(a) * aRadius);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z), 1.0, 22.0);
    vAlpha = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(a * 3.1), 2.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const sparkleFragment = /* glsl */ `
  precision highp float;
  varying float vAlpha;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = length(d);
    if (r > 0.5) discard;
    float core = 1.0 - smoothstep(0.0, 0.5, r);
    gl_FragColor = vec4(vec3(1.0, 0.86, 0.6) * (0.8 + 1.4 * core), core * vAlpha);
  }
`;

export function createStar(options = {}) {
  const group = new THREE.Group();
  group.name = 'top-star';
  const touch = options.touch ?? false;
  const y = TREE.baseY + TREE.height + 0.52;
  group.position.set(0, y, 0);

  const geometry = makeStarGeometry();
  const material = new THREE.MeshPhysicalMaterial({
    color: '#d9a44f',
    metalness: 0.72,
    roughness: 0.34,
    clearcoat: 0.18,
    clearcoatRoughness: 0.3,
    envMapIntensity: 1.0,
    emissive: '#c98534',
    emissiveIntensity: 0.16,
    flatShading: true,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'star-solid';
  group.add(mesh);

  // 极细的金色边缘：让五角星在远景里也有清楚的轮廓高光，
  // 但不把星体加厚成一团发光块。
  const edgeGeometry = new THREE.EdgesGeometry(geometry, 34);
  const edgeMaterial = new THREE.LineBasicMaterial({
    color: '#ffe1a1',
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const edge = new THREE.LineSegments(edgeGeometry, edgeMaterial);
  edge.name = 'star-edge';
  edge.scale.setScalar(1.002);
  edge.renderOrder = 2;
  mesh.add(edge);

  // 星芯：贴在星体前的一小块暖光，让中心比边缘更亮，但不涂抹轮廓
  const coreMaterial = new THREE.SpriteMaterial({
    map: makeGlowTexture(128),
    color: '#ffe9bf',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
  const core = new THREE.Sprite(coreMaterial);
  core.scale.set(0.62, 0.62, 1);
  core.position.z = 0.12;
  group.add(core);

  const haloMaterial = new THREE.SpriteMaterial({
    map: makeGlowTexture(128),
    color: '#ffcf8d',
    transparent: true,
    opacity: 0.035,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Sprite(haloMaterial);
  halo.scale.set(1.05, 1.05, 1);
  group.add(halo);

  const flareTexture = makeFlareTexture(256);
  const flareMaterial = new THREE.SpriteMaterial({
    map: flareTexture,
    color: '#ffe2b0',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
  const flare = new THREE.Sprite(flareMaterial);
  flare.scale.set(1.3, 1.3, 1);
  group.add(flare);

  // 可点击的胖命中球：手机上 0.56 的星在 390 宽里只有 12 px，必须放大
  const hitGeometry = new THREE.SphereGeometry(touch ? 1.08 : 0.82, 12, 8);
  const hitMaterial = new THREE.MeshBasicMaterial({ visible: false });
  const hit = new THREE.Mesh(hitGeometry, hitMaterial);
  hit.name = 'star-hit';
  group.add(hit);

  const ringGeometry = new THREE.TorusGeometry(0.74, 0.009, 6, 72);
  const ringMaterial = new THREE.MeshBasicMaterial({
    color: '#ffd79a',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ring = new THREE.Mesh(ringGeometry, ringMaterial);
  ring.name = 'star-ring';
  group.add(ring);

  const sparkCount = 26;
  const sparkGeometry = new THREE.BufferGeometry();
  const phases = new Float32Array(sparkCount);
  const radii = new Float32Array(sparkCount);
  const speeds = new Float32Array(sparkCount);
  const sizes = new Float32Array(sparkCount);
  const positions = new Float32Array(sparkCount * 3);
  for (let i = 0; i < sparkCount; i += 1) {
    phases[i] = Math.random() * Math.PI * 2;
    radii[i] = 0.72 + Math.random() * 0.5;
    speeds[i] = 0.35 + Math.random() * 0.5;
    sizes[i] = 0.035 + Math.random() * 0.03;
  }
  sparkGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  sparkGeometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  sparkGeometry.setAttribute('aRadius', new THREE.BufferAttribute(radii, 1));
  sparkGeometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
  sparkGeometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  const sparkMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 1000 },
    },
    vertexShader: sparkleVertex,
    fragmentShader: sparkleFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sparkles = new THREE.Points(sparkGeometry, sparkMaterial);
  sparkles.name = 'star-sparkles';
  group.add(sparkles);

  const light = new THREE.PointLight('#ffc27a', 0, 11, 2);
  light.position.set(0, 0.05, 0.55);
  group.add(light);

  const state = {
    flash: 0,
    hover: 0,
    egg: 0,
    pulse: 0,
    charge: 0,
    chargeTarget: 0,
  };

  const baseScale = 1;

  return {
    group,
    mesh,
    glow: halo,
    flare,
    light,
    hit,
    material,
    ring,
    get position() {
      return group.position;
    },
    get pulse() {
      return state.pulse;
    },
    update(camera, elapsed, dt = 1 / 60) {
      // 树顶星是薄片结构，必须始终把五角正面朝向观众；否则转到侧面
      // 会缩成一根金色竖条。整体绕 Y 跟随相机，星体本身仍保留轻微自转。
      if (camera) {
        group.rotation.y = Math.atan2(
          camera.position.x - group.position.x,
          camera.position.z - group.position.z,
        );
      }
      // 星体缓慢自转，让金属倒角在夜里换高光，但幅度小，不喧宾夺主
      mesh.rotation.y = Math.sin(elapsed * 0.42) * 0.24;
      mesh.rotation.z = Math.sin(elapsed * 0.27) * 0.03;

      state.flash = damp(state.flash, 0, 1.9, dt);
      state.hover = damp(state.hover, options.hovered ? 1 : 0, 6, dt);
      state.charge = damp(state.charge, state.chargeTarget || 0, 8, dt);
      const breathe = 0.5 + 0.5 * Math.sin(elapsed * 1.1);
      state.pulse = breathe;
      const flash = state.flash;
      const charge = state.charge;

      // 第一幕：不是简单放大，而是先微微收紧、亮度聚拢，像在吸一口气。
      material.emissiveIntensity = 0.16 + breathe * 0.04 + flash * 0.7 + charge * 0.55;
      material.emissive.lerpColors(GOLD_DEEP, GOLD, clamp(0.55 + flash + charge * 0.2, 0, 1));
      edgeMaterial.opacity = 0.2 + breathe * 0.05 + flash * 0.18 + charge * 0.24;

      const size = 1 + breathe * 0.012 + flash * 0.1 - charge * 0.055;
      mesh.scale.setScalar(baseScale * size);
      mesh.rotation.z = Math.sin(elapsed * 0.27) * 0.03 + Math.sin(elapsed * 15.0) * charge * 0.018;

      haloMaterial.opacity = 0.028 + breathe * 0.012 + flash * 0.1 + charge * 0.12;
      halo.scale.setScalar(1.04 + breathe * 0.04 + flash * 0.3 - charge * 0.12);
      coreMaterial.opacity = breathe * 0.008 + flash * 0.05 + charge * 0.08;
      core.scale.setScalar(0.5 + breathe * 0.02 + flash * 0.1 - charge * 0.06);
      flareMaterial.opacity = flash * 0.08 + charge * 0.04;
      flare.scale.setScalar(1.15 + breathe * 0.06 + flash * 0.35 - charge * 0.2);

      ringMaterial.opacity = state.hover * 0.18 + flash * 0.1 + charge * 0.12;
      ring.scale.setScalar(1 + state.hover * 0.04 + breathe * 0.008 - charge * 0.08);
      ring.quaternion.copy(camera.quaternion);

      light.intensity = 0.28 + breathe * 0.1 + flash * 1.8 + charge * 1.4;
      light.distance = 10 + flash * 6 + charge * 2;

      sparkMaterial.uniforms.uTime.value = elapsed;
      sparkMaterial.uniforms.uScale.value =
        (camera.userData.viewScale ?? 900) * 1.0;

      group.updateMatrixWorld();
    },
    setHovered(value) {
      options.hovered = Boolean(value);
    },
    setEgg(value) {
      state.egg = clamp(value, 0, 1);
    },
    setCharge(value) {
      state.chargeTarget = clamp(Number(value) || 0, 0, 1);
    },
    flash(strength = 1) {
      state.flash = Math.min(2.2, state.flash + strength);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      edgeGeometry.dispose();
      edgeMaterial.dispose();
      coreMaterial.map?.dispose();
      coreMaterial.dispose();
      haloMaterial.map?.dispose();
      haloMaterial.dispose();
      flareTexture.dispose();
      flareMaterial.dispose();
      hitGeometry.dispose();
      hitMaterial.dispose();
      ringGeometry.dispose();
      ringMaterial.dispose();
      sparkGeometry.dispose();
      sparkMaterial.dispose();
    },
  };
}
