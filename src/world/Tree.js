import * as THREE from 'three';
import { config } from '../config.js';
import { makeRandom, lerp, clamp } from '../utils/math.js';
import { makeNeedleTexture } from '../utils/textures.js';
import { TREE, profileRadius, yAt, radiusAtY } from './treeShape.js';
import { buildNeedleTree } from './needleTree.js';
import { buildV4Tree } from './v4Tree.js';
import { buildV5Tree } from './v5Tree.js';

/**
 * V3 keeps two candidate canopies side by side:
 *   - `needle` (default): the instanced-needle skeleton ported from version A,
 *     which holds up at close range where the old cards read as flat decals.
 *   - `card`: the v29 alpha-card canopy, kept as a working comparison baseline
 *     (`?tree=card`). Both are real, running builds; the choice is documented
 *     in docs/V3-FUSION-REPORT.md with matched screenshots.
 */


function addQuad(buffers, pos, right, up, width, height, tint, ao, phase = 0) {
  const n = new THREE.Vector3().crossVectors(right, up).normalize();
  const hw = right.clone().multiplyScalar(width * 0.5);
  const hh = up.clone().multiplyScalar(height * 0.5);

  const corners = [
    pos.clone().sub(hw).sub(hh),
    pos.clone().add(hw).sub(hh),
    pos.clone().add(hw).add(hh),
    pos.clone().sub(hw).add(hh),
  ];

  const uv = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];

  const shade = clamp(0.3 + 0.7 * ao, 0, 1);
  const order = [0, 1, 2, 0, 2, 3];
  for (const i of order) {
    buffers.position.push(corners[i].x, corners[i].y, corners[i].z);
    buffers.normal.push(n.x, n.y, n.z);
    buffers.uv.push(uv[i][0], uv[i][1]);
    buffers.color.push(tint.r * shade, tint.g * shade, tint.b * shade);
    buffers.phase.push(phase);
  }
}

function buildLightStrings(random, radiusScale = 1.03) {
  const lights = [];
  const strings = 3;
  const perString = 268;

  for (let s = 0; s < strings; s += 1) {
    const offset = (s / strings) * Math.PI * 2;
    for (let i = 0; i < perString; i += 1) {
      const t = i / (perString - 1);
      const y = 0.52 + t * (TREE.height - 0.62);
      const turns = 2.9;
      const angle =
        offset +
        t * Math.PI * 2 * turns +
        Math.sin(t * 7.4 + s * 1.7) * 0.09 +
        random.range(-0.05, 0.05);
      const radius = radiusAtY(y) * radiusScale + 0.04 + random.range(-0.05, 0.06);
      lights.push({
        position: new THREE.Vector3(
          Math.cos(angle) * radius,
          y + random.range(-0.07, 0.07),
          Math.sin(angle) * radius,
        ),
        phase: random.range(0, Math.PI * 2),
        speed: random.range(0.35, 1.5),
        warm: random.next(),
      });
    }
  }

  return lights;
}

export function createCardTree(options = {}) {
  const density = clamp(options.density ?? 1, 0.5, 1.2);
  const random = makeRandom(11);
  const group = new THREE.Group();
  group.name = 'tree';

  const buffers = {
    position: [],
    normal: [],
    uv: [],
    color: [],
    phase: [],
  };

  const deep = new THREE.Color(config.theme.treeDeep);
  const mid = new THREE.Color(config.theme.treeMid);
  const light = new THREE.Color(config.theme.treeLight);
  const frost = new THREE.Color(config.theme.frost);
  const ember = new THREE.Color('#7b4a26');

  const branches = [];
  const tips = [];

  const tiers = Math.max(20, Math.round(TREE.tiers * (0.82 + density * 0.18)));

  for (let ti = 0; ti < tiers; ti += 1) {
    const t = ti / (tiers - 1);
    const y = yAt(t);
    const localR = profileRadius(t);
    const ringCount = Math.max(5, Math.round(lerp(22, 6, Math.pow(t, 0.68)) * density));
    const twist = ti * 2.399963 + random.range(-0.3, 0.3);

    for (let bi = 0; bi < ringCount; bi += 1) {
      const angle = twist + (bi / ringCount) * Math.PI * 2 + random.range(-0.09, 0.09);
      const dir = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      const length = localR * random.range(0.9, 1.05) * (ti < 3 ? 1.08 : 1);
      if (length < 0.1) continue;

      const droop = length * random.range(0.1, 0.24) + (ti < 4 ? 0.08 : 0);
      const start = new THREE.Vector3(
        dir.x * 0.1,
        y + random.range(-0.04, 0.04),
        dir.z * 0.1,
      );
      const control = new THREE.Vector3(
        dir.x * length * 0.62,
        y + length * 0.12 - droop * 0.08,
        dir.z * length * 0.62,
      );
      const end = new THREE.Vector3(dir.x * length, y - droop, dir.z * length);
      const curve = new THREE.QuadraticBezierCurve3(start, control, end);

      const sprigCount = Math.max(
        12,
        Math.round(lerp(22, 32, clamp(length / TREE.baseRadius, 0, 1)) * random.range(0.9, 1.1)),
      );

      for (let si = 0; si < sprigCount; si += 1) {
        const u = clamp(0.2 + ((si + random.range(-0.3, 0.3)) / sprigCount) * 0.82, 0.16, 1);
        const p = curve.getPoint(u);
        const tangent = curve.getTangent(u).normalize();

        const radial = new THREE.Vector3(p.x, 0, p.z);
        if (radial.lengthSq() < 1e-5) radial.copy(dir);
        radial.normalize();

        const roll = random.range(-0.9, 0.9);
        const normal = radial.clone().applyAxisAngle(tangent, roll);
        const right = new THREE.Vector3().crossVectors(tangent, normal).normalize();
        const up = new THREE.Vector3().crossVectors(normal, right).normalize();

        const scale = 0.56 + (length / TREE.baseRadius) * 0.3;
        const size = scale * random.range(0.88, 1.18) * (0.86 + Math.sin(u * Math.PI) * 0.2);

        let tint = deep.clone().lerp(mid, random.range(0.35, 0.95));
        if (u > 0.7) tint.lerp(light, random.range(0.08, 0.42));
        if (u < 0.32) tint.lerp(ember, random.range(0.02, 0.1));
        tint.multiplyScalar(random.range(0.86, 1.12));

        const ao = clamp(0.32 + Math.pow(u, 0.7) * 0.7, 0, 1) * random.range(0.9, 1.0);
        const phase = random.range(0, Math.PI * 2);

        addQuad(buffers, p, right, up, size * 1.02, size * 1.08, tint, ao, phase);

        // cross card: cheap volume, stops the tree reading as flat decals
        const roll2 = roll + random.range(1.15, 1.75);
        const normal2 = radial.clone().applyAxisAngle(tangent, roll2);
        const right2 = new THREE.Vector3().crossVectors(tangent, normal2).normalize();
        const up2 = new THREE.Vector3().crossVectors(normal2, right2).normalize();
        const tint2 = tint.clone().multiplyScalar(random.range(0.78, 0.96));
        addQuad(buffers, p, right2, up2, size * 0.94, size, tint2, ao * 0.92, phase + 1.7);

        // frosted tips: a pale tint on a minority of cards, no extra geometry
        if (u > 0.8 && random.next() < 0.12) {
          const snowTint = tint.clone().lerp(frost, random.range(0.34, 0.62));
          addQuad(
            buffers,
            p.clone().add(new THREE.Vector3(0, 0.03, 0)),
            right,
            up,
            size * 0.62,
            size * 0.44,
            snowTint,
            ao,
            phase,
          );
        }
      }

      // three extra cards on the last stretch of every bough close the silhouette
      for (let k = 0; k < 3; k += 1) {
        const u = 0.88 + k * 0.045;
        const p = curve.getPoint(u);
        const tangent = curve.getTangent(u).normalize();
        const radial = new THREE.Vector3(p.x, 0, p.z).normalize();
        const normal = radial.clone().applyAxisAngle(tangent, random.range(-0.5, 0.5));
        const right = new THREE.Vector3().crossVectors(tangent, normal).normalize();
        const up = new THREE.Vector3().crossVectors(normal, right).normalize();
        const size = (0.76 + (length / TREE.baseRadius) * 0.34) * random.range(0.95, 1.2);
        const tint = mid.clone().lerp(light, random.range(0.25, 0.55));
        addQuad(buffers, p, right, up, size * 1.05, size * 1.12, tint, 0.92, random.range(0, 6.2));
      }

      branches.push({ curve, t, angle, length });

      const tip = curve.getPoint(random.range(0.84, 0.98));
      tips.push({ position: tip, t, angle });
    }
  }

  // a slender crown so the tip resolves instead of ending in a blunt hole
  for (let i = 0; i < 12; i += 1) {
    const angle = (i / 12) * Math.PI * 2;
    const dir = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
    const p = new THREE.Vector3(
      dir.x * 0.06,
      TREE.baseY + TREE.height + random.range(-0.06, 0.16),
      dir.z * 0.06,
    );
    const normal = dir.clone();
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), normal).normalize();
    const up = new THREE.Vector3().crossVectors(normal, right).normalize();
    addQuad(
      buffers,
      p,
      right,
      up,
      0.34,
      0.78,
      mid.clone().lerp(light, 0.4),
      0.86,
      random.range(0, 6.28),
    );
  }

  const lightPoints = buildLightStrings(random);
  for (let i = 0; i < 150; i += 1) {
    const pick = tips[random.int(0, tips.length - 1)];
    if (!pick) break;
    lightPoints.push({
      position: pick.position
        .clone()
        .add(new THREE.Vector3(random.range(-0.05, 0.05), random.range(-0.16, -0.04), random.range(-0.05, 0.05))),
      phase: random.range(0, Math.PI * 2),
      speed: random.range(0.5, 1.5),
      warm: random.next(),
    });
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(buffers.position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(buffers.normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(buffers.uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(buffers.color, 3));
  geometry.computeBoundingSphere();

  const needleTexture = makeNeedleTexture(512);
  needleTexture.wrapS = THREE.ClampToEdgeWrapping;
  needleTexture.wrapT = THREE.ClampToEdgeWrapping;

  const material = new THREE.MeshStandardMaterial({
    map: needleTexture,
    color: '#ffffff',
    vertexColors: true,
    alphaTest: 0.28,
    transparent: false,
    side: THREE.DoubleSide,
    roughness: 0.74,
    metalness: 0.02,
    emissive: new THREE.Color('#0a2419'),
    emissiveIntensity: 0.38,
    envMapIntensity: 0.32,
  });

  const foliage = new THREE.Mesh(geometry, material);
  foliage.name = 'foliage';
  group.add(foliage);

  // dark inner volume: gaps between needles read as shadow, not sky
  const profile = [];
  const steps = 16;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    profile.push(new THREE.Vector2(Math.max(0.02, profileRadius(t) * 0.5), yAt(t)));
  }
  const coreGeometry = new THREE.LatheGeometry(profile, 24);
  const coreMaterial = new THREE.MeshStandardMaterial({
    color: '#06140f',
    roughness: 1,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const core = new THREE.Mesh(coreGeometry, coreMaterial);
  core.name = 'tree-core';
  group.add(core);

  const trunkGeometry = new THREE.CylinderGeometry(0.09, 0.34, 2.2, 12, 1);
  const trunkMaterial = new THREE.MeshStandardMaterial({
    color: '#1a110b',
    roughness: 0.98,
    metalness: 0,
  });
  const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
  trunk.position.y = 1.05;
  group.add(trunk);

  return {
    group,
    foliage,
    core,
    trunk,
    branches,
    tips,
    lightPoints,
    scheme: 'card',
    setNeedleRatio() {},
    setWave() {},
    setWarm() {},
    update() {},
    dispose() {
      geometry.dispose();
      coreGeometry.dispose();
      trunkGeometry.dispose();
      material.dispose();
      coreMaterial.dispose();
      trunkMaterial.dispose();
      needleTexture.dispose();
    },
  };
}

/** V3 默认树冠：实例化针叶 + 版本 B 的轮廓与配色。 */
function createNeedleCanopy(options = {}) {
  const random = makeRandom(11);
  const density = clamp(options.density ?? 1, 0.4, 1.2);
  const base = options.needleCount ?? 62000;
  const tree = buildNeedleTree({
    count: Math.round(base * density),
    seed: options.seed ?? 20261225,
  });

  const lightPoints = buildLightStrings(random, 1.08);
  for (let i = 0; i < 150; i += 1) {
    const pick = tree.tips[random.int(0, tree.tips.length - 1)];
    if (!pick) break;
    lightPoints.push({
      position: pick.position
        .clone()
        .add(new THREE.Vector3(random.range(-0.05, 0.05), random.range(-0.2, -0.05), random.range(-0.05, 0.05))),
      phase: random.range(0, Math.PI * 2),
      speed: random.range(0.5, 1.5),
      warm: random.next(),
    });
  }

  return {
    ...tree,
    lightPoints,
    branches: tree.branches,
    scheme: 'needle',
  };
}

/** V4 默认树冠：真实枝条影像 + 多层枝叶簇 + 细枝剪影。 */
function createV4Canopy(options = {}) {
  const random = makeRandom(11);
  const density = clamp(options.density ?? 1, 0.55, 1.2);
  const tree = buildV4Tree({
    density,
    style: options.style === 'cluster' ? 'cluster' : 'photo',
    seed: options.seed ?? 20261225,
  });

  const lightPoints = buildLightStrings(random, 1.08);
  for (let i = 0; i < 150; i += 1) {
    const pick = tree.tips[random.int(0, tree.tips.length - 1)];
    if (!pick) break;
    lightPoints.push({
      position: pick.position
        .clone()
        .add(new THREE.Vector3(random.range(-0.05, 0.05), random.range(-0.2, -0.05), random.range(-0.05, 0.05))),
      phase: random.range(0, Math.PI * 2),
      speed: random.range(0.5, 1.5),
      warm: random.next(),
    });
  }

  return {
    ...tree,
    lightPoints,
    scheme: 'v4',
  };
}

/** V5 默认树冠：三维枝干 + 随机朝向叶簇，不再使用水平枝盘。 */
function createV5Canopy(options = {}) {
  const tree = buildV5Tree({
    density: clamp(options.density ?? 1, 0.6, 1.2),
    seed: options.seed ?? 20261225,
    assets: options.assets,
    needleTiers: options.needleTiers,
  });
  return {
    ...tree,
    scheme: 'v5',
  };
}

export function createTree(options = {}) {
  if (options.scheme === 'card') return createCardTree(options);
  if (options.scheme === 'needle') return createNeedleCanopy(options);
  if (options.scheme === 'v4') return createV4Canopy(options);
  return createV5Canopy(options);
}
