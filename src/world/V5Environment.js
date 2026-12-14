import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeGlowTexture, makeShadowTexture } from '../utils/textures.js';
import { mergeStaticByMaterial } from './mergeStatic.js';
import { makeRandom } from '../utils/math.js';
import { createStonePath } from './StonePath.js';

/**
 * V5 冬夜环境
 * ---------------------------------------------------------------------------
 * V4 为了躲避低模感，把木屋、路灯和大部分森林全部删掉，结果背景像摄影棚。
 * V5 不用一排圆锥充数：中景是带真实枝干、枝叶簇和积雪的冷杉，左侧是
 * 原木小屋，路面有灯笼；远景再用两层树线补足纵深。
 */

const UP = new THREE.Vector3(0, 1, 0);

function makeCrossedTreeGeometry() {
  const front = new THREE.PlaneGeometry(1, 1, 1, 1);
  front.translate(0, 0.5, 0);
  const side = front.clone();
  side.rotateY(Math.PI / 2);
  const merged = mergeGeometries([front, side], false);
  front.dispose();
  side.dispose();
  return merged;
}

function createPhotoForest({ sampleHeight, texture, radius, count, minHeight, maxHeight, color, seed, jitter = 3 }) {
  const random = makeRandom(seed);
  const mesh = new THREE.InstancedMesh(makeCrossedTreeGeometry(), new THREE.MeshBasicMaterial({
    map: texture,
    alphaTest: 0.26,
    transparent: false,
    side: THREE.DoubleSide,
    depthWrite: true,
    // 让 31/46/58 米的三层树环真正被夜雾分开。V7 为了让“森林不消失”
    // 把雾关掉，结果所有树都同样清晰，像一堵贴纸墙；雾打开后近、中、远
    // 才有连续的明度差，同时树林本身仍然完整可见。
    fog: true,
    color: '#ffffff',
  }), count);
  mesh.name = `v5-photo-forest-${radius}`;
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < count; i += 1) {
    const spacing = (Math.PI * 2) / count;
    const angle = (i / count) * Math.PI * 2 + random.range(-0.52, 0.52) * spacing;
    // 让树环出现几处自然的疏密和前后错落，而不是所有树都钉在同一个半径上。
    const clump = Math.sin(angle * 3 + seed * 0.73) * 2.6 + Math.sin(angle * 7 + seed * 1.9) * 1.0;
    const r = radius + clump + random.range(-jitter, jitter);
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    const height = random.next() < 0.035 ? 0.001 : random.range(minHeight, maxHeight);
    const width = height * random.range(0.56, 0.7);
    dummy.position.set(x, sampleHeight(x, z) - 0.16, z);
    dummy.rotation.set(0, angle + random.range(-0.12, 0.12), 0);
    dummy.scale.set(width * (random.next() < 0.34 ? -1 : 1), height, width);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    tint.set(color).offsetHSL(random.range(-0.012, 0.012), random.range(-0.04, 0.04), random.range(-0.035, 0.035));
    mesh.setColorAt(i, tint);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

function createMidgroundTrees({ sampleHeight, texture, specs }) {
  const mesh = new THREE.InstancedMesh(makeCrossedTreeGeometry(), new THREE.MeshBasicMaterial({
    map: texture,
    alphaTest: 0.28,
    transparent: false,
    side: THREE.DoubleSide,
    depthWrite: true,
    fog: true,
    color: '#748b93',
  }), specs.length);
  mesh.name = 'v5-photo-midground';
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  specs.forEach((spec, i) => {
    const width = spec.h * 0.66;
    dummy.position.set(spec.x, sampleHeight(spec.x, spec.z) - 0.08, spec.z);
    dummy.rotation.set(0, (spec.seed * 1.71) % (Math.PI * 2), 0);
    dummy.scale.set(width, spec.h, width);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.36, 0.04, 0.72 + (i % 3) * 0.032);
    mesh.setColorAt(i, tint);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

function makeForestTexture({
  width = 2048,
  height = 512,
  treeCount = 90,
  seed = 1,
  color = '#1b383b',
  snow = '#9fb6b8',
  minHeight = 0.32,
  maxHeight = 0.8,
  blur = 1.1,
} = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const random = makeRandom(seed);
  const drawPine = (x, baseY, h, w) => {
    ctx.fillStyle = color;
    ctx.fillRect(x - Math.max(1, w * 0.014), baseY - h * 0.86, Math.max(1, w * 0.028), h * 0.86);
    const tiers = 24;
    const phase = random.range(0, 6.28);
    for (let i = 0; i < tiers; i += 1) {
      const u = i / tiers;
      const y = baseY - h * (0.09 + u * 0.88);
      const taper = Math.pow(1 - u, 0.8);
      const half = Math.max(1, w * 0.5 * taper * (0.84 + 0.2 * Math.sin(u * 19 + phase)));
      const droop = h * (0.014 + 0.012 * Math.pow(1 - u, 2));
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(x, y + h * 0.006);
        ctx.lineTo(x + side * half * 0.62, y - h * 0.005);
        ctx.lineTo(x + side * half, y + droop);
        ctx.lineTo(x + side * half * 0.7, y + droop * 1.55);
        ctx.lineTo(x, y + h * 0.002);
        ctx.closePath();
        ctx.fill();
        // A restrained blue-white edge is what makes a photo forest read at
        // 50 m in a night scene. Without it the tree line becomes a flat band.
        ctx.strokeStyle = snow;
        ctx.globalAlpha = 0.09 + 0.1 * Math.pow(1 - u, 1.4);
        ctx.lineWidth = Math.max(0.7, h * 0.0018);
        ctx.beginPath();
        ctx.moveTo(x + side * half * 0.34, y + droop * 0.5);
        ctx.lineTo(x + side * half * 0.94, y + droop * 1.15);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    ctx.globalAlpha *= 0.75;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.13, baseY - h * 0.06);
    ctx.lineTo(x, baseY - h * 0.97);
    ctx.lineTo(x + w * 0.13, baseY - h * 0.06);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha /= 0.75;
  };
  const spacing = (width - 40) / treeCount;
  for (let i = 0; i < treeCount; i += 1) {
    const x = 20 + i * spacing + random.range(-spacing * 0.45, spacing * 0.45);
    const h = height * random.range(minHeight, maxHeight);
    const base = height * random.range(0.95, 1.02);
    const w = h * random.range(0.1, 0.17);
    // Draw wrapped copies so the cylinder has no hard vertical seam.
    drawPine(x, base, h, w);
    if (x < width * 0.14) drawPine(x + width, base, h, w);
    if (x > width * 0.86) drawPine(x - width, base, h, w);
  }
  let output = canvas;
  if (blur > 0) {
    const soft = document.createElement('canvas');
    soft.width = width;
    soft.height = height;
    const softCtx = soft.getContext('2d');
    softCtx.filter = `blur(${blur}px)`;
    softCtx.drawImage(canvas, 0, 0);
    output = soft;
  }
  const texture = new THREE.CanvasTexture(output);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 4;
  return texture;
}

function makeBarkMaterial() {
  return new THREE.MeshStandardMaterial({
    color: '#47362d',
    roughness: 0.94,
    metalness: 0,
  });
}

function makeNeedleMaterial(texture) {
  return new THREE.MeshStandardMaterial({
    map: texture,
    color: '#ffffff',
    alphaTest: 0.28,
    transparent: false,
    side: THREE.DoubleSide,
    roughness: 0.82,
    metalness: 0.01,
    envMapIntensity: 0.32,
    emissive: new THREE.Color('#123024'),
    emissiveIntensity: 0.8,
  });
}

function makeSnowMaterial() {
  return new THREE.MeshStandardMaterial({
    color: '#dbe6e5',
    roughness: 0.9,
    metalness: 0,
    envMapIntensity: 0.2,
  });
}

function cylinderBetween(a, b, radius, radialSegments = 5) {
  const direction = new THREE.Vector3().subVectors(b, a);
  const length = direction.length();
  const geo = new THREE.CylinderGeometry(radius * 0.62, radius, length, radialSegments, 1, false);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, direction.normalize());
  const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
  geo.applyMatrix4(m);
  return geo;
}

function cardBetween(start, end, width, seed) {
  const dir = new THREE.Vector3().subVectors(end, start);
  if (dir.lengthSq() < 1e-5) return null;
  dir.normalize();
  let up = new THREE.Vector3().subVectors(UP, dir.clone().multiplyScalar(dir.dot(UP)));
  if (up.lengthSq() < 0.01) up.set(0, 0, 1);
  up.normalize();
  const roll = (seed % 1) * Math.PI * 2;
  up.applyAxisAngle(dir, roll);
  const normal = new THREE.Vector3().crossVectors(dir, up).normalize();
  const geo = new THREE.PlaneGeometry(1, 1, 1, 1);
  const basis = new THREE.Matrix4().makeBasis(
    dir.clone().multiplyScalar(start.distanceTo(end) * 0.92),
    up.clone().multiplyScalar(width),
    normal,
  );
  basis.setPosition(start.clone().add(end).multiplyScalar(0.5));
  geo.applyMatrix4(basis);
  return geo;
}

function createConifer({ x, z, h, seed, texture, sampleHeight = () => 0 }) {
  const random = makeRandom(seed);
  const group = new THREE.Group();
  group.name = `v5-conifer-${seed}`;
  const baseY = sampleHeight(x, z) - 0.02;
  group.position.set(x, baseY, z);
  const baseR = h * random.range(0.24, 0.31);
  const bark = [];
  const cards = [];
  const snow = [];
  const barkMat = makeBarkMaterial();
  const needleMat = makeNeedleMaterial(texture);
  const snowMat = makeSnowMaterial();

  const trunkRadius = h * 0.022;
  const trunk = new THREE.CylinderGeometry(trunkRadius * 0.45, trunkRadius, h * 0.94, 7, 1);
  trunk.translate(0, h * 0.47, 0);
  bark.push(trunk);

  const tiers = Math.round(h * 1.8);
  for (let tier = 0; tier < tiers; tier += 1) {
    const t = tier / Math.max(1, tiers - 1);
    const y = h * (0.1 + t * 0.84);
    const radius = baseR * Math.pow(1 - t, 0.92) * random.range(0.86, 1.1);
    const count = Math.round(7 + (1 - t) * 3);
    const offset = random.range(0, Math.PI * 2);
    for (let i = 0; i < count; i += 1) {
      const angle = offset + (i / count) * Math.PI * 2 + random.range(-0.09, 0.09);
      const droop = random.range(0.08, 0.24) * (0.55 + (1 - t) * 0.7);
      const start = new THREE.Vector3(Math.cos(angle) * 0.04, y, Math.sin(angle) * 0.04);
      const end = new THREE.Vector3(
        Math.cos(angle) * radius,
        y - droop,
        Math.sin(angle) * radius,
      );
      bark.push(cylinderBetween(start, end, h * 0.006 + radius * 0.008, 4));
      // 不要一根枝只挂一张大方形卡片；沿枝条分成三小簇，远看才是羽状枝叶，
      // 不是一片片横向贴片。
      const widths = [0.36, 0.48, 0.62];
      for (let k = 0; k < 3; k += 1) {
        const u0 = 0.26 + k * 0.24;
        const a = start.clone().lerp(end, u0);
        const b = start.clone().lerp(end, Math.min(1, u0 + 0.28));
        const cardWidth = Math.max(0.24, radius * widths[k] * random.range(0.9, 1.08));
        const card = cardBetween(a, b, cardWidth, random.next());
        if (card) cards.push(card);
      }
      if (tier > tiers * 0.55 && random.next() < 0.24) {
        const s = h * random.range(0.0038, 0.0072);
        const g = new THREE.SphereGeometry(1, 6, 4);
        g.scale(s * random.range(1.5, 2.4), s * 0.45, s * random.range(1.1, 1.7));
        g.translate(end.x * 0.965, end.y + s * 0.18, end.z * 0.965);
        snow.push(g);
      }
    }
  }

  const barkMesh = new THREE.Mesh(mergeGeometries(bark, false), barkMat);
  const needleMesh = new THREE.Mesh(mergeGeometries(cards, false), needleMat);
  group.add(barkMesh, needleMesh);
  let snowMesh = null;
  if (snow.length > 0) {
    snowMesh = new THREE.Mesh(mergeGeometries(snow, false), snowMat);
    group.add(snowMesh);
  }
  bark.forEach((g) => g.dispose());
  cards.forEach((g) => g.dispose());
  snow.forEach((g) => g.dispose());

  return {
    group,
    dispose() {
      barkMesh.geometry.dispose();
      barkMat.dispose();
      needleMesh.geometry.dispose();
      needleMat.dispose();
      if (snowMesh?.geometry) snowMesh.geometry.dispose();
      snowMat.dispose();
    },
  };
}

function box(w, h, d, material, x, y, z, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  return mesh;
}

function createRoofSnow(side, material) {
  // A single displaced plane reads as a cloth thrown over the roof. Give the
  // snow a real slab thickness, then break the eave and ridge with soft lumps
  // so the silhouette stays organic at close range.
  const slab = new THREE.BoxGeometry(7.2, 0.28, 3.38, 40, 1, 18);
  const position = slab.attributes.position;
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    if (y > 0) {
      const lift = 0.015
        + Math.sin(x * 1.7 + z * 2.3) * 0.052
        + Math.sin(x * 4.6 - z * 3.1 + 1.7) * 0.03
        + Math.sin(z * 9.4 + x * 0.7) * 0.014;
      position.setY(i, 0.14 + lift);
    }
    if (Math.abs(x) > 3.55) {
      position.setX(i, x + Math.sign(x) * Math.sin(z * 3.1) * 0.025);
    }
  }
  slab.computeVertexNormals();
  slab.rotateX(side * 0.61);
  slab.translate(0, 4.3, side * 1.25);

  const snowMesh = new THREE.Mesh(slab, material);
  snowMesh.name = `v5-roof-snow-${side}`;

  const group = new THREE.Group();
  group.name = `v5-roof-snow-group-${side}`;
  group.add(snowMesh);

  // Soft snow lumps: eave lip, ridge cap, and a few wind drifts on the slope.
  const lumps = [];
  for (let i = 0; i < 19; i += 1) {
    const t = i / 18;
    const x = -3.35 + t * 6.7 + ((i * 17) % 7 - 3) * 0.016;
    const r = 0.26 + ((i * 13) % 7) * 0.024;
    const eave = new THREE.SphereGeometry(1, 10, 7);
    eave.scale(r * 1.48, 0.065 + (i % 4) * 0.01, 0.16 + (i % 5) * 0.011);
    eave.translate(x, 3.4 + (i % 4) * 0.008, side * (2.86 + (i % 3) * 0.016));
    lumps.push(eave);
  }
  for (let i = 0; i < 13; i += 1) {
    const x = -3.2 + (i / 12) * 6.4;
    const ridge = new THREE.SphereGeometry(1, 10, 7);
    const r = 0.28 + ((i * 7) % 5) * 0.022;
    ridge.scale(r * 1.35, 0.1, 0.22);
    ridge.translate(x, 4.8 + (i % 2) * 0.006, (i % 3 - 1) * 0.04);
    lumps.push(ridge);
  }
  // 坡面不做贴片式雪脊：扁球与坡面交界会在雪面上留下深色接缝。
  // 起伏交给 slab 自身的低频顶点位移，保持一整块连续积雪。
  const lumpGeo = mergeGeometries(lumps, false);
  lumps.forEach((geo) => geo.dispose());
  const lumpMesh = new THREE.Mesh(lumpGeo, material);
  lumpMesh.name = `v5-roof-snow-lumps-${side}`;
  group.add(lumpMesh);
  return group;
}

function makeSmokeTexture(size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  for (let i = 0; i < 7; i += 1) {
    const x = size * (0.36 + Math.random() * 0.28);
    const y = size * (0.36 + Math.random() * 0.28);
    const r = size * (0.16 + Math.random() * 0.22);
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(214,224,220,0.20)');
    grad.addColorStop(0.55, 'rgba(190,204,203,0.10)');
    grad.addColorStop(1, 'rgba(180,195,195,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function makeWoodTexture(size = 1024) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const random = makeRandom(811);
  // 三层色阶：受光的暖褐、背光的深棕、最底的冷黑。
  // 单一渐变会让整面墙像一块染色的塑料板。
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#936648');
  grad.addColorStop(0.28, '#7a5138');
  grad.addColorStop(0.62, '#5c3d2b');
  grad.addColorStop(1, '#3f2a1f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // 顺着原木方向的连续长纹理：这是木屋“不是盒子”的第一层证据。
  for (let i = 0; i < 150; i += 1) {
    const y = random.range(0, size);
    const amp = random.range(1, 7);
    const alpha = random.range(0.018, 0.13);
    ctx.strokeStyle = random.next() > 0.5
      ? `rgba(14,7,4,${alpha})`
      : `rgba(214,164,116,${alpha * 0.5})`;
    ctx.lineWidth = random.range(0.5, 2.4);
    ctx.beginPath();
    for (let x = -20; x <= size + 20; x += 12) {
      const yy = y + Math.sin(x * 0.019 + i * 0.7) * amp
        + Math.sin(x * 0.063 + i * 2.7) * amp * 0.32;
      if (x < 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }

  // 干裂纹：垂直于木纹的短裂纹，让近景的 bump 有东西可抓。
  for (let i = 0; i < 46; i += 1) {
    const x = random.range(20, size - 20);
    const y = random.range(20, size - 20);
    const len = random.range(8, 34);
    ctx.strokeStyle = `rgba(12,6,4,${random.range(0.08, 0.2)})`;
    ctx.lineWidth = random.range(0.5, 1.4);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + random.range(-3, 3), y + len * 0.5, x + random.range(-5, 5), y + len);
    ctx.stroke();
  }

  // 结疤：内圈深、外圈淡，再拉出几道放射状木纹。
  for (let i = 0; i < 11; i += 1) {
    const x = random.range(60, size - 60);
    const y = random.range(60, size - 60);
    const r = random.range(5, 13);
    ctx.fillStyle = 'rgba(31,17,10,0.34)';
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.5, random.range(-0.3, 0.3), 0, Math.PI * 2);
    ctx.fill();
    for (let ring = 1; ring <= 3; ring += 1) {
      ctx.strokeStyle = `rgba(18,9,5,${0.2 - ring * 0.04})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(x, y, r * (ring + 0.9), r * (ring + 0.9) * 0.52, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let ray = 0; ray < 5; ray += 1) {
      const angle = random.range(0, Math.PI * 2);
      const len = random.range(r * 3, r * 6);
      ctx.strokeStyle = 'rgba(20,10,6,0.13)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r * 0.5);
      ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len * 0.45);
      ctx.stroke();
    }
  }

  // 木料拼接的深色接缝：每隔一段出现，打断“一整块墙”的连续感。
  for (let i = 0; i < 3; i += 1) {
    const x = size * (0.18 + i * 0.31) + random.range(-16, 16);
    ctx.strokeStyle = 'rgba(10,5,3,0.38)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + random.range(-4, 4), size);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(206,158,112,0.1)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + 3, 0);
    ctx.lineTo(x + 3 + random.range(-4, 4), size);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 1);
  texture.anisotropy = 8;
  return texture;
}

function makeSnowGrainTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#8b8b8b';
  ctx.fillRect(0, 0, size, size);
  const random = makeRandom(4921);
  for (let i = 0; i < 2600; i += 1) {
    const x = random.range(0, size);
    const y = random.range(0, size);
    const r = random.range(0.4, 2.2);
    const light = random.range(0.3, 1);
    ctx.fillStyle = `rgba(255,255,255,${0.08 + light * 0.18})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.07)';
    ctx.beginPath();
    ctx.arc(x + r * 0.8, y + r * 0.6, r * 0.65, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(5, 3);
  return texture;
}

function makeWindowTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Deep amber glass, brighter near the table lamp rather than evenly lit.
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#8b4a24');
  grad.addColorStop(0.28, '#d98a42');
  grad.addColorStop(0.62, '#ffd18a');
  grad.addColorStop(0.84, '#ffb466');
  grad.addColorStop(1, '#7d3a22');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const lamp = ctx.createRadialGradient(size * 0.62, size * 0.61, 2, size * 0.62, size * 0.61, size * 0.36);
  lamp.addColorStop(0, 'rgba(255,252,226,0.98)');
  lamp.addColorStop(0.18, 'rgba(255,230,168,0.7)');
  lamp.addColorStop(0.55, 'rgba(255,180,94,0.18)');
  lamp.addColorStop(1, 'rgba(255,150,70,0)');
  ctx.fillStyle = lamp;
  ctx.fillRect(0, 0, size, size);

  // Heavy curtains gathered at both edges: irregular folds read as fabric,
  // and the dark edges stop the pane from looking like an orange sticker.
  for (const side of [0, 1]) {
    const x0 = side === 0 ? 0 : size;
    const dir = side === 0 ? 1 : -1;
    const curtain = ctx.createLinearGradient(x0, 0, x0 + dir * size * 0.3, 0);
    curtain.addColorStop(0, 'rgba(55,20,22,0.94)');
    curtain.addColorStop(0.55, 'rgba(91,33,31,0.82)');
    curtain.addColorStop(0.82, 'rgba(126,53,40,0.55)');
    curtain.addColorStop(1, 'rgba(126,53,40,0)');
    ctx.fillStyle = curtain;
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0 + dir * size * (0.22 + Math.sin(2.7) * 0.015), 0);
    for (let y = 0; y <= size; y += 16) {
      const wave = Math.sin(y * 0.06 + side * 1.4) * size * 0.012;
      ctx.lineTo(x0 + dir * (size * 0.2 + wave), y);
    }
    ctx.lineTo(x0, size);
    ctx.closePath();
    ctx.fill();
    for (let i = 0; i < 4; i += 1) {
      ctx.strokeStyle = `rgba(28,10,11,${0.16 + i * 0.03})`;
      ctx.lineWidth = size * 0.012;
      ctx.beginPath();
      const bx = x0 + dir * size * (0.035 + i * 0.045);
      ctx.moveTo(bx, 0);
      for (let y = 0; y <= size; y += 18) {
        ctx.lineTo(bx + Math.sin(y * 0.05 + i) * size * 0.008, y);
      }
      ctx.stroke();
    }
  }

  // Table lamp silhouette and a low shelf: two quiet signs of a room beyond.
  ctx.fillStyle = 'rgba(68,29,18,0.55)';
  ctx.fillRect(size * 0.32, size * 0.74, size * 0.34, size * 0.035);
  ctx.fillStyle = 'rgba(64,27,18,0.72)';
  ctx.beginPath();
  ctx.moveTo(size * 0.58, size * 0.52);
  ctx.lineTo(size * 0.7, size * 0.52);
  ctx.lineTo(size * 0.74, size * 0.7);
  ctx.lineTo(size * 0.54, size * 0.7);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(size * 0.63, size * 0.7, size * 0.025, size * 0.06);

  // Bottom sill shadow and a faint top reflection.
  const bottom = ctx.createLinearGradient(0, size * 0.8, 0, size);
  bottom.addColorStop(0, 'rgba(38,14,10,0)');
  bottom.addColorStop(1, 'rgba(38,14,10,0.7)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, size * 0.8, size, size * 0.2);
  const top = ctx.createLinearGradient(0, 0, 0, size * 0.2);
  top.addColorStop(0, 'rgba(255,245,208,0.5)');
  top.addColorStop(1, 'rgba(255,245,208,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, size, size * 0.2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// V9.2 木屋圣诞装饰：参考美国住宅圣诞外围的做法——屋檐暖白灯串、
// 门框松枝 garland、门口花环、门廊小松树、松果红果与金色蝴蝶结。
// 全部以暖白/暖金为主，不用彩色跑马灯、不做充气摆件，保持“长夜常青”的私密感。
function addCabinChristmas(group, { mobile = false } = {}) {
  const random = makeRandom(20261225);

  // ---- 屋檐暖白灯串 -----------------------------------------------------
  const bulbPositions = [];
  const pushRun = (from, to, count) => {
    for (let i = 0; i < count; i += 1) {
      const u = count === 1 ? 0 : i / (count - 1);
      bulbPositions.push([
        from[0] + (to[0] - from[0]) * u,
        from[1] + (to[1] - from[1]) * u + Math.sin(u * Math.PI) * 0.055,
        from[2] + (to[2] - from[2]) * u,
      ]);
    }
  };
  const frontCount = mobile ? 14 : 20;
  const sideCount = mobile ? 8 : 12;
  // 灯泡要挂在屋檐外沿的前面，而不是缩进雪檐里面：V9.2 首次截图里
  // 正面一串灯被雪檐完全遮住，只剩山墙侧面还能看到。前檐 z=3.12、
  // 侧檐 x=±3.58，让灯串从任何正常视角都露在屋檐轮廓外。
  pushRun([-3.3, 3.18, 3.12], [3.3, 3.18, 3.12], frontCount);
  pushRun([-3.3, 3.18, -3.05], [3.3, 3.18, -3.05], frontCount);
  pushRun([3.58, 3.18, -2.9], [3.58, 3.18, 2.9], sideCount);
  pushRun([-3.58, 3.18, -2.9], [-3.58, 3.18, 2.9], sideCount);

  const bulbGeometry = new THREE.SphereGeometry(0.024, 6, 4);
  const bulbMaterial = new THREE.MeshBasicMaterial({ color: '#ffe5bd', toneMapped: false });
  const bulbs = new THREE.InstancedMesh(bulbGeometry, bulbMaterial, bulbPositions.length);
  bulbs.name = 'v92-cabin-roof-lights';
  const dummy = new THREE.Object3D();
  bulbPositions.forEach(([x, y, z], i) => {
    dummy.position.set(x, y, z);
    const s = 0.9 + ((i * 13) % 7) / 50;
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    bulbs.setMatrixAt(i, dummy.matrix);
  });
  bulbs.instanceMatrix.needsUpdate = true;
  group.add(bulbs);

  // 灯泡在屋檐下的一层很淡的暖色空气，避免灯串只是 60 个小白点。
  const eaveGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeGlowTexture(256),
    color: '#ffb46a',
    transparent: true,
    opacity: 0.055,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }));
  eaveGlow.position.set(0, 3.06, 3.14);
  eaveGlow.scale.set(6.6, 1.0, 1);
  group.add(eaveGlow);

  // ---- 门框松枝 garland ------------------------------------------------
  const pineMat = new THREE.MeshStandardMaterial({
    color: '#24432c',
    roughness: 0.88,
    metalness: 0,
  });
  const pineGeo = new THREE.ConeGeometry(0.078, 0.26, 6, 1);
  const sprays = [];
  const addSpray = (x, y, z, rz = 0, scale = 1) => {
    sprays.push({ x, y, z, rz, scale });
  };
  const leftCount = mobile ? 7 : 10;
  for (let i = 0; i < leftCount; i += 1) {
    const u = (i + 0.5) / leftCount;
    addSpray(-0.67 + (i % 2 ? 0.028 : -0.01), 0.5 + u * 1.9, 2.79, -0.32 + (i % 3) * 0.12, 0.9 + (i % 2) * 0.18);
    addSpray(0.67 - (i % 2 ? 0.028 : -0.01), 0.5 + u * 1.9, 2.79, 0.32 - (i % 3) * 0.12, 0.9 + (i % 2) * 0.18);
  }
  const topCount = mobile ? 5 : 8;
  for (let i = 0; i < topCount; i += 1) {
    const u = (i + 0.5) / topCount;
    addSpray(-0.72 + u * 1.44, 2.52, 2.79, Math.PI / 2 + (i % 2 ? 0.35 : -0.35), 0.85 + (i % 2) * 0.2);
  }
  const sprayMesh = new THREE.InstancedMesh(pineGeo, pineMat, sprays.length);
  sprayMesh.name = 'v92-cabin-garland';
  sprays.forEach((s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(Math.PI + 0.22, (i % 5) * 0.3, s.rz);
    dummy.scale.set(s.scale, s.scale, s.scale);
    dummy.updateMatrix();
    sprayMesh.setMatrixAt(i, dummy.matrix);
  });
  sprayMesh.instanceMatrix.needsUpdate = true;
  group.add(sprayMesh);

  // 松果、红果、金色蝴蝶结：少量，点在 garland 上，不铺满。
  const pineConeMat = new THREE.MeshStandardMaterial({ color: '#5a3c26', roughness: 0.9 });
  const berryMat = new THREE.MeshStandardMaterial({ color: '#97262c', roughness: 0.5 });
  const ribbonMat = new THREE.MeshStandardMaterial({
    color: '#c9a45c',
    roughness: 0.32,
    metalness: 0.62,
    emissive: '#2e1f0c',
    emissiveIntensity: 0.12,
  });
  const coneGeo = new THREE.SphereGeometry(0.048, 6, 5);
  for (let i = 0; i < (mobile ? 4 : 7); i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    const pine = new THREE.Mesh(coneGeo, pineConeMat);
    pine.position.set(side * 0.67, 0.75 + (i / 7) * 1.5, 2.84);
    pine.scale.set(0.75, 1.35, 0.75);
    pine.rotation.z = side * 0.25;
    group.add(pine);
  }
  const berryGeo = new THREE.SphereGeometry(0.03, 6, 5);
  for (let i = 0; i < (mobile ? 6 : 10); i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    const berry = new THREE.Mesh(berryGeo, berryMat);
    berry.position.set(
      side * (0.6 + (i % 3) * 0.035),
      0.6 + ((i * 7) % 17) / 17 * 1.8,
      2.86,
    );
    group.add(berry);
  }
  // 蝴蝶结：两片斜置的金色缎带 + 中心小结。
  const bow = (x, y, z, scale = 1) => {
    const left = box(0.14 * scale, 0.062 * scale, 0.022 * scale, ribbonMat, x - 0.064 * scale, y, z, 0, 0, 0.55);
    const right = box(0.14 * scale, 0.062 * scale, 0.022 * scale, ribbonMat, x + 0.064 * scale, y, z, 0, 0, -0.55);
    const knot = box(0.048 * scale, 0.048 * scale, 0.028 * scale, ribbonMat, x, y, z + 0.006);
    group.add(left, right, knot);
  };
  bow(0, 2.55, 2.82, 1.15);
  bow(-0.67, 1.58, 2.86, 0.8);
  bow(0.67, 1.58, 2.86, 0.8);
  // 门上的花环补一圈松枝绒球和底部金结。只有 torus 时会读成一个绿色圆环，
  // 加上不规则松枝后才像真的门口花环。
  const wreathTufts = new THREE.SphereGeometry(0.052, 5, 4);
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    const tuft = new THREE.Mesh(wreathTufts, pineMat);
    tuft.position.set(Math.cos(a) * 0.245, 1.78 + Math.sin(a) * 0.245, 2.845);
    tuft.scale.set(1.25 + (i % 3) * 0.16, 0.7, 0.55);
    tuft.rotation.z = a + 0.35;
    group.add(tuft);
  }
  bow(0, 1.52, 2.88, 0.9);

  // ---- 门廊小松树盆栽 ------------------------------------------------
  const potMat = new THREE.MeshStandardMaterial({ color: '#6d4a3a', roughness: 0.82 });
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.15, 10), potMat);
  pot.position.set(1.18, 0.63, 3.34);
  group.add(pot);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.16, 6), pineConeMat);
  trunk.position.set(1.18, 0.79, 3.34);
  group.add(trunk);
  const tierGeo = new THREE.ConeGeometry(0.17, 0.2, 7, 1);
  for (let i = 0; i < 3; i += 1) {
    const tier = new THREE.Mesh(tierGeo, pineMat);
    tier.position.set(1.18, 0.87 + i * 0.13, 3.34);
    tier.scale.setScalar(1 - i * 0.18);
    group.add(tier);
  }
  const treeStar = new THREE.Mesh(
    new THREE.SphereGeometry(0.026, 6, 5),
    new THREE.MeshBasicMaterial({ color: '#ffe0a0', toneMapped: false }),
  );
  treeStar.position.set(1.18, 1.2, 3.34);
  group.add(treeStar);
  // 小树上的 5 颗暖灯。
  for (let i = 0; i < 5; i += 1) {
    const angle = (i / 5) * Math.PI * 2;
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.014, 5, 4),
      new THREE.MeshBasicMaterial({ color: '#ffe4b4', toneMapped: false }),
    );
    bulb.position.set(
      1.18 + Math.cos(angle) * (0.13 - i * 0.016),
      0.86 + (i % 3) * 0.12,
      3.34 + Math.sin(angle) * (0.13 - i * 0.016),
    );
    group.add(bulb);
  }

  // ---- 窗台上的两支短蜡烛 --------------------------------------------
  for (const wx of [-1.75, 1.75]) {
    const candle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.036, 0.14, 8),
      new THREE.MeshStandardMaterial({ color: '#efe2c8', roughness: 0.7 }),
    );
    candle.position.set(wx + 0.42, 1.3, 2.88);
    group.add(candle);
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeGlowTexture(64),
      color: '#ffc070',
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }));
    flame.position.set(wx + 0.42, 1.4, 2.9);
    flame.scale.set(0.11, 0.16, 1);
    group.add(flame);
  }

  group.userData.christmas = {
    roofLights: bulbPositions.length,
    garlandSprays: sprays.length,
    hasWreath: true,
    hasPorchTree: true,
    hasCandles: true,
  };
}

function createCabin({ x, z, sampleHeight, mobile = false }) {
  const group = new THREE.Group();
  group.name = 'v5-cabin';
  const y = sampleHeight(x, z) - 0.01;
  group.position.set(x, y, z);
  group.rotation.y = 0.18;

  // 雪地接触阴影：木屋不是浮在雪面上的模型，底座周围需要一层很柔的压暗。
  const contact = new THREE.Mesh(
    new THREE.CircleGeometry(1, 36),
    new THREE.MeshBasicMaterial({
      map: makeShadowTexture(256),
      color: '#020708',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.set(0, 0.025, 0.15);
  contact.scale.set(4.7, 3.5, 1);
  group.add(contact);

  const woodTexture = makeWoodTexture();
  // 原木是水平圆柱，CylinderGeometry 的 v 沿长度方向；把木纹旋转 90°，
  // 纹理线才会顺着原木跑，而不是一圈圈绕在木头上。
  woodTexture.rotation = Math.PI / 2;
  woodTexture.center.set(0.5, 0.5);
  const wood = new THREE.MeshStandardMaterial({
    color: '#c2ab93',
    map: woodTexture,
    bumpMap: woodTexture,
    bumpScale: 0.024,
    roughness: 0.9,
    metalness: 0,
    emissive: '#1d1109',
    emissiveIntensity: 0.1,
    envMapIntensity: 0.22,
  });
  const woodDark = new THREE.MeshStandardMaterial({
    color: '#8f7460',
    map: woodTexture,
    bumpMap: woodTexture,
    bumpScale: 0.022,
    roughness: 0.92,
  });
  const stone = new THREE.MeshStandardMaterial({ color: '#6d6962', roughness: 0.94 });
  const snowMat = makeSnowMaterial();
  const roofSnowMat = makeSnowMaterial();
  roofSnowMat.color.set('#b9cfd0');
  roofSnowMat.roughness = 0.84;
  roofSnowMat.envMapIntensity = 0.2;
  roofSnowMat.bumpMap = makeSnowGrainTexture();
  roofSnowMat.bumpScale = 0.075;
  const roofMat = new THREE.MeshStandardMaterial({ color: '#3c312c', roughness: 0.86, metalness: 0.04 });
  const windowTexture = makeWindowTexture();
  const warmMat = new THREE.MeshStandardMaterial({
    color: '#d9b08a',
    map: windowTexture,
    emissive: '#ffb15e',
    emissiveMap: windowTexture,
    emissiveIntensity: 0.52,
    roughness: 0.22,
    metalness: 0.04,
    toneMapped: true,
  });

  // 石基
  group.add(box(6.4, 0.42, 5.2, stone, 0, 0.21, 0));

  // 原木墙：每根水平圆木都有端头和阴影，不是一整块木纹贴图。
  const logs = [];
  for (let i = 0; i < 14; i += 1) {
    const ly = 0.43 + i * 0.202;
    for (const side of [-1, 1]) {
      const geo = new THREE.CylinderGeometry(0.155, 0.155, 6.0, 14, 1);
      geo.rotateZ(Math.PI / 2);
      geo.translate(0, ly, side * 2.58);
      logs.push(geo);
    }
    for (const side of [-1, 1]) {
      const geo = new THREE.CylinderGeometry(0.155, 0.155, 5.1, 14, 1);
      geo.rotateX(Math.PI / 2);
      geo.translate(side * 2.98, ly, 0);
      logs.push(geo);
    }
  }
  const logGeo = mergeGeometries(logs, false);
  logs.forEach((g) => g.dispose());
  group.add(new THREE.Mesh(logGeo, wood));

  // 转角原木端头与压条：把四角从“两个盒子相交”变成真实木屋构造。
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      group.add(box(0.22, 3.12, 0.22, woodDark, sx * 3.0, 1.92, sz * 2.6));
    }
  }
  for (const sx of [-1, 1]) {
    group.add(box(0.16, 3.06, 0.18, woodDark, sx * 3.04, 1.9, 2.63));
    group.add(box(0.18, 3.06, 0.16, woodDark, sx * 3.04, 1.9, -2.63));
  }

  // 山墙：屋脊沿 x 轴，所以三角形山墙在 ±x 的两个端面，而不是 ±z 的檐口。
  // V9.1 把山墙放在檐口一侧，结果只是一块被屋顶雪压住的红色三角。
  // 同时把 ExtrudeGeometry 的绝对 UV 缩小，木纹才不会重复成一片平均色。
  for (const side of [-1, 1]) {
    const shape = new THREE.Shape();
    shape.moveTo(-2.56, 2.9);
    shape.lineTo(2.56, 2.9);
    shape.lineTo(0, 4.28);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false });
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, uv.getX(i) * 0.16, uv.getY(i) * 0.16);
    }
    geo.rotateY(Math.PI / 2);
    geo.translate(side === 1 ? 2.49 : -2.61, 0, 0);
    const gable = new THREE.Mesh(geo, wood);
    gable.name = `v92-gable-${side}`;
    group.add(gable);
    for (let i = 0; i < 7; i += 1) {
      const y = 2.99 + i * 0.26;
      const half = 2.56 * (1 - (y - 2.9) / 1.38) - 0.04;
      if (half <= 0.04) continue;
      group.add(box(0.02, 0.018, half * 2, woodDark, side * 2.605, y, 0));
    }
  }

  // 山墙小窗：跟着山墙一起移到 ±x 端面。
  for (const side of [-1, 1]) {
    const wz = 0;
    const wy = 3.55;
    const wx = side * 2.72;
    group.add(box(0.1, 0.36, 0.44, woodDark, wx, wy, wz));
    const pane = box(0.06, 0.26, 0.32, warmMat, side * 2.78, wy, wz);
    group.add(pane);
    group.add(box(0.08, 0.26, 0.04, woodDark, side * 2.81, wy, wz));
    group.add(box(0.08, 0.04, 0.32, woodDark, side * 2.81, wy, wz));
    group.add(box(0.07, 0.04, 0.38, woodDark, side * 2.82, wy + 0.2, wz));
    group.add(box(0.07, 0.04, 0.38, woodDark, side * 2.82, wy - 0.2, wz));
    group.add(box(0.07, 0.4, 0.04, woodDark, side * 2.82, wy, wz - 0.19));
    group.add(box(0.07, 0.4, 0.04, woodDark, side * 2.82, wy, wz + 0.19));
  }

  // 屋顶和厚积雪：屋檐明显外挑，雪层有厚度。
  for (const side of [-1, 1]) {
    const roof = box(7.1, 0.22, 3.4, roofMat, 0, 4.12, side * 1.24, side * 0.61, 0, 0);
    group.add(roof);
    group.add(createRoofSnow(side, roofSnowMat));
  }
  const ridgeSnow = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 7.55, 9), roofSnowMat);
  ridgeSnow.rotation.z = Math.PI / 2;
  ridgeSnow.position.set(0, 4.8, 0);
  group.add(ridgeSnow);

  // 屋檐的雪舌与冰凌：白色盒子只能算雪层，真正让它有厚度的是下垂的雪沿。
  for (const side of [-1, 1]) {
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.19, 7.15, 8), roofSnowMat);
    roll.rotation.z = Math.PI / 2;
    roll.position.set(0, 3.38, side * 2.87);
    group.add(roll);
  }
  const icicles = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i += 1) {
      const len = 0.1 + ((i * 7) % 6) * 0.055 + (i % 2) * 0.035;
      const cone = new THREE.ConeGeometry(0.024 + (i % 3) * 0.009, len, 5, 1);
      cone.rotateX(Math.PI);
      cone.translate(-3.05 + i * 0.76 + ((i * 5) % 3) * 0.035, 3.24 - len * 0.5, side * 2.88);
      icicles.push(cone);
    }
  }
  const iceGeo = mergeGeometries(icicles, false);
  icicles.forEach((g) => g.dispose());
  group.add(new THREE.Mesh(iceGeo, new THREE.MeshStandardMaterial({
    color: '#bed8df',
    roughness: 0.22,
    metalness: 0.04,
    transparent: true,
    opacity: 0.82,
    emissive: '#1d3941',
    emissiveIntensity: 0.35,
  })));

  // 门
  const doorMat = new THREE.MeshStandardMaterial({
    color: '#7d5338',
    map: woodTexture,
    bumpMap: woodTexture,
    bumpScale: 0.02,
    roughness: 0.84,
  });
  group.add(box(1.02, 1.9, 0.16, doorMat, 0, 1.4, 2.7));
  group.add(box(0.07, 2.02, 0.2, woodDark, -0.56, 1.4, 2.72));
  group.add(box(0.07, 2.02, 0.2, woodDark, 0.56, 1.4, 2.72));
  group.add(box(1.22, 0.09, 0.2, woodDark, 0, 2.43, 2.72));
  group.add(box(0.1, 0.1, 0.1, new THREE.MeshStandardMaterial({ color: '#c9a45c', metalness: 1, roughness: 0.3 }), 0.38, 1.35, 2.8));
  // 门板压条：把平板门拆成几块真实木板。
  for (const dx of [-0.31, 0, 0.31]) {
    group.add(box(0.018, 1.72, 0.035, woodDark, dx, 1.4, 2.79));
  }

  // 门廊：出挑小屋顶、两根立柱、两级台阶，给木屋一个真实入口尺度。
  group.add(box(2.0, 0.14, 1.25, roofMat, 0, 2.86, 3.15, 0.08, 0, 0));
  // 门廊积雪不能是一块规整的白色矩形：缩小主体，再用扁雪团把四条边打碎。
  group.add(box(1.78, 0.1, 1.04, snowMat, 0, 2.96, 3.14, 0.06, 0, 0));
  const porchLumps = [
    [-0.84, 2.99, 3.62, 0.2, 0.045, 0.09],
    [-0.28, 2.985, 3.63, 0.28, 0.04, 0.11],
    [0.4, 2.995, 3.62, 0.24, 0.045, 0.09],
    [0.82, 2.99, 3.6, 0.16, 0.035, 0.08],
    [-0.86, 2.99, 3.1, 0.1, 0.035, 0.22],
    [0.86, 2.99, 3.1, 0.1, 0.035, 0.22],
  ];
  const porchLumpGeo = new THREE.SphereGeometry(1, 7, 5);
  for (const [lx, ly, lz, sx, sy, sz] of porchLumps) {
    const lump = new THREE.Mesh(porchLumpGeo, snowMat);
    lump.position.set(lx, ly, lz);
    lump.scale.set(sx, sy, sz);
    group.add(lump);
  }
  // 门廊雪檐：一条圆润的下垂雪沿，避免小屋顶像一块白色直板。
  const porchSnow = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 2.14, 9), snowMat);
  porchSnow.rotation.z = Math.PI / 2;
  porchSnow.position.set(0, 2.93, 3.79);
  group.add(porchSnow);
  for (const px of [-0.82, 0.82]) {
    group.add(box(0.11, 1.45, 0.11, woodDark, px, 2.18, 3.58));
    group.add(box(0.2, 0.12, 0.2, stone, px, 1.47, 3.58));
  }
  group.add(box(1.5, 0.12, 0.65, woodDark, 0, 0.48, 3.05));
  group.add(box(1.75, 0.12, 0.72, snowMat, 0, 0.56, 3.12));
  // 门前的雪径不再用一张固定高度的半透明平面。旧平面在起伏雪面上会被
  // 地形切成三角形亮片，这正是 V9.1 截图里“白色雪板”的来源之一。
  // 现在由 Ground.js 的高度场踩出雪槽，石板路再把视觉引到门口。

  // 门上的小松枝花环，给木屋一个可读的圣诞入口。
  const wreathMat = new THREE.MeshStandardMaterial({ color: '#1f4a2f', roughness: 0.86, metalness: 0 });
  const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.05, 7, 22), wreathMat);
  wreath.position.set(0, 1.78, 2.83);
  group.add(wreath);
  const berryMat = new THREE.MeshStandardMaterial({ color: '#9d2f34', roughness: 0.55, metalness: 0.05 });
  for (let i = 0; i < 5; i += 1) {
    const angle = i * 1.26 + 0.3;
    const berry = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 5), berryMat);
    berry.position.set(Math.cos(angle) * 0.24, 1.78 + Math.sin(angle) * 0.24, 2.87);
    group.add(berry);
  }
  group.add(box(0.16, 0.05, 0.05, berryMat, 0, 2.05, 2.87, 0, 0, 0.35));

  // 窗光外溢。真正让木屋温暖的，是玻璃外那一小圈空气和被照亮的窗台雪。
  for (const wx of [-1.75, 1.75]) {
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeGlowTexture(128),
      color: '#ffad61',
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    glow.position.set(wx, 1.76, 2.9);
    glow.scale.set(2.1, 1.5, 1);
    group.add(glow);
  }

  // 两扇暖窗，带窗框、十字棂和窗台雪。
  for (const wx of [-1.75, 1.75]) {
    group.add(box(1.15, 1.05, 0.12, woodDark, wx, 1.75, 2.68));
    const pane = box(0.92, 0.82, 0.06, warmMat, wx, 1.75, 2.75);
    group.add(pane);
    group.add(box(0.06, 0.82, 0.08, woodDark, wx, 1.75, 2.79));
    group.add(box(0.92, 0.06, 0.08, woodDark, wx, 1.75, 2.79));
    group.add(box(1.3, 0.13, 0.3, snowMat, wx, 1.19, 2.76));
    // 窗框外沿的窄木条，避免窗洞像贴上去的橙色贴纸。
    group.add(box(1.06, 0.06, 0.18, woodDark, wx, 2.29, 2.78));
    group.add(box(1.06, 0.05, 0.16, woodDark, wx, 1.25, 2.78));
    group.add(box(0.09, 0.92, 0.18, woodDark, wx - 0.49, 1.75, 2.78));
    group.add(box(0.09, 0.92, 0.18, woodDark, wx + 0.49, 1.75, 2.78));
  }

  // 烟囱与烟
  group.add(box(0.62, 2.2, 0.62, stone, -1.72, 4.85, -1.55));
  group.add(box(0.78, 0.16, 0.78, snowMat, -1.72, 5.98, -1.55));

  // 非常轻的炊烟：四片低透明度烟团缓慢上升、变大、消散。
  // 它不参与主光，也不产生额外点光源，只在木屋轮廓外缘留一点生活感。
  const smokeTexture = makeSmokeTexture(128);
  const smokeMaterial = new THREE.SpriteMaterial({
    map: smokeTexture,
    color: '#c4d1ce',
    transparent: true,
    opacity: 0.055,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  const smoke = [];
  for (let i = 0; i < 4; i += 1) {
    const sprite = new THREE.Sprite(smokeMaterial.clone());
    sprite.position.set(-1.72, 6.05, -1.55);
    sprite.scale.set(0.8, 0.9, 1);
    sprite.userData.phase = i * 0.23;
    sprite.userData.drift = (i - 1.5) * 0.06;
    group.add(sprite);
    smoke.push(sprite);
  }

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: makeGlowTexture(128),
      color: '#ff9c4c',
      transparent: true,
      opacity: 0.06,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  glow.position.set(0, 2.0, 3.15);
  glow.scale.set(1.7, 1.4, 1);
  group.add(glow);

  group.userData.glow = glow;
  group.userData.warmMat = warmMat;
  group.userData.smoke = smoke;

  // A low, close fill keeps the log joints readable at normal viewing
  // distance. It is deliberately weaker than the window light so the cabin
  // still reads as a dark silhouette against the snow.
  // 移动端木屋在画面里只占很小一块，窗光自发光和门口暖色溢光已经足够；
  // 额外一盏 12 米半径的点光会让所有标准材质永久多算一次衰减。
  if (!mobile) {
    const facadeFill = new THREE.PointLight('#ffd0a2', 2.6, 11, 1.95);
    facadeFill.name = 'v8-cabin-fill';
    facadeFill.position.set(1.2, 3.25, 6.1);
    group.add(facadeFill);
  }

  // The cabin is built from dozens of small boxes so its carpentry reads at
  // close range. None of them moves; bake them into one mesh per material so
  // a phone does not pay 40 draw calls for a house that occupies 100 px.
  // 墙根积雪已经并入 Ground 的 terrainHeight（贴墙雪埂）。V9.2 不再在这里
  // 放任何半埋球：独立雪丘无论怎么压扁，都会在灯下露出一圈白边。
  // 圣诞外围装饰：屋檐暖白灯串、门框松枝、松果红果、金色蝴蝶结、
  // 门廊小松树与窗台蜡烛。放在合并之前，静态装饰会被烘进统一的材质网格。
  addCabinChristmas(group, { mobile });

  mergeStaticByMaterial(group, { name: 'v8-cabin-merged' });

  return {
    group,
    dispose() {
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (o.material.map) o.material.map.dispose();
          o.material.dispose();
        }
      });
    },
  };
}

function createLantern({ x, z, scale = 1, sampleHeight, mobile = false }) {
  const group = new THREE.Group();
  group.name = 'v92-lantern';
  const y = sampleHeight(x, z);
  group.position.set(x, y, z);

  // 铸铁不是纯黑塑料：偏暖的深褐、较低的粗糙度和清晰的金属高光，
  // 才能让灯柱在雪夜里有“被摸过很多年”的质感。
  const iron = new THREE.MeshStandardMaterial({
    color: '#241f1b',
    roughness: 0.42,
    metalness: 0.64,
    envMapIntensity: 0.3,
  });
  const ironSoft = new THREE.MeshStandardMaterial({
    color: '#352b23',
    roughness: 0.6,
    metalness: 0.4,
  });
  const brass = new THREE.MeshStandardMaterial({
    color: '#b08a4e',
    roughness: 0.34,
    metalness: 0.86,
    envMapIntensity: 0.42,
  });
  // 灯罩是真正的玻璃，不是一块自发光方片：半透明、双面、带一点暖色，
  // 内部另有一根发光灯芯，玻璃才有“罩住一团火”的层次。
  const glass = new THREE.MeshPhysicalMaterial({
    // 深琥珀玻璃：被点光源照到时不会整片泛白，亮度交给内部灯芯与自发光。
    color: '#3d2716',
    emissive: new THREE.Color('#ff8f3c'),
    emissiveIntensity: 0.42,
    roughness: 0.16,
    metalness: 0,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: true,
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: '#ffbf78',
    toneMapped: true,
  });

  // 底座：两级石/铁座，让灯柱不是直接插进雪里。
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.15 * scale, 0.21 * scale, 0.16 * scale, 10), iron);
  base.position.y = 0.08 * scale;
  group.add(base);
  const baseCap = new THREE.Mesh(new THREE.CylinderGeometry(0.115 * scale, 0.15 * scale, 0.05 * scale, 10), brass);
  baseCap.position.y = 0.185 * scale;
  group.add(baseCap);

  // 柱身：下粗上细两段，中间有装饰环，不是一根均匀圆柱。
  const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.055 * scale, 0.07 * scale, 0.98 * scale, 9), iron);
  lower.position.y = 0.7 * scale;
  group.add(lower);
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.042 * scale, 0.052 * scale, 0.94 * scale, 9), iron);
  upper.position.y = 1.66 * scale;
  group.add(upper);
  for (const [ringY, radius] of [[0.42, 0.062], [1.2, 0.056], [2.14, 0.05]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * scale, 0.012 * scale, 6, 14), brass);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = ringY * scale;
    group.add(ring);
  }

  // 灯头平台与底部托板。
  const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * scale, 0.235 * scale, 0.035 * scale, 4), iron);
  tray.rotation.y = Math.PI / 4;
  tray.position.y = 2.19 * scale;
  group.add(tray);
  const trayLip = new THREE.Mesh(new THREE.TorusGeometry(0.2 * scale, 0.014 * scale, 5, 4), brass);
  trayLip.rotation.x = Math.PI / 2;
  trayLip.rotation.z = Math.PI / 4;
  trayLip.position.y = 2.215 * scale;
  group.add(trayLip);

  // 玻璃灯罩：四棱台，向内收口，四面都透光。
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.185 * scale, 0.238 * scale, 0.44 * scale, 4, 1, true), glass);
  shade.rotation.y = Math.PI / 4;
  shade.position.y = 2.44 * scale;
  shade.name = 'v92-lantern-glass';
  group.add(shade);

  // 灯罩内部的灯芯：一团很小的实心发光体，隔着玻璃看才有亮度核心。
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.042 * scale, 8, 6), coreMat);
  core.position.y = 2.4 * scale;
  group.add(core);
  const coreStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012 * scale, 0.012 * scale, 0.12 * scale, 6), brass);
  coreStem.position.y = 2.29 * scale;
  group.add(coreStem);

  // 四根角柱 + 顶框 + 顶盖 + 顶尖。
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bar = box(0.028 * scale, 0.46 * scale, 0.028 * scale, iron,
        sx * 0.168 * scale, 2.44 * scale, sz * 0.168 * scale);
      group.add(bar);
    }
  }
  const topFrame = new THREE.Mesh(new THREE.CylinderGeometry(0.215 * scale, 0.215 * scale, 0.03 * scale, 4), iron);
  topFrame.rotation.y = Math.PI / 4;
  topFrame.position.y = 2.675 * scale;
  group.add(topFrame);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.27 * scale, 0.16 * scale, 4), ironSoft);
  cap.rotation.y = Math.PI / 4;
  cap.position.y = 2.77 * scale;
  group.add(cap);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.038 * scale, 8, 6), brass);
  finial.position.y = 2.88 * scale;
  group.add(finial);
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.045 * scale, 0.01 * scale, 5, 10), brass);
  loop.position.y = 2.95 * scale;
  group.add(loop);

  // 光晕：不用一块死白方片，用两层 sprite，内层小而亮，外层大而淡。
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeGlowTexture(128),
    color: '#ffb468',
    transparent: true,
    opacity: 0.06,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }));
  glow.position.y = 2.44 * scale;
  glow.scale.set(0.42 * scale, 0.42 * scale, 1);
  group.add(glow);

  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeGlowTexture(128),
    color: '#ff8a3c',
    transparent: true,
    opacity: 0.02,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }));
  halo.position.y = 2.42 * scale;
  halo.scale.set(2.15 * scale, 2.15 * scale, 1);
  group.add(halo);

  // 真实点光源。灯不是“自己亮”，而是真的把雪地、石板和木屋门廊照亮。
  // V9.3 从 6.0 降到 2.8：V9.2 的灯下雪面与木屋墙被推到接近纯白，暖光
  // 反而失去了颜色。降低强度后仍保留 9 米衰减和地面光池，只是不再爆光。
  const light = new THREE.PointLight('#ffb168', mobile ? 2.1 : 2.8, mobile ? 6.8 : 9.0, 2.0);
  light.position.y = 2.44 * scale;
  light.name = 'v92-lantern-light';
  group.add(light);

  // 灯柱上的小松枝花环与酒红蝴蝶结：只占很小一处，给路灯一点节日气，
  // 不遮挡灯罩，也不改变照明。
  const wreathGreen = new THREE.MeshStandardMaterial({ color: '#26462f', roughness: 0.88 });
  const wreathRed = new THREE.MeshStandardMaterial({ color: '#8e2430', roughness: 0.55 });
  const wreath = new THREE.Mesh(
    new THREE.TorusGeometry(0.118 * scale, 0.028 * scale, 6, 14),
    wreathGreen,
  );
  wreath.rotation.x = Math.PI / 2;
  wreath.position.y = 1.56 * scale;
  group.add(wreath);
  for (const sx of [-1, 1]) {
    const leaf = box(0.13 * scale, 0.07 * scale, 0.03 * scale, wreathGreen,
      sx * 0.06 * scale, 1.58 * scale, 0.095 * scale, 0, 0, sx * 0.62);
    group.add(leaf);
    const ribbon = box(0.1 * scale, 0.05 * scale, 0.02 * scale, wreathRed,
      sx * 0.05 * scale, 1.54 * scale, 0.115 * scale, 0, 0, sx * -0.6);
    group.add(ribbon);
  }

  group.userData.glow = glow;
  group.userData.halo = halo;
  group.userData.light = light;
  group.userData.baseIntensity = light.intensity;
  group.userData.lampHeight = 2.44 * scale;
  group.userData.glass = shade;
  return group;
}

function makePoolTexture(size = 256) {
  if (makePoolTexture.cached) return makePoolTexture.cached;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  // 地面光池需要又宽又软的衰减；直接用灯芯光晕贴图会只剩灯脚一圈。
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.32, 'rgba(255,246,228,0.6)');
  grad.addColorStop(0.62, 'rgba(255,232,198,0.26)');
  grad.addColorStop(0.86, 'rgba(255,220,176,0.07)');
  grad.addColorStop(1, 'rgba(255,210,160,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  makePoolTexture.cached = texture;
  return texture;
}

function makeLanternPatch({ x, z, radius, sampleHeight, opacity = 0.18, name }) {
  const geometry = new THREE.PlaneGeometry(radius * 2, radius * 2, 12, 12);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i += 1) {
    const px = position.getX(i);
    const pz = position.getZ(i);
    position.setY(i, sampleHeight(px + x, pz + z) + 0.024);
  }
  geometry.computeVertexNormals();
  const material = new THREE.MeshBasicMaterial({
    map: makePoolTexture(256),
    color: '#ff9a4e',
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  // 顶点高度按世界坐标算好，网格整体放到灯脚下即可。
  mesh.position.set(x, 0, z);
  mesh.name = name;
  mesh.renderOrder = 2;
  mesh.userData.baseOpacity = opacity;
  return mesh;
}

function createForestBackdrop({ mobile = false } = {}) {
  const group = new THREE.Group();
  group.name = 'v8-forest-backdrop';

  // The instanced photo forest is the main forest, but it depends on three
  // PNGs and on a working instanced path. A tablet or an in-app browser can
  // lose that layer for reasons unrelated to the rest of the scene. These two
  // enormous, cheap cylinders guarantee a readable tree line in every mode.
  // They are deliberately behind the real forest; they are a safety net, not
  // a replacement for the 360° instanced trees.
  const layers = [
    {
      radius: 80,
      height: 31,
      y: 4.2,
      repeat: 3,
      color: '#263943',
      opacity: 0.95,
      seed: 101,
      blur: 1.6,
      trees: 120,
    },
    {
      radius: 59,
      height: 24,
      y: 0.6,
      repeat: 5,
      color: '#314750',
      opacity: 0.9,
      seed: 211,
      blur: 1.1,
      trees: 150,
    },
  ];
  const materials = [];
  const geometries = [];
  for (const layer of layers) {
    const texture = makeForestTexture({
      width: mobile ? 2048 : 4096,
      height: mobile ? 512 : 1024,
      treeCount: mobile ? Math.round(layer.trees * 0.62) : layer.trees,
      seed: layer.seed,
      color: layer.color,
      snow: '#9fb7b8',
      minHeight: 0.55,
      maxHeight: 0.9,
      blur: mobile ? Math.max(0.7, layer.blur - 0.4) : layer.blur,
    });
    texture.repeat.set(layer.repeat, 1);
    const geometry = new THREE.CylinderGeometry(layer.radius, layer.radius, layer.height, 96, 1, true);
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      color: '#ffffff',
      alphaTest: 0.16,
      transparent: false,
      side: THREE.BackSide,
      depthWrite: true,
      fog: true,
      toneMapped: true,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = layer.y;
    mesh.rotation.y = layer.seed * 0.1;
    mesh.name = `v8-forest-backdrop-${layer.radius}`;
    mesh.frustumCulled = false;
    group.add(mesh);
    materials.push(material);
    geometries.push(geometry);
  }
  return {
    group,
    dispose() {
      for (const material of materials) {
        material.map?.dispose();
        material.dispose();
      }
      for (const geometry of geometries) geometry.dispose();
    },
  };
}

export function createV5Environment({ sampleHeight = () => 0, mobile = false, assets = null } = {}) {
  const group = new THREE.Group();
  group.name = 'v5-environment';

  const backdrop = createForestBackdrop({ mobile });
  group.add(backdrop.group);

  // ---- 远景与中景：真实冷杉照片剪影 -------------------------------------
  // 程序化锥体在夜里会露出整齐的齿状边缘，改成带透明通道的完整冷杉照片。
  // 每棵树用两片交叉平面，既有体积又只占一个 draw call。
  // V9: these three textures are critical scene assets, not decorative
  // afterthoughts. They go through AssetManager so a slow/failed request has
  // an explicit record, a local fallback and a state that diagnostics can
  // prove. The procedural forest backdrop remains visible during the wait.
  const fallbackFull = makeForestTexture({ width: 512, height: 256, treeCount: 40, seed: 87, color: '#314750', snow: '#9fb7b8', minHeight: 0.55, maxHeight: 0.9, blur: 1.0 });
  const fallbackA = makeForestTexture({ width: 512, height: 256, treeCount: 44, seed: 88, color: '#314750', snow: '#9fb7b8', minHeight: 0.55, maxHeight: 0.9, blur: 1.0 });
  const fallbackB = makeForestTexture({ width: 512, height: 256, treeCount: 36, seed: 89, color: '#314750', snow: '#9fb7b8', minHeight: 0.55, maxHeight: 0.9, blur: 1.0 });
  const forestTextures = { full: fallbackFull, a: fallbackA, b: fallbackB };
  const forestStatus = {
    full: { name: 'fir-full-photo', status: 'fallback', fallback: true },
    a: { name: 'fir-alt-a', status: 'fallback', fallback: true },
    b: { name: 'fir-alt-b', status: 'fallback', fallback: true },
  };
  const forestMeshes = { full: [], a: [], b: [] };
  const forestSources = [
    { slot: 'full', name: 'fir-full-photo', url: new URL('../assets/v5/fir-full-photo.png', import.meta.url).href, fallback: fallbackFull },
    { slot: 'a', name: 'fir-alt-a', url: new URL('../assets/v5/fir-alt-a.png', import.meta.url).href, fallback: fallbackA },
    { slot: 'b', name: 'fir-alt-b', url: new URL('../assets/v5/fir-alt-b.png', import.meta.url).href, fallback: fallbackB },
  ];
  const applyForestTexture = (slot, texture) => {
    forestTextures[slot] = texture;
    for (const mesh of forestMeshes[slot]) {
      if (!mesh.material) continue;
      mesh.material.map = texture;
      mesh.material.needsUpdate = true;
    }
  };
  const forestPromises = forestSources.map((source) => {
    if (!assets?.loadTexture) {
      // Direct world tests / static tools may create the environment without
      // an AssetManager. The local fallback is still a real forest image.
      return Promise.resolve(source.fallback);
    }
    return assets.loadTexture(source.name, source.url, {
      fallback: source.fallback,
      anisotropy: 8,
      timeout: mobile ? 9000 : 7500,
      retries: 1,
    }).then((texture) => {
      applyForestTexture(source.slot, texture || source.fallback);
      forestStatus[source.slot] = {
        name: source.name,
        status: texture && texture !== source.fallback ? 'ready' : 'fallback',
        fallback: texture === source.fallback,
        width: texture?.image?.width || 0,
        height: texture?.image?.height || 0,
      };
      return texture || source.fallback;
    });
  });
  const addForest = (slot, mesh) => {
    forestMeshes[slot].push(mesh);
    group.add(mesh);
    // Promise callbacks are asynchronous; this catches the case where the
    // texture resolved before createPhotoForest returned.
    if (forestTextures[slot] && mesh.material.map !== forestTextures[slot]) {
      mesh.material.map = forestTextures[slot];
      mesh.material.needsUpdate = true;
    }
    return mesh;
  };
  const forestReady = Promise.all(forestPromises).then(() => true);

  addForest('a', createPhotoForest({
    sampleHeight,
    texture: fallbackA,
    // 手机相机在 20.5 米处；31 米的近景环只剩 10.5 米，7.6–12.6 米高的
    // 树冠会顶到屏幕上方成为一块黑色剪影。把手机近环外推到 35 米并略降
    // 高度，森林仍有层次，但不再遮住标题和星星。
    radius: mobile ? 35 : 31,
    count: mobile ? 20 : 24,
    minHeight: mobile ? 6.6 : 7.6,
    maxHeight: mobile ? 10.8 : 12.6,
    color: '#667f89',
    seed: 27,
    jitter: 4.5,
  }));
  addForest('a', createPhotoForest({
    sampleHeight,
    texture: fallbackA,
    radius: 46,
    count: 68,
    minHeight: 9.2,
    maxHeight: 15.5,
    color: '#69828c',
    seed: 41,
  }));
  addForest('b', createPhotoForest({
    sampleHeight,
    texture: fallbackB,
    radius: 47,
    count: 68,
    minHeight: 9.6,
    maxHeight: 15.8,
    color: '#69828c',
    seed: 47,
    jitter: 3.4,
  }));
  addForest('full', createPhotoForest({
    sampleHeight,
    texture: fallbackFull,
    radius: 58,
    count: 100,
    minHeight: 13,
    maxHeight: 21,
    color: '#4f6670',
    seed: 63,
    jitter: 4,
  }));
  // 最外圈是默认视角里面积最大的森林。V5 的 164 棵全用同一张树图，
  // 局部能看出同形重复；V6 拆成两张树图，仍保持密度，只多一个 draw call。
  addForest('a', createPhotoForest({
    sampleHeight,
    texture: fallbackA,
    radius: 58.5,
    count: 64,
    minHeight: 13.4,
    maxHeight: 20.2,
    color: '#526a73',
    seed: 71,
    jitter: 4.2,
  }));

  const treeSpecs = [
    { x: -19, z: -22, h: 12.8, seed: 11 },
    { x: -24.5, z: -30, h: 15.2, seed: 12 },
    { x: -33, z: -23, h: 16.8, seed: 13 },
    { x: 17, z: -27, h: 14.2, seed: 14 },
    { x: 27, z: -19, h: 15.6, seed: 15 },
    { x: 10.5, z: -36, h: 13.0, seed: 16 },
    { x: 33, z: -35, h: 18.0, seed: 17 },
    { x: -25, z: -8, h: 9.6, seed: 18 },
    { x: 20, z: -6, h: 8.8, seed: 19 },
  ];
  addForest('a', createMidgroundTrees({
    sampleHeight,
    texture: fallbackA,
    specs: treeSpecs.slice(0, 5),
  }));
  addForest('b', createMidgroundTrees({
    sampleHeight,
    texture: fallbackB,
    specs: treeSpecs.slice(5),
  }));

  // ---- 木屋 -------------------------------------------------------------
  const cabin = createCabin({ x: -12.4, z: -18.2, sampleHeight, mobile });
  cabin.group.scale.setScalar(0.94);
  group.add(cabin.group);

  // ---- 石板路 -----------------------------------------------------------
  // 树脚到门廊的视觉引导线。必须在地面之后、灯光之前加入，
  // 这样石板和雪沿都使用最终地形高度，不会悬在雪脊上。
  const stonePath = createStonePath({ sampleHeight, mobile });
  group.add(stonePath.group);

  // ---- 灯笼 -------------------------------------------------------------
  const lanterns = [
    createLantern({ x: -6.4, z: -5.8, scale: 0.94, sampleHeight, mobile }),
    createLantern({ x: -9.2, z: -10.2, scale: 1.02, sampleHeight, mobile }),
    createLantern({ x: -11.4, z: -14.2, scale: 1.08, sampleHeight, mobile }),
  ];
  for (const lantern of lanterns) group.add(lantern);

  // 每盏灯在雪地上留下一块贴合地形的暖光。它不是悬空的发光圆片：
  // 顶点逐一按 sampleHeight 下沉，边缘落在雪脊上，和点光源共同形成
  // “灯真的照亮了这片雪”的读感。
  const lightPatches = [];
  for (const [index, lantern] of lanterns.entries()) {
    const patch = makeLanternPatch({
      x: lantern.position.x,
      z: lantern.position.z,
      radius: index === 2 ? 2.6 : 2.2,
      sampleHeight,
      opacity: index === 2 ? 0.32 : 0.26,
      name: `v92-lantern-pool-${index}`,
    });
    group.add(patch);
    lightPatches.push(patch);
  }

  // ---- 木屋暖光 ---------------------------------------------------------
  const cabinLight = new THREE.PointLight('#ffc089', 6.8, 17, 1.9);
  cabinLight.position.set(-10.9, 3.1, -13.9);
  group.add(cabinLight);
  if (!mobile) {
    const pathLight = new THREE.PointLight('#ffc07b', 6, 10, 1.8);
    pathLight.position.set(-8.2, 1.8, -9.0);
    group.add(pathLight);
  }

  // 门口雪地被暖光照亮的一块柔光。V9.1 用一张固定高度的圆片，
  // 在起伏雪面上会被切出硬边；改为逐顶点贴合地形的暖光 patch。
  const spill = makeLanternPatch({
    x: -9.6,
    z: -11.5,
    radius: 2.9,
    sampleHeight,
    opacity: 0.22,
    name: 'v92-cabin-spill',
  });
  group.add(spill);

  const owned = [];
  return {
    group,
    cabin,
    stonePath,
    forestReady,
    getForestStatus() {
      return { ...forestStatus };
    },
    getForestState() {
      const forests = [];
      group.traverse((object) => {
        if (!object.isMesh || !/forest|midground/.test(object.name)) return;
        const material = object.material;
        const slot = object.name.includes('midground')
          ? 'a'
          : (forestMeshes.full.includes(object) ? 'full' : forestMeshes.b.includes(object) ? 'b' : 'a');
        forests.push({
          name: object.name,
          slot,
          visible: object.visible,
          instances: object.count ?? 1,
          textureStatus: forestStatus[slot]?.status || 'unknown',
          textureFallback: Boolean(forestStatus[slot]?.fallback),
          texture: material?.map?.image
            ? {
              complete: material.map.image.complete ?? (material.map.isCanvasTexture ? true : null),
              width: material.map.image.width || 0,
              height: material.map.image.height || 0,
            }
            : null,
          materialVisible: material?.visible !== false,
        });
      });
      return forests;
    },
    update(time, camera) {
      const cabinGlow = cabin.group.userData.glow;
      if (cabinGlow) cabinGlow.material.opacity = 0.06 + Math.sin(time * 1.3) * 0.006;
      const smoke = cabin.group.userData.smoke || [];
      for (let i = 0; i < smoke.length; i += 1) {
        const sprite = smoke[i];
        const p = (time * 0.045 + sprite.userData.phase) % 1;
        sprite.position.set(
          -1.72 + sprite.userData.drift * p + Math.sin(time * 0.22 + i) * 0.08 * p,
          6.05 + p * 2.1,
          -1.55 + p * 0.18,
        );
        const scale = 0.55 + p * 1.15;
        sprite.scale.set(scale, scale * 1.1, 1);
        sprite.material.opacity = 0.055 * (1 - p) * Math.min(1, p * 4);
      }
      for (let i = 0; i < lanterns.length; i += 1) {
        const glow = lanterns[i].userData.glow;
        const halo = lanterns[i].userData.halo;
        const light = lanterns[i].userData.light;
        const flicker = Math.sin(time * (0.8 + i * 0.15) + i * 2.1) * 0.02;
        if (glow) glow.material.opacity = 0.1 + flicker;
        if (halo) halo.material.opacity = 0.055 + flicker * 0.4;
        if (light) {
          light.intensity = lanterns[i].userData.baseIntensity
            * (0.95 + Math.sin(time * (0.62 + i * 0.11) + i * 1.7) * 0.05);
        }
        const pool = lightPatches[i];
        if (pool) {
          pool.material.opacity = pool.userData.baseOpacity
            * (0.92 + Math.sin(time * (0.62 + i * 0.11) + i * 1.7) * 0.08);
        }
      }
      cabinLight.intensity = 6.4 + Math.sin(time * 0.7) * 0.24;
      // 让木屋暖窗在照片展开时仍然可见，但不和丝带抢亮度。
      if (camera) {
        spill.material.opacity = spill.userData.baseOpacity * (0.95 + Math.sin(time * 0.5) * 0.05);
      }
    },
    dispose() {
      cabin.dispose();
      stonePath.dispose();
      backdrop.dispose();
      for (const lantern of lanterns) {
        lantern.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) {
            if (o.material.map) o.material.map.dispose();
            o.material.dispose();
          }
        });
      }
      for (const texture of new Set(Object.values(forestTextures))) texture?.dispose?.();
      for (const child of group.children) {
        if (child.isMesh) {
          child.geometry?.dispose();
          child.material?.dispose();
        }
      }
      for (const item of owned) item.dispose?.();
    },
  };
}
