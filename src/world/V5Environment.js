import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeGlowTexture, makeShadowTexture } from '../utils/textures.js';
import { mergeStaticByMaterial } from './mergeStatic.js';
import { makeRandom } from '../utils/math.js';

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
  const slab = new THREE.BoxGeometry(7.2, 0.28, 3.38, 26, 1, 12);
  const position = slab.attributes.position;
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    if (y > 0) {
      const lift = 0.015
        + Math.sin(x * 1.7 + z * 2.3) * 0.035
        + Math.sin(x * 4.6 - z * 3.1 + 1.7) * 0.022
        + Math.sin(z * 9.4 + x * 0.7) * 0.012;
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
  for (let i = 0; i < 15; i += 1) {
    const t = i / 14;
    const x = -3.35 + t * 6.7 + ((i * 17) % 5 - 2) * 0.035;
    const r = 0.32 + ((i * 13) % 7) * 0.03;
    const eave = new THREE.SphereGeometry(1, 7, 5);
    eave.scale(r * 1.55, 0.085 + (i % 3) * 0.01, 0.21 + (i % 4) * 0.016);
    eave.translate(x, 3.42 + (i % 3) * 0.008, side * 2.9);
    lumps.push(eave);
  }
  for (let i = 0; i < 11; i += 1) {
    const x = -3.2 + (i / 10) * 6.4;
    const ridge = new THREE.SphereGeometry(1, 7, 5);
    const r = 0.28 + ((i * 7) % 5) * 0.025;
    ridge.scale(r * 1.35, 0.11, 0.24);
    ridge.translate(x, 4.8 + (i % 2) * 0.008, (i % 3 - 1) * 0.045);
    lumps.push(ridge);
  }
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

function makeWoodTexture(size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const random = makeRandom(811);
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#8a6245');
  grad.addColorStop(0.42, '#6b4a34');
  grad.addColorStop(1, '#4b3225');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  // Long grain, not random noise. A log wall reads as wood because the lines
  // run continuously along the log and gather into occasional knots.
  for (let i = 0; i < 90; i += 1) {
    const y = random.range(0, size);
    const amp = random.range(1, 5);
    const alpha = random.range(0.02, 0.12);
    ctx.strokeStyle = random.next() > 0.5 ? `rgba(18,9,6,${alpha})` : `rgba(190,140,96,${alpha * 0.55})`;
    ctx.lineWidth = random.range(0.5, 2.2);
    ctx.beginPath();
    for (let x = -20; x <= size + 20; x += 14) {
      const yy = y + Math.sin(x * 0.022 + i) * amp + Math.sin(x * 0.071 + i * 2.7) * amp * 0.35;
      if (x < 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  for (let i = 0; i < 7; i += 1) {
    const x = random.range(40, size - 40);
    const y = random.range(40, size - 40);
    const r = random.range(4, 11);
    ctx.strokeStyle = 'rgba(16,8,5,0.28)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.48, random.range(-0.3, 0.3), 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(16,8,5,0.16)';
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.7, r * 0.8, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 1);
  texture.anisotropy = 4;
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
  const wood = new THREE.MeshStandardMaterial({
    color: '#bd906c',
    map: woodTexture,
    bumpMap: woodTexture,
    bumpScale: 0.018,
    roughness: 0.8,
    metalness: 0,
    emissive: '#1d1109',
    emissiveIntensity: 0.26,
    envMapIntensity: 0.22,
  });
  const woodDark = new THREE.MeshStandardMaterial({
    color: '#6d4e3a',
    map: woodTexture,
    bumpMap: woodTexture,
    bumpScale: 0.016,
    roughness: 0.86,
  });
  const stone = new THREE.MeshStandardMaterial({ color: '#6d6962', roughness: 0.94 });
  const snowMat = makeSnowMaterial();
  const roofSnowMat = makeSnowMaterial();
  roofSnowMat.color.set('#c8dada');
  roofSnowMat.roughness = 0.74;
  roofSnowMat.envMapIntensity = 0.3;
  roofSnowMat.bumpMap = makeSnowGrainTexture();
  roofSnowMat.bumpScale = 0.035;
  const roofMat = new THREE.MeshStandardMaterial({ color: '#3c312c', roughness: 0.86, metalness: 0.04 });
  const windowTexture = makeWindowTexture();
  const warmMat = new THREE.MeshStandardMaterial({
    color: '#d9b08a',
    map: windowTexture,
    emissive: '#ffb15e',
    emissiveMap: windowTexture,
    emissiveIntensity: 0.62,
    roughness: 0.3,
    metalness: 0.02,
    toneMapped: true,
  });

  // 石基
  group.add(box(6.4, 0.42, 5.2, stone, 0, 0.21, 0));

  // 原木墙：每根水平圆木都有端头和阴影，不是一整块木纹贴图。
  const logs = [];
  for (let i = 0; i < 14; i += 1) {
    const ly = 0.43 + i * 0.202;
    for (const side of [-1, 1]) {
      const geo = new THREE.CylinderGeometry(0.155, 0.155, 6.0, 9, 1);
      geo.rotateZ(Math.PI / 2);
      geo.translate(0, ly, side * 2.58);
      logs.push(geo);
    }
    for (const side of [-1, 1]) {
      const geo = new THREE.CylinderGeometry(0.155, 0.155, 5.1, 9, 1);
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

  // 山墙：用一层层缩短的圆木堆出三角形。方盒会在斜边上形成明显的台阶，
  // 圆柱端头才有真实原木被锯断后的圆弧轮廓。
  for (const side of [-1, 1]) {
    const gableLogs = [];
    for (let i = 0; i < 13; i += 1) {
      const y = 2.92 + i * 0.165;
      const width = 5.92 * (1 - i / 14.2);
      const geo = new THREE.CylinderGeometry(0.086, 0.086, width, 8, 1);
      geo.rotateZ(Math.PI / 2);
      geo.translate(0, y, side * 2.55);
      gableLogs.push(geo);
    }
    const merged = mergeGeometries(gableLogs, false);
    gableLogs.forEach((geo) => geo.dispose());
    const gable = new THREE.Mesh(merged, wood);
    gable.name = `v8-gable-logs-${side}`;
    group.add(gable);
  }

  // 山墙小窗：只在近景出现，却让木屋从“模型”变成有人住的房子。
  for (const side of [-1, 1]) {
    const wx = side * 1.0;
    const wy = 3.96;
    group.add(box(0.44, 0.36, 0.1, woodDark, wx, wy, side * 2.72));
    const pane = box(0.32, 0.26, 0.06, warmMat, wx, wy, side * 2.78);
    group.add(pane);
    group.add(box(0.04, 0.26, 0.08, woodDark, wx, wy, side * 2.81));
    group.add(box(0.32, 0.04, 0.08, woodDark, wx, wy, side * 2.81));
    group.add(box(0.38, 0.04, 0.07, woodDark, wx, wy + 0.2, side * 2.82));
    group.add(box(0.38, 0.04, 0.07, woodDark, wx, wy - 0.2, side * 2.82));
    group.add(box(0.04, 0.4, 0.07, woodDark, wx - 0.19, wy, side * 2.82));
    group.add(box(0.04, 0.4, 0.07, woodDark, wx + 0.19, wy, side * 2.82));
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
    for (let i = 0; i < 14; i += 1) {
      const len = 0.12 + ((i * 7) % 5) * 0.055;
      const cone = new THREE.ConeGeometry(0.026 + (i % 3) * 0.008, len, 5, 1);
      cone.rotateX(Math.PI);
      cone.translate(-3.3 + i * 0.5, 3.24 - len * 0.5, side * 2.88);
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
  group.add(box(2.12, 0.11, 1.35, snowMat, 0, 2.96, 3.16, 0.08, 0, 0));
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
  // 门前被踩出来的浅雪径，打破“木屋直接插在雪板上”的接触关系。
  const path = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 7.2, 12, 24),
    new THREE.MeshStandardMaterial({
      color: '#c9d7d8',
      roughness: 0.92,
      metalness: 0,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    }),
  );
  path.rotation.x = -Math.PI / 2;
  path.position.set(0.4, 0.035, 5.4);
  path.name = 'v8-cabin-snow-path';
  group.add(path);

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
    const facadeFill = new THREE.PointLight('#ffd0a2', 3.4, 11, 1.95);
    facadeFill.name = 'v8-cabin-fill';
    facadeFill.position.set(1.2, 3.25, 6.1);
    group.add(facadeFill);
  }

  // The cabin is built from dozens of small boxes so its carpentry reads at
  // close range. None of them moves; bake them into one mesh per material so
  // a phone does not pay 40 draw calls for a house that occupies 100 px.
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

function createLantern({ x, z, scale = 1, sampleHeight }) {
  const group = new THREE.Group();
  group.name = 'v5-lantern';
  const y = sampleHeight(x, z);
  group.position.set(x, y, z);
  const metal = new THREE.MeshStandardMaterial({ color: '#2b241f', roughness: 0.52, metalness: 0.55 });
  const glass = new THREE.MeshStandardMaterial({
    color: '#ffd09a',
    emissive: '#ff9c45',
    emissiveIntensity: 0.34,
    roughness: 0.34,
    metalness: 0,
    toneMapped: true,
  });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * scale, 0.075 * scale, 2.4 * scale, 8), metal);
  post.position.y = 1.2 * scale;
  group.add(post);
  group.add(box(0.5 * scale, 0.1 * scale, 0.5 * scale, metal, 0, 2.36 * scale, 0));
  const lamp = box(0.36 * scale, 0.5 * scale, 0.36 * scale, glass, 0, 2.58 * scale, 0);
  group.add(lamp);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      group.add(box(0.035 * scale, 0.54 * scale, 0.035 * scale, metal,
        sx * 0.165 * scale, 2.58 * scale, sz * 0.165 * scale));
    }
  }
  group.add(box(0.37 * scale, 0.035 * scale, 0.37 * scale, metal, 0, 2.58 * scale, 0));
  group.add(box(0.5 * scale, 0.08 * scale, 0.5 * scale, metal, 0, 2.86 * scale, 0));
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.34 * scale, 0.22 * scale, 4), metal);
  cap.position.y = 2.98 * scale;
  cap.rotation.y = Math.PI / 4;
  group.add(cap);
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: makeGlowTexture(128),
      color: '#ffb768',
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  glow.position.y = 2.58 * scale;
  glow.scale.set(1.55 * scale, 1.55 * scale, 1);
  group.add(glow);
  group.userData.glow = glow;
  return group;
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
    radius: 31,
    count: 24,
    minHeight: 7.6,
    maxHeight: 12.6,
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

  // ---- 灯笼 -------------------------------------------------------------
  const lanterns = [
    createLantern({ x: -6.4, z: -5.8, scale: 0.78, sampleHeight }),
    createLantern({ x: -9.2, z: -10.2, scale: 0.86, sampleHeight }),
    createLantern({ x: -11.4, z: -14.2, scale: 0.92, sampleHeight }),
  ];
  for (const lantern of lanterns) group.add(lantern);

  // ---- 木屋暖光 ---------------------------------------------------------
  const cabinLight = new THREE.PointLight('#ffae67', 12, 18, 1.8);
  cabinLight.position.set(-10.9, 3.1, -13.9);
  group.add(cabinLight);
  if (!mobile) {
    const pathLight = new THREE.PointLight('#ffc07b', 6, 10, 1.8);
    pathLight.position.set(-8.2, 1.8, -9.0);
    group.add(pathLight);
  }

  // 门口雪地被暖光照亮的一块柔光，补足点光源在地面上的衰减。
  const spill = new THREE.Mesh(
    new THREE.CircleGeometry(4.4, 40),
    new THREE.MeshBasicMaterial({
      map: makeGlowTexture(256),
      color: '#ff9d55',
      transparent: true,
      opacity: 0.09,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  spill.rotation.x = -Math.PI / 2;
  spill.position.set(-9.6, sampleHeight(-9.6, -11.5) + 0.025, -11.5);
  spill.scale.set(1.5, 1.0, 1);
  group.add(spill);

  const owned = [];
  return {
    group,
    cabin,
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
        if (glow) glow.material.opacity = 0.14 + Math.sin(time * (0.8 + i * 0.15) + i * 2.1) * 0.02;
      }
      cabinLight.intensity = 11.2 + Math.sin(time * 0.7) * 0.35;
      // 让木屋暖窗在照片展开时仍然可见，但不和丝带抢亮度。
      if (camera) {
        spill.material.opacity = 0.13 + Math.sin(time * 0.5) * 0.01;
      }
    },
    dispose() {
      cabin.dispose();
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
