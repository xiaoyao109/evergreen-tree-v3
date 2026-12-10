import * as THREE from 'three';
import { config } from '../config.js';
import { clamp, lerp, makeRandom, smoothstep } from '../utils/math.js';
import { TREE, profileRadius, yAt } from './treeShape.js';

/**
 * 针叶树冠（V3）
 * ---------------------------------------------------------------------
 * 版本 A 的针叶实例化方案解决了版本 B「近看是一叠大卡片」的问题：
 *   1. 骨架：自下而上分层，每层一圈下垂主枝，主枝两侧交替长出侧枝；
 *      主枝和侧枝都是带下垂弧度的空间曲线，外轮廓沿用版本 B 的 profileRadius。
 *   2. 针叶：沿每根枝条按弧长配额采样，用 InstancedMesh 一次绘制。
 *      叶片法线取「枝面朝上」的方向，所以同一片枝叶有连贯明暗，
 *      靠近树芯的针叶烘焙了环境遮蔽，形成内外层次而不是一张平面贴图。
 *   3. 树芯：深色锥体藏在轮廓以内，保证低画质档位下也不会透光见底。
 *
 * 与版本 A 的差异：树高、外轮廓、随机种子和配色全部沿用版本 B；
 * 针叶数量按 B 的尺度重新配比，并叠加了「自上而下的光波」自发光。
 */

const TAU = Math.PI * 2;
const UP_AXIS = new THREE.Vector3(0, 1, 0);

const needleVertexPars = /* glsl */ `
  attribute vec4 aSeed;
  uniform float uTime;
  uniform float uSway;
  varying vec3 vTreePos;
`;

const needleProject = /* glsl */ `
  vec4 treePos = instanceMatrix * vec4( transformed, 1.0 );
  float swayAmp = uSway * 0.0095 * smoothstep( 0.0, 3.2, length( treePos.xz ) ) * ( 0.35 + 0.65 * aSeed.y );
  float swayPhase = uTime * 0.72 + treePos.y * 0.52 + aSeed.x * 6.2831853;
  treePos.x += sin( swayPhase ) * swayAmp + sin( swayPhase * 2.3 + 1.7 ) * swayAmp * 0.3;
  treePos.z += cos( swayPhase * 0.83 ) * swayAmp * 0.8;
  vTreePos = treePos.xyz;
  vec4 mvPosition = modelViewMatrix * treePos;
  gl_Position = projectionMatrix * mvPosition;
`;

const needleFragmentPars = /* glsl */ `
  uniform float uWave;
  uniform float uWaveStrength;
  uniform float uWarm;
  varying vec3 vTreePos;
`;

const needleGlow = /* glsl */ `
  {
    float dw = ( vTreePos.y - uWave ) / 0.62;
    float wave = exp( - dw * dw ) * uWaveStrength;
    totalEmissiveRadiance += vec3( 1.0, 0.60, 0.26 ) * diffuseColor.rgb * wave * 3.4;
    totalEmissiveRadiance += diffuseColor.rgb * uWarm * 0.30;
  }
`;

const needleNormalBegin = THREE.ShaderChunk.normal_fragment_begin.replace(
  'normal *= faceDirection;',
  '',
);

/**
 * 树芯贴图：细密的竖向针叶噪点，让内层看起来是「阴影里的枝叶」，
 * 而不是一块光滑的塑料圆锥。
 */
function makeCoreTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0a1a12';
  ctx.fillRect(0, 0, size, size);
  let seed = 20261225;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < 2600; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 4 + rand() * 12;
    const lift = rand() * 0.5;
    const shade = 0.1 + rand() * 0.32;
    ctx.strokeStyle = `rgba(${Math.round(18 + shade * 40)},${Math.round(
      42 + shade * 72,
    )},${Math.round(30 + shade * 46)},${0.35 + lift * 0.4})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 3, y + len);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 5);
  texture.anisotropy = 4;
  return texture;
}

/**
 * 内层暗色枝叶簇。
 * 单根针叶再密，近距离也会从树芯表面看出「光滑圆锥」。
 * 这里用一簇 7 片的下垂针叶做成一个小枝团，随机塞进树体内部，
 * 让暗部呈现不规则的枝叶剪影，同时挡住树芯的直边。
 */
function makeInnerSprigGeometry() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const blades = 7;
  for (let b = 0; b < blades; b += 1) {
    const angle = (b / blades) * Math.PI * 2 + (b % 2) * 0.22;
    const dirX = Math.sin(angle);
    const dirZ = Math.cos(angle);
    const sideX = Math.cos(angle) * 0.085;
    const sideZ = -Math.sin(angle) * 0.085;
    const droop = 0.22 + (b % 3) * 0.05;
    const len = 0.86 + (b % 2) * 0.14;
    const base = positions.length / 3;
    positions.push(
      -sideX, 0, -sideZ,
      sideX, 0, sideZ,
      dirX * len * 0.55 - sideX * 0.55, len * 0.48 - droop * 0.3, dirZ * len * 0.55 - sideZ * 0.55,
      dirX * len * 0.55 + sideX * 0.55, len * 0.48 - droop * 0.3, dirZ * len * 0.55 + sideZ * 0.55,
      dirX * len, len - droop, dirZ * len,
    );
    for (let n = 0; n < 5; n += 1) normals.push(0, 1, 0);
    uvs.push(0, 0, 1, 0, 0.25, 0.5, 0.75, 0.5, 0.5, 1);
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

function measure(points) {  const cumulative = [0];
  for (let i = 1; i < points.length; i += 1) {
    cumulative.push(cumulative[i - 1] + points[i].distanceTo(points[i - 1]));
  }
  return { cumulative, length: cumulative[cumulative.length - 1] };
}

function pointAt(points, cumulative, t) {
  const target = clamp(t, 0, 1) * cumulative[cumulative.length - 1];
  let i = 0;
  while (i < points.length - 2 && cumulative[i + 1] < target) i += 1;
  const start = cumulative[i];
  const end = cumulative[i + 1];
  const f = end > start ? (target - start) / (end - start) : 0;
  return points[i].clone().lerp(points[i + 1], f);
}

function sample(branch, t, outPoint, outTangent) {
  const target = clamp(t, 0, 1) * branch.length;
  const { points, cumulative } = branch;
  let i = 0;
  while (i < points.length - 2 && cumulative[i + 1] < target) i += 1;
  const a = points[i];
  const b = points[i + 1];
  const start = cumulative[i];
  const end = cumulative[i + 1];
  const f = end > start ? (target - start) / (end - start) : 0;
  outPoint.copy(a).lerp(b, f);
  outTangent.copy(b).sub(a).normalize();
}

function upNormal(side, direction, slope) {
  const tangent = new THREE.Vector3(
    direction.x * Math.cos(slope),
    Math.sin(slope),
    direction.z * Math.cos(slope),
  );
  const normal = new THREE.Vector3().crossVectors(side, tangent).normalize();
  return normal.addScaledVector(direction, 0.3).normalize();
}

/**
 * 生成骨架：主枝 + 侧枝。返回的 tips 只包含主枝枝梢，用来挂装饰球。
 */
export function buildSkeleton(seed = 20261225) {
  const random = makeRandom(seed);
  const branches = [];
  const tips = [];
  const tiers = 15;

  for (let k = 0; k < tiers; k += 1) {
    const s = (k + 0.32) / (tiers + 0.1);
    const y0 = yAt(s);
    const reach = profileRadius(s) * 1.015;
    const count = Math.max(4, Math.round(lerp(14, 5, Math.pow(s, 0.82))));
    const phase = random.range(0, TAU);

    for (let i = 0; i < count; i += 1) {
      const phi = phase + (i / count) * TAU + random.range(-0.1, 0.1);
      const length = reach * random.range(0.9, 1.05);
      if (length < 0.09) continue;

      const rise = random.range(0.13, 0.23);
      const droop = random.range(0.38, 0.5);
      const radial = new THREE.Vector3(Math.cos(phi), 0, Math.sin(phi));
      const side = new THREE.Vector3(-Math.sin(phi), 0, Math.cos(phi));

      const points = [];
      const steps = 14;
      for (let j = 0; j <= steps; j += 1) {
        const u = j / steps;
        const rho = length * (1.04 * u - 0.04 * u * u);
        const y = y0 + length * (rise * u - droop * u * u);
        points.push(new THREE.Vector3(radial.x * rho, y, radial.z * rho));
      }
      const mainSlope = Math.atan((rise - droop) / 1.0);
      const main = {
        points,
        ...measure(points),
        up: upNormal(side, radial, mainSlope),
        s,
        isMain: true,
        scale: 1,
      };
      branches.push(main);

      const tip = points[points.length - 1];
      tips.push({ position: tip.clone(), direction: radial.clone(), s, t: s });

      const twigCount = Math.min(8, Math.max(2, Math.round(length * 1.55)));
      for (let j = 0; j <= twigCount; j += 1) {
        const u = 0.14 + (j / twigCount) * 0.82;
        const origin = pointAt(main.points, main.cumulative, u);
        const sign = j % 2 === 0 ? 1 : -1;
        const angle = sign * (0.98 - 0.36 * u) + random.range(-0.08, 0.08);
        const twigLength = length * 0.42 * Math.pow(1 - u, 0.72) + 0.06 + random.range(0, 0.03);
        if (twigLength < 0.07) continue;

        const twigDir = radial.clone().applyAxisAngle(UP_AXIS, angle);
        const twigSide = side.clone().applyAxisAngle(UP_AXIS, angle);
        const twigPoints = [];
        const twigSteps = 6;
        for (let m = 0; m <= twigSteps; m += 1) {
          const v = m / twigSteps;
          const d = twigLength * v;
          const y = origin.y - twigLength * (0.06 * v + 0.24 * v * v);
          twigPoints.push(new THREE.Vector3(origin.x + twigDir.x * d, y, origin.z + twigDir.z * d));
        }
        branches.push({
          points: twigPoints,
          ...measure(twigPoints),
          up: upNormal(twigSide, twigDir, -0.26),
          s,
          isMain: false,
          scale: 0.74,
        });
      }
    }
  }

  return { branches, tips };
}

/**
 * 生成整棵树：针叶网格 + 树芯 + 树干。
 */
export function buildNeedleTree(options = {}) {
  const count = Math.max(6000, Math.round(options.count ?? 64000));
  const random = makeRandom(options.seed ?? 20261225);
  const { branches, tips } = buildSkeleton(options.seed ?? 20261225);

  const totalLength = branches.reduce((sum, branch) => sum + branch.length, 0);
  const quotas = branches.map((branch) => (branch.length / totalLength) * count);
  const counts = quotas.map((q) => Math.floor(q));
  let remainder = count - counts.reduce((sum, c) => sum + c, 0);
  const byRemainder = quotas
    .map((q, i) => ({ i, fraction: q - Math.floor(q) }))
    .sort((a, b) => b.fraction - a.fraction);
  for (let k = 0; k < byRemainder.length && remainder > 0; k += 1) {
    counts[byRemainder[k].i] += 1;
    remainder -= 1;
  }

  const matrices = new Float32Array(count * 16);
  const colors = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);

  const deep = new THREE.Color(config.theme.treeDeep);
  const mid = new THREE.Color(config.theme.treeMid);
  const light = new THREE.Color(config.theme.treeLight);
  const frostColor = new THREE.Color(config.theme.frost);
  const color = new THREE.Color();

  const matrix = new THREE.Matrix4();
  const point = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();
  const perpendicular = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const axisX = new THREE.Vector3();
  const axisZ = new THREE.Vector3();
  const base = new THREE.Vector3();

  let index = 0;
  branches.forEach((branch, branchIndex) => {
    const n = counts[branchIndex];
    for (let i = 0; i < n; i += 1) {
      const t = branch.isMain ? random.range(0.24, 1) : random.range(0.04, 1);
      sample(branch, t, point, tangent);

      side.crossVectors(tangent, branch.up);
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
      side.normalize();
      const azimuth = random.range(0, TAU);
      perpendicular
        .copy(side)
        .multiplyScalar(Math.cos(azimuth))
        .addScaledVector(branch.up, Math.sin(azimuth) * 0.55)
        .normalize();

      const forward = random.range(0.58, 1.16);
      direction
        .copy(tangent)
        .multiplyScalar(Math.cos(forward))
        .addScaledVector(perpendicular, Math.sin(forward))
        .normalize();

      const length = branch.scale * random.range(0.115, 0.185);
      const width = length * random.range(0.09, 0.125);
      axisX.crossVectors(direction, branch.up);
      if (axisX.lengthSq() < 1e-6) axisX.set(1, 0, 0);
      axisX.normalize();
      // 关键：局部 +Z 要指向枝面上方，否则针叶背光，整棵树会发黑
      axisZ.crossVectors(direction, axisX).normalize();
      base.copy(point).addScaledVector(perpendicular, 0.004);

      matrix.makeBasis(axisX.multiplyScalar(width), direction.multiplyScalar(length), axisZ);
      matrix.setPosition(base);
      matrix.toArray(matrices, index * 16);

      const rho = Math.hypot(point.x, point.z);
      const env = Math.max(profileRadius(branch.s), 0.05);
      const depth = clamp(rho / env, 0, 1.1);
      const occlusion = lerp(0.42, 1, smoothstep(0.06, 0.72, depth));
      color.copy(deep).lerp(mid, smoothstep(0.1, 0.62, depth));
      color.lerp(light, smoothstep(0.5, 1.04, depth) * random.range(0.2, 0.62));
      color.multiplyScalar(occlusion * random.range(0.82, 1.14));

      const facingUp = clamp(axisZ.y * 0.82 + 0.5, 0, 1);
      const frost = 0.3 * smoothstep(0.55, 1.05, depth) * Math.pow(random.next(), 2.4) * facingUp;
      color.lerp(frostColor, clamp(frost, 0, 0.62));

      colors[index * 3] = color.r;
      colors[index * 3 + 1] = color.g;
      colors[index * 3 + 2] = color.b;

      seeds[index * 4] = random.next();
      seeds[index * 4 + 1] = random.next();
      seeds[index * 4 + 2] = branch.s;
      seeds[index * 4 + 3] = random.next();
      index += 1;
    }
  });

  // 打乱实例顺序：降档时只要减小 count，就是均匀变稀疏，不会整片缺一块。
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i -= 1) {
    const j = Math.floor(random.next() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const shuffledMatrices = new Float32Array(count * 16);
  const shuffledColors = new Float32Array(count * 3);
  const shuffledSeeds = new Float32Array(count * 4);
  for (let i = 0; i < count; i += 1) {
    const from = order[i];
    shuffledMatrices.set(matrices.subarray(from * 16, from * 16 + 16), i * 16);
    shuffledColors.set(colors.subarray(from * 3, from * 3 + 3), i * 3);
    shuffledSeeds.set(seeds.subarray(from * 4, from * 4 + 4), i * 4);
  }

  // 单片针叶：上窄下宽的两三角形薄片，法线朝枝面外侧。
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.17, 1, 0, -0.17, 1, 0]), 3),
  );
  geometry.setAttribute(
    'normal',
    new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(shuffledSeeds, 4));

  const uniforms = {
    uTime: { value: 0 },
    uSway: { value: 1 },
    uWave: { value: -20 },
    uWaveStrength: { value: 0 },
    uWarm: { value: 0 },
  };

  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.76,
    metalness: 0.02,
    side: THREE.DoubleSide,
    envMapIntensity: 0.56,
    emissive: new THREE.Color('#0a2417'),
    emissiveIntensity: 0.8,
  });

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${needleVertexPars}`)
      .replace('#include <project_vertex>', needleProject);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${needleFragmentPars}`)
      .replace('#include <normal_fragment_begin>', needleNormalBegin)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${needleGlow}`);
  };
  material.customProgramCacheKey = () => 'evergreen-v3-needles';

  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix = new THREE.InstancedBufferAttribute(shuffledMatrices, 16);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(shuffledColors, 3);
  mesh.frustumCulled = false;
  mesh.name = 'foliage';

  // 树芯：藏在轮廓以内，缝隙里只露出暗绿，不会透出天空。
  // 半径收窄到 0.34，并叠加针叶噪点，避免近距离看到一整块光滑的圆锥。
  const profile = [];
  const steps = 30;
  for (let i = 0; i <= steps; i += 1) {
    const s = i / steps;
    profile.push(new THREE.Vector2(Math.max(0.015, profileRadius(s) * 0.34), yAt(s) - 0.02));
  }
  const coreGeometry = new THREE.LatheGeometry(profile, 24);
  const coreTexture = makeCoreTexture();
  const coreMaterial = new THREE.MeshStandardMaterial({
    color: '#0b2418',
    map: coreTexture,
    bumpMap: coreTexture,
    bumpScale: 0.12,
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide,
    emissive: '#04150e',
    emissiveIntensity: 0.4,
  });
  const core = new THREE.Mesh(coreGeometry, coreMaterial);
  core.name = 'tree-core';

  const trunkHeight = 1.9;
  const trunkGeometry = new THREE.CylinderGeometry(0.1, 0.34, trunkHeight, 12, 1);
  const trunkMaterial = new THREE.MeshStandardMaterial({
    color: '#160f0a',
    roughness: 0.97,
    metalness: 0,
  });
  const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
  trunk.position.y = trunkHeight * 0.5 - 0.18;
  trunk.name = 'tree-trunk';

  // 内层暗枝叶：填满树体内部，近看不会露出一根光滑的树芯
  const sprigCount = Math.max(900, Math.round(count * 0.03));
  const sprigGeometry = makeInnerSprigGeometry();
  const sprigMaterial = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.98,
    metalness: 0,
    side: THREE.DoubleSide,
    emissive: '#061711',
    emissiveIntensity: 0.5,
  });
  const sprigs = new THREE.InstancedMesh(sprigGeometry, sprigMaterial, sprigCount);
  sprigs.name = 'inner-foliage';
  sprigs.frustumCulled = false;
  const sprigDummy = new THREE.Object3D();
  const sprigColor = new THREE.Color();
  const sprigRandom = makeRandom((options.seed ?? 20261225) + 17);
  for (let i = 0; i < sprigCount; i += 1) {
    const s = sprigRandom.range(0.012, 0.955);
    const angle = sprigRandom.range(0, TAU);
    const rr = profileRadius(s) * sprigRandom.range(0.06, 0.5);
    const y = yAt(s) + sprigRandom.range(-0.16, 0.16);
    sprigDummy.position.set(Math.sin(angle) * rr, y, Math.cos(angle) * rr);
    sprigDummy.rotation.set(0, angle, 0);
    sprigDummy.rotateX(Math.PI * 0.5 + sprigRandom.range(-0.32, 0.1));
    const scale = sprigRandom.range(0.24, 0.44);
    sprigDummy.scale.set(scale, scale, scale);
    sprigDummy.updateMatrix();
    sprigs.setMatrixAt(i, sprigDummy.matrix);
    sprigColor.setHSL(0.33, sprigRandom.range(0.26, 0.42), sprigRandom.range(0.05, 0.09));
    sprigs.setColorAt(i, sprigColor);
  }
  sprigs.instanceMatrix.needsUpdate = true;
  sprigs.instanceColor.needsUpdate = true;

  const group = new THREE.Group();
  group.name = 'tree';
  group.add(mesh, core, sprigs, trunk);

  return {
    group,
    foliage: mesh,
    core,
    trunk,
    uniforms,
    branches,
    tips,
    needleCount: count,
    setNeedleRatio(ratio) {
      mesh.count = Math.max(2000, Math.floor(count * clamp(ratio, 0.15, 1)));
    },
    setWave(y, strength) {
      uniforms.uWave.value = y;
      uniforms.uWaveStrength.value = strength;
    },
    setWarm(value) {
      uniforms.uWarm.value = clamp(value, 0, 1);
    },
    update(time) {
      uniforms.uTime.value = time;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      coreGeometry.dispose();
      coreMaterial.dispose();
      coreTexture.dispose();
      sprigGeometry.dispose();
      sprigMaterial.dispose();
      trunkGeometry.dispose();
      trunkMaterial.dispose();
    },
  };
}
