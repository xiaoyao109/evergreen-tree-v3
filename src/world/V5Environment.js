import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeGlowTexture, makeShadowTexture } from '../utils/textures.js';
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
    fog: false,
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
    fog: false,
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
    drawPine(x, height * random.range(0.95, 1.02), h, h * random.range(0.1, 0.17));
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
  const geometry = new THREE.PlaneGeometry(7.2, 3.35, 26, 12);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i += 1) {
    let x = position.getX(i);
    let y = position.getY(i);
    // 雪面不是一块平板：大尺度雪包 + 细碎风纹，边缘再轻微起伏。
    const lift = 0.04
      + Math.sin(x * 1.7 + y * 2.3) * 0.035
      + Math.sin(x * 4.6 - y * 3.1 + 1.7) * 0.022
      + Math.sin(y * 9.4 + x * 0.7) * 0.014;
    position.setZ(i, lift);
    if (Math.abs(x) > 3.45) x += Math.sign(x) * Math.sin(y * 3.1) * 0.035;
    if (Math.abs(y) > 1.55) y += Math.sign(y) * Math.sin(x * 2.6) * 0.045;
    position.setXY(i, x, y);
  }
  geometry.rotateX(-Math.PI / 2);
  geometry.rotateX(side * 0.61);
  geometry.translate(0, 4.35, side * 1.25);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `v5-roof-snow-${side}`;
  return mesh;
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

function createCabin({ x, z, sampleHeight }) {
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

  const wood = new THREE.MeshStandardMaterial({ color: '#4a2e22', roughness: 0.88, metalness: 0 });
  const woodDark = new THREE.MeshStandardMaterial({ color: '#2f1d18', roughness: 0.9 });
  const stone = new THREE.MeshStandardMaterial({ color: '#5d5b55', roughness: 0.96 });
  const snowMat = makeSnowMaterial();
  const roofMat = new THREE.MeshStandardMaterial({ color: '#2b2421', roughness: 0.84, metalness: 0.05 });
  const warmMat = new THREE.MeshStandardMaterial({
    color: '#ffc98d',
    emissive: '#ff8a38',
    emissiveIntensity: 0.62,
    roughness: 0.42,
    toneMapped: true,
  });

  // 石基
  group.add(box(6.4, 0.42, 5.2, stone, 0, 0.21, 0));

  // 原木墙：每根水平圆木都有端头和阴影，不是一整块木纹贴图。
  const logs = [];
  for (let i = 0; i < 10; i += 1) {
    const ly = 0.46 + i * 0.245;
    for (const side of [-1, 1]) {
      const geo = new THREE.CylinderGeometry(0.14, 0.14, 6.0, 7, 1);
      geo.rotateZ(Math.PI / 2);
      geo.translate(0, ly, side * 2.58);
      logs.push(geo);
    }
    for (const side of [-1, 1]) {
      const geo = new THREE.CylinderGeometry(0.14, 0.14, 5.1, 7, 1);
      geo.rotateX(Math.PI / 2);
      geo.translate(side * 2.98, ly, 0);
      logs.push(geo);
    }
  }
  const logGeo = mergeGeometries(logs, false);
  logs.forEach((g) => g.dispose());
  group.add(new THREE.Mesh(logGeo, wood));

  // 山墙
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-2.98, 0);
  gableShape.lineTo(0, 2.15);
  gableShape.lineTo(2.98, 0);
  gableShape.closePath();
  const gableGeo = new THREE.ShapeGeometry(gableShape);
  for (const side of [-1, 1]) {
    const gable = new THREE.Mesh(gableGeo, woodDark);
    gable.position.set(0, 2.9, side * 2.56);
    if (side < 0) gable.rotation.y = Math.PI;
    group.add(gable);
  }

  // 屋顶和厚积雪：屋檐明显外挑，雪层有厚度。
  for (const side of [-1, 1]) {
    const roof = box(7.1, 0.22, 3.4, roofMat, 0, 4.12, side * 1.24, side * 0.61, 0, 0);
    group.add(roof);
    group.add(createRoofSnow(side, snowMat));
  }
  group.add(box(7.5, 0.2, 0.24, snowMat, 0, 4.74, 0));

  // 屋檐的雪舌与冰凌：白色盒子只能算雪层，真正让它有厚度的是下垂的雪沿。
  for (const side of [-1, 1]) {
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 7.15, 7), snowMat);
    roll.rotation.z = Math.PI / 2;
    roll.position.set(0, 3.3, side * 2.86);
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
  const doorMat = new THREE.MeshStandardMaterial({ color: '#3d271c', roughness: 0.9 });
  group.add(box(1.02, 1.9, 0.16, doorMat, 0, 1.4, 2.7));
  group.add(box(0.07, 2.02, 0.2, woodDark, -0.56, 1.4, 2.72));
  group.add(box(0.07, 2.02, 0.2, woodDark, 0.56, 1.4, 2.72));
  group.add(box(1.22, 0.09, 0.2, woodDark, 0, 2.43, 2.72));
  group.add(box(0.1, 0.1, 0.1, new THREE.MeshStandardMaterial({ color: '#c9a45c', metalness: 1, roughness: 0.3 }), 0.38, 1.35, 2.8));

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

  // 两扇暖窗，带窗框、十字棂和窗台雪。
  for (const wx of [-1.75, 1.75]) {
    group.add(box(1.15, 1.05, 0.12, woodDark, wx, 1.75, 2.68));
    const pane = box(0.92, 0.82, 0.06, warmMat, wx, 1.75, 2.75);
    group.add(pane);
    group.add(box(0.06, 0.82, 0.08, woodDark, wx, 1.75, 2.79));
    group.add(box(0.92, 0.06, 0.08, woodDark, wx, 1.75, 2.79));
    group.add(box(1.3, 0.13, 0.3, snowMat, wx, 1.19, 2.76));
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
      opacity: 0.36,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  glow.position.set(0, 2.0, 3.15);
  glow.scale.set(3.4, 2.6, 1);
  group.add(glow);

  group.userData.glow = glow;
  group.userData.warmMat = warmMat;
  group.userData.smoke = smoke;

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
    emissiveIntensity: 0.65,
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
      opacity: 0.3,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  glow.position.y = 2.58 * scale;
  glow.scale.set(1.9 * scale, 1.9 * scale, 1);
  group.add(glow);
  group.userData.glow = glow;
  return group;
}

export function createV5Environment({ sampleHeight = () => 0 } = {}) {
  const group = new THREE.Group();
  group.name = 'v5-environment';

  // ---- 远景与中景：真实冷杉照片剪影 -------------------------------------
  // 程序化锥体在夜里会露出整齐的齿状边缘，改成带透明通道的完整冷杉照片。
  // 每棵树用两片交叉平面，既有体积又只占一个 draw call。
  const photoTree = new THREE.TextureLoader().load(new URL('../assets/v5/fir-full-photo.png', import.meta.url).href);
  photoTree.colorSpace = THREE.SRGBColorSpace;
  photoTree.anisotropy = 8;
  photoTree.minFilter = THREE.LinearMipmapLinearFilter;
  const photoTreeAltA = new THREE.TextureLoader().load(new URL('../assets/v5/fir-alt-a.png', import.meta.url).href);
  const photoTreeAltB = new THREE.TextureLoader().load(new URL('../assets/v5/fir-alt-b.png', import.meta.url).href);
  for (const texture of [photoTreeAltA, photoTreeAltB]) {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
  }

  group.add(createPhotoForest({
    sampleHeight,
    texture: photoTreeAltA,
    radius: 31,
    count: 24,
    minHeight: 7.6,
    maxHeight: 12.6,
    color: '#667f89',
    seed: 27,
    jitter: 4.5,
  }));
  group.add(createPhotoForest({
    sampleHeight,
    texture: photoTreeAltA,
    radius: 46,
    count: 68,
    minHeight: 9.2,
    maxHeight: 15.5,
    color: '#69828c',
    seed: 41,
  }));
  group.add(createPhotoForest({
    sampleHeight,
    texture: photoTreeAltB,
    radius: 47,
    count: 68,
    minHeight: 9.6,
    maxHeight: 15.8,
    color: '#69828c',
    seed: 47,
    jitter: 3.4,
  }));
  group.add(createPhotoForest({
    sampleHeight,
    texture: photoTree,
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
  group.add(createPhotoForest({
    sampleHeight,
    texture: photoTreeAltA,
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
  group.add(createMidgroundTrees({
    sampleHeight,
    texture: photoTreeAltA,
    specs: treeSpecs.slice(0, 5),
  }));
  group.add(createMidgroundTrees({
    sampleHeight,
    texture: photoTreeAltB,
    specs: treeSpecs.slice(5),
  }));

  // ---- 木屋 -------------------------------------------------------------
  const cabin = createCabin({ x: -13.0, z: -19.0, sampleHeight });
  cabin.group.scale.setScalar(0.88);
  group.add(cabin.group);

  // ---- 灯笼 -------------------------------------------------------------
  const lanterns = [
    createLantern({ x: -6.4, z: -5.8, scale: 0.78, sampleHeight }),
    createLantern({ x: -9.2, z: -10.2, scale: 0.86, sampleHeight }),
    createLantern({ x: -11.4, z: -14.2, scale: 0.92, sampleHeight }),
  ];
  for (const lantern of lanterns) group.add(lantern);

  // ---- 木屋暖光 ---------------------------------------------------------
  const cabinLight = new THREE.PointLight('#ffae67', 9, 18, 1.7);
  cabinLight.position.set(-12.2, 2.1, -15.8);
  group.add(cabinLight);
  const pathLight = new THREE.PointLight('#ffc07b', 6, 10, 1.8);
  pathLight.position.set(-8.2, 1.8, -9.0);
  group.add(pathLight);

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
    update(time, camera) {
      const cabinGlow = cabin.group.userData.glow;
      if (cabinGlow) cabinGlow.material.opacity = 0.31 + Math.sin(time * 1.3) * 0.018;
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
        if (glow) glow.material.opacity = 0.24 + Math.sin(time * (0.8 + i * 0.15) + i * 2.1) * 0.035;
      }
      cabinLight.intensity = 8.2 + Math.sin(time * 0.7) * 0.35;
      // 让木屋暖窗在照片展开时仍然可见，但不和丝带抢亮度。
      if (camera) {
        spill.material.opacity = 0.13 + Math.sin(time * 0.5) * 0.01;
      }
    },
    dispose() {
      cabin.dispose();
      for (const lantern of lanterns) {
        lantern.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) {
            if (o.material.map) o.material.map.dispose();
            o.material.dispose();
          }
        });
      }
      photoTree.dispose();
      photoTreeAltA.dispose();
      photoTreeAltB.dispose();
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
