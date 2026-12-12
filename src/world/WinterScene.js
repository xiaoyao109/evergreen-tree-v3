import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeGlowTexture, makeShadowTexture } from '../utils/textures.js';
import { mergeStaticByMaterial } from './mergeStatic.js';
import { makeRandom } from '../utils/math.js';

/**
 * V4 冬夜环境
 * ---------------------------------------------------------------------
 * 不再用规则圆锥堆森林，也不保留木屋、路灯这类低模物体。
 *
 * 背景由三层真实树线剪影 + 两层薄雾 + 一轮低月构成：
 *   - 远层树线细密、偏灰蓝，负责空气透视；
 *   - 中层树线更高更黑，提供森林纵深；
 *   - 近层只留少量高大冷杉，压住画面两侧。
 * 树线是真正的枝梢剪影纹理，围绕场景一周，旋转镜头不会穿帮。
 *
 * 礼物重新用圆角盒、纸张纹理、缎带和结构化蝴蝶结制作，
 * 数量克制、自然堆叠，不再左右对称。
 */

function makeForestTexture({
  width = 2048,
  height = 512,
  treeCount = 110,
  seed = 1,
  color = '#10252a',
  minHeight = 0.34,
  maxHeight = 0.82,
  margin = 18,
  blur = 0.6,
} = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const random = makeRandom(seed);
  ctx.clearRect(0, 0, width, height);

  const drawPine = (x, baseY, h, w) => {
    const trunkW = Math.max(1, w * 0.018);
    ctx.fillStyle = color;
    ctx.fillRect(x - trunkW * 0.5, baseY - h * 0.9, trunkW, h * 0.9);

    // 用一层层下垂的枝片而不是一个实心三角：
    // 枝片之间留出透明缝隙，远看才是冷杉的层叠枝，不是黑纸锥。
    const tiers = 30;
    const phase = random.range(0, 6.28);
    for (let i = 0; i < tiers; i += 1) {
      const u = i / tiers;
      const y = baseY - h * (0.08 + u * 0.9);
      const taper = Math.pow(1 - u, 0.78);
      const half = Math.max(0.8, w * 0.5 * taper * (0.86 + 0.18 * Math.sin(u * 21 + phase)));
      const droop = h * (0.012 + 0.012 * Math.pow(1 - u, 2));
      const notch = random.range(-0.01, 0.008) * h;

      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(x, y + h * 0.008);
        ctx.lineTo(x + side * half * 0.62, y - h * 0.006 + notch);
        ctx.lineTo(x + side * half, y + droop);
        ctx.lineTo(x + side * half * 0.72, y + droop * 1.5);
        ctx.lineTo(x, y + h * 0.002);
        ctx.closePath();
        ctx.fill();
      }

      // 枝梢毛边：每层向外拉几根细针
      ctx.strokeStyle = color;
      ctx.lineCap = 'round';
      for (let k = 0; k < 3; k += 1) {
        const side = k % 2 === 0 ? -1 : 1;
        const tipY = y + droop * random.range(0.5, 1.5);
        const len = half * random.range(0.08, 0.3);
        ctx.lineWidth = random.range(0.6, 1.8) * (1 - u * 0.45);
        ctx.beginPath();
        ctx.moveTo(x + side * half * 0.72, tipY);
        ctx.lineTo(x + side * (half + len), tipY + random.range(0.002, 0.01) * h);
        ctx.stroke();
      }
    }

    // 中心补一层窄芯，避免枝片缝隙过透
    ctx.globalAlpha *= 0.9;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.16, baseY - h * 0.1);
    ctx.lineTo(x, baseY - h * 0.98);
    ctx.lineTo(x + w * 0.16, baseY - h * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha /= 0.9;
  };

  const spacing = (width - margin * 2) / treeCount;
  for (let i = 0; i < treeCount; i += 1) {
    const x = margin + i * spacing + random.range(-spacing * 0.42, spacing * 0.42);
    const h = height * random.range(minHeight, maxHeight);
    // 真实云杉的高宽比约 4–7:1；之前按 2.5:1 画，远看就是巨大黑三角
    const w = h * random.range(0.07, 0.13);
    drawPine(x, height * random.range(0.96, 1.0), h, w);
  }

  // 关键性能修复：不要对每一笔枝片都套 blur 滤镜（230 棵树 × 30 层 × 多笔，
  // 软件 Canvas 会卡死数十秒）。先画清晰剪影，最后只做一次整体模糊。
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

function makePaperTexture(base, accent, seed = 1, pattern = 'dots') {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const random = makeRandom(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  // 纸张纤维：极细的横向纹理，不做成明显的雪花图案
  for (let i = 0; i < 2600; i += 1) {
    const x = random.range(0, size);
    const y = random.range(0, size);
    const len = random.range(1, 7);
    ctx.strokeStyle = random.next() < 0.5
      ? `rgba(255,255,255,${random.range(0.018, 0.055)})`
      : `rgba(0,0,0,${random.range(0.015, 0.045)})`;
    ctx.lineWidth = random.range(0.4, 1.1);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + random.range(-0.8, 0.8));
    ctx.stroke();
  }

  // 纸张本身的花纹：细条纹、雪晶或烫金点，远看是材质，近看才读出图案。
  if (pattern === 'stripes') {
    ctx.strokeStyle = 'rgba(232,196,132,0.42)';
    ctx.lineWidth = 5;
    for (let x = -size; x < size * 2; x += 34) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + size * 0.55, size);
      ctx.stroke();
    }
  } else if (pattern === 'snowflakes') {
    ctx.strokeStyle = 'rgba(226,190,122,0.5)';
    ctx.lineWidth = 2.6;
    const flakes = 22;
    for (let i = 0; i < flakes; i += 1) {
      const fx = random.range(16, size - 16);
      const fy = random.range(16, size - 16);
      const r = random.range(9, 16);
      for (let arm = 0; arm < 6; arm += 1) {
        const a = (arm / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + Math.cos(a) * r, fy + Math.sin(a) * r);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(fx + Math.cos(a) * r * 0.58, fy + Math.sin(a) * r * 0.58);
        ctx.lineTo(fx + Math.cos(a + 0.55) * r * 0.82, fy + Math.sin(a + 0.55) * r * 0.82);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(fx + Math.cos(a) * r * 0.58, fy + Math.sin(a) * r * 0.58);
        ctx.lineTo(fx + Math.cos(a - 0.55) * r * 0.82, fy + Math.sin(a - 0.55) * r * 0.82);
        ctx.stroke();
      }
    }
  } else if (pattern === 'dots') {
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.55;
    for (let gy = 0; gy < size + 32; gy += 32) {
      for (let gx = 0; gx < size + 32; gx += 32) {
        const ox = (Math.floor(gy / 32) % 2) * 16;
        ctx.beginPath();
        ctx.arc(gx + ox, gy + 16, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  // 稀疏烫金点，只在近看时出现
  if (accent) {
    ctx.fillStyle = accent;
    for (let i = 0; i < 34; i += 1) {
      const x = random.range(8, size - 8);
      const y = random.range(8, size - 8);
      const r = random.range(0.35, 0.9);
      ctx.globalAlpha = random.range(0.18, 0.42);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.anisotropy = 4;
  return texture;
}

function makeRibbonGrain() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#b8b8b8';
  ctx.fillRect(0, 0, 128, 128);
  const random = makeRandom(913);
  ctx.lineWidth = 1;
  for (let i = 0; i < 260; i += 1) {
    const y = random.range(0, 128);
    const light = Math.round(random.range(120, 225));
    ctx.strokeStyle = `rgba(${light},${light},${light},0.18)`;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y + random.range(-1.2, 1.2));
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 2);
  return texture;
}

function mergeParts(parts) {
  const normalized = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const merged = mergeGeometries(normalized, false);
  parts.forEach((part) => part.dispose());
  normalized.forEach((part) => {
    if (!parts.includes(part)) part.dispose();
  });
  return merged;
}

function makeBowGeometry(w, d, h, bowScale = 1, low = false) {
  const s = Math.max(0.55, Math.min(1.05, Math.min(w, d) * 0.85 * bowScale));
  const parts = [];

  // 缎带蝴蝶结不是圆管，而是有宽度、有折面的扁带。用带孔的椭圆挤出，
  // 得到真正能看懂的“环”，再叠加两层折面。
  for (const side of [-1, 1]) {
    const shape = new THREE.Shape();
    shape.absellipse(0, 0, 0.27 * s, 0.12 * s, 0, Math.PI * 2, false, 0);
    const hole = new THREE.Path();
    hole.absellipse(0, 0, 0.145 * s, 0.052 * s, 0, Math.PI * 2, true, 0);
    shape.holes.push(hole);
    const loop = new THREE.ExtrudeGeometry(shape, {
      depth: 0.036 * s,
      bevelEnabled: true,
      bevelSegments: low ? 1 : 2,
      steps: 1,
      bevelSize: 0.011 * s,
      bevelThickness: 0.011 * s,
      curveSegments: low ? 10 : 24,
    });
    loop.rotateZ(side * 0.44);
    loop.rotateY(side * -0.34);
    loop.rotateX(-0.18);
    loop.translate(side * 0.15 * s, h + 0.12 * s, 0.02 * s);
    parts.push(loop);

    const innerShape = new THREE.Shape();
    innerShape.absellipse(0, 0, 0.17 * s, 0.072 * s, 0, Math.PI * 2, false, 0);
    const innerHole = new THREE.Path();
    innerHole.absellipse(0, 0, 0.072 * s, 0.024 * s, 0, Math.PI * 2, true, 0);
    innerShape.holes.push(innerHole);
    const innerLoop = new THREE.ExtrudeGeometry(innerShape, {
      depth: 0.03 * s,
      bevelEnabled: true,
      bevelSegments: low ? 1 : 2,
      steps: 1,
      bevelSize: 0.009 * s,
      bevelThickness: 0.009 * s,
      curveSegments: low ? 8 : 20,
    });
    innerLoop.rotateZ(side * 0.78);
    innerLoop.rotateY(side * 0.14);
    innerLoop.rotateX(-0.26);
    innerLoop.translate(side * 0.08 * s, h + 0.145 * s, 0.072 * s);
    parts.push(innerLoop);
  }

  for (const side of [-1, 1]) {
    const tailShape = new THREE.Shape();
    tailShape.moveTo(-0.055 * s, 0);
    tailShape.lineTo(0.055 * s, 0);
    tailShape.lineTo(0.085 * s, -0.2 * s);
    tailShape.lineTo(0.05 * s, -0.4 * s);
    tailShape.lineTo(0.015 * s, -0.32 * s);
    tailShape.lineTo(0, -0.45 * s);
    tailShape.lineTo(-0.015 * s, -0.32 * s);
    tailShape.lineTo(-0.05 * s, -0.4 * s);
    tailShape.lineTo(-0.085 * s, -0.2 * s);
    tailShape.closePath();
    const tail = new THREE.ExtrudeGeometry(tailShape, {
      depth: 0.026 * s,
      bevelEnabled: true,
      bevelSegments: 1,
      steps: 1,
      bevelSize: 0.007 * s,
      bevelThickness: 0.007 * s,
      curveSegments: 8,
    });
    tail.rotateZ(side * 0.3);
    tail.rotateX(0.12);
    tail.translate(side * 0.06 * s, h - 0.02, 0.03);
    parts.push(tail);
  }

  const knot = new RoundedBoxGeometry(0.13 * s, 0.1 * s, 0.085 * s, low ? 2 : 3, 0.028 * s);
  knot.rotateY(0.2);
  knot.translate(0, h + 0.04 * s, 0.055 * s);
  parts.push(knot);

  return mergeParts(parts);
}

function makeGift({
  x,
  z,
  w,
  h,
  d,
  baseY = 0,
  rotation = 0,
  paper,
  ribbon,
  bowScale = 1,
  shadowTexture,
  low = false,
}) {
  const gift = new THREE.Group();
  gift.position.set(x, baseY, z);
  gift.rotation.y = rotation;

  // 盒身和盒盖分别建模，再按同一种纸材合并，保留接缝又不增加 draw call。
  const bodyParts = [];
  const bodyGeo = new RoundedBoxGeometry(w, h, d, low ? 2 : 4, Math.min(0.055, h * 0.12));
  bodyGeo.translate(0, h * 0.5, 0);
  bodyParts.push(bodyGeo);
  const lidH = Math.max(0.07, h * 0.17);
  const lidGeo = new RoundedBoxGeometry(w * 1.045, lidH, d * 1.045, low ? 2 : 3, Math.min(0.035, lidH * 0.28));
  lidGeo.translate(0, h - lidH * 0.5 + 0.004, 0);
  bodyParts.push(lidGeo);
  const bodyMesh = new THREE.Mesh(mergeParts(bodyParts), paper);
  gift.add(bodyMesh);

  // 横向和纵向缎带都是带厚度的软带，而不是贴图线。
  const ribbonParts = [];
  const bandH = new RoundedBoxGeometry(w * 1.015, h * 0.135, d * 1.015, low ? 1 : 2, 0.018);
  bandH.translate(0, h * 0.49, 0);
  ribbonParts.push(bandH);
  const bandV = new RoundedBoxGeometry(w * 0.14, h * 1.012, d * 1.015, low ? 1 : 2, 0.016);
  bandV.translate(0, h * 0.5, 0);
  ribbonParts.push(bandV);
  const topBand = new RoundedBoxGeometry(w * 1.02, 0.014, d * 0.14, low ? 1 : 2, 0.006);
  topBand.translate(0, h + 0.01, 0);
  ribbonParts.push(topBand);
  ribbonParts.push(makeBowGeometry(w, d, h, bowScale, low));
  const ribbonMesh = new THREE.Mesh(mergeParts(ribbonParts), ribbon);
  gift.add(ribbonMesh);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 2.05, d * 2.05),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.008;
  gift.add(shadow);

  gift.userData.size = { w, h, d };
  return gift;
}

function makeDriftAlpha() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.5);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.52, '#e8e8e8');
  g.addColorStop(0.82, '#5a5a5a');
  g.addColorStop(1, '#000000');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

function makeDriftGeometry(sx, sz, amp) {
  const geo = new THREE.PlaneGeometry(1, 1, 32, 24);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const r = Math.min(1, Math.hypot(x * 2, y * 2));
    const h = amp * Math.pow(1 - r * r, 2);
    pos.setZ(i, h);
  }
  geo.rotateX(-Math.PI / 2);
  geo.scale(sx, 1, sz);
  geo.computeVertexNormals();
  return geo;
}

export function createWinterScene({ sampleHeight = () => 0, low = false } = {}) {
  const group = new THREE.Group();
  group.name = 'winter-scenery';
  const shadowTexture = makeShadowTexture(256);
  const glowTexture = makeGlowTexture(128);

  // ---- 远景森林已迁移到 V5Environment 的照片树实例 ---------------------

  // 雾交给场景 FogExp2 与地面 shader，不再叠加矩形 Sprite；
  // 之前 12 张雾 Sprite 在实拍里会露出方形边缘。
  const mists = [];

  // ---- 窗光由 V5Environment 的真实木屋负责，不再保留悬浮光点 ----------

  // ---- 树根雪堆 ---------------------------------------------------------
  // 树不是插在平板上的：用几层压扁的雪堆盖住树干根部，形成真实的接触过渡。
  const driftAlpha = makeDriftAlpha();
  const moundMaterial = new THREE.MeshStandardMaterial({
    color: '#d8e3df',
    roughness: 0.93,
    metalness: 0,
    alphaMap: driftAlpha,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const moundSpecs = [
    { x: 0, z: 0, sx: 2.25, sz: 1.75, sy: 0.16 },
    { x: -0.55, z: 0.5, sx: 1.45, sz: 1.1, sy: 0.12 },
    { x: 0.7, z: -0.35, sx: 1.5, sz: 1.15, sy: 0.11 },
  ];
  // 树根周围只保留贴着树干的低矮雪台，前景不再放会露出边界的椭圆贴片。
  for (const spec of moundSpecs) {
    const mound = new THREE.Mesh(makeDriftGeometry(spec.sx, spec.sz, spec.sy), moundMaterial);
    mound.position.set(spec.x, sampleHeight(spec.x, spec.z) + 0.005, spec.z);
    mound.name = 'tree-snow-mound';
    group.add(mound);
  }

  // ---- 礼物 -------------------------------------------------------------
  const papers = {
    cranberry: new THREE.MeshPhysicalMaterial({
      map: makePaperTexture('#6e2230', '#d6ad69', 3, 'dots'),
      roughness: 0.62,
      metalness: 0,
      clearcoat: 0.06,
      clearcoatRoughness: 0.7,
      sheen: 0.35,
      sheenColor: new THREE.Color('#b86a70'),
      bumpMap: null,
      bumpScale: 0.012,
    }),
    cream: new THREE.MeshPhysicalMaterial({
      map: makePaperTexture('#cdbb9f', '#b48b4f', 7, 'stripes'),
      roughness: 0.7,
      metalness: 0,
      clearcoat: 0.03,
      sheen: 0.22,
      sheenColor: new THREE.Color('#efe3cd'),
      bumpScale: 0.014,
    }),
    pine: new THREE.MeshPhysicalMaterial({
      map: makePaperTexture('#1d3c31', '#c5a264', 13, 'snowflakes'),
      roughness: 0.6,
      metalness: 0,
      clearcoat: 0.05,
      sheen: 0.3,
      sheenColor: new THREE.Color('#6c9a7d'),
      bumpScale: 0.012,
    }),
    plum: new THREE.MeshPhysicalMaterial({
      map: makePaperTexture('#432d3e', '#c7a66a', 19, 'dots'),
      roughness: 0.58,
      metalness: 0,
      clearcoat: 0.05,
      sheen: 0.3,
      sheenColor: new THREE.Color('#9b7894'),
      bumpScale: 0.012,
    }),
  };
  for (const paper of Object.values(papers)) {
    paper.bumpMap = paper.map;
  }
  const goldRibbon = new THREE.MeshPhysicalMaterial({
    color: '#c9a25c',
    roughness: 0.42,
    metalness: 0.26,
    clearcoat: 0.16,
    clearcoatRoughness: 0.3,
    sheen: 0.6,
    sheenColor: new THREE.Color('#ffe2a4'),
  });
  const wineRibbon = new THREE.MeshPhysicalMaterial({
    color: '#7c2638',
    roughness: 0.38,
    metalness: 0.08,
    clearcoat: 0.2,
    sheen: 0.9,
    sheenColor: new THREE.Color('#d98c9a'),
  });
  for (const ribbon of [goldRibbon, wineRibbon]) ribbon.side = THREE.DoubleSide;
  const ivoryRibbon = new THREE.MeshPhysicalMaterial({
    color: '#d9c7a9',
    roughness: 0.42,
    metalness: 0.06,
    clearcoat: 0.16,
    sheen: 0.75,
    sheenColor: new THREE.Color('#fff4de'),
    side: THREE.DoubleSide,
  });

  const ribbonGrain = makeRibbonGrain();
  for (const ribbon of [goldRibbon, wineRibbon, ivoryRibbon]) {
    ribbon.roughnessMap = ribbonGrain;
    ribbon.bumpMap = ribbonGrain;
    ribbon.bumpScale = 0.004;
  }

  const gifts = new THREE.Group();
  gifts.name = 'presents';
  const giftSpecs = [
    { x: -3.72, z: 1.35, w: 1.06, h: 0.7, d: 0.88, rotation: 0.2, paper: papers.cranberry, ribbon: goldRibbon },
    { x: -3.58, z: 1.36, w: 0.58, h: 0.42, d: 0.52, rotation: -0.12, baseY: 0.7, paper: papers.cream, ribbon: wineRibbon },
    { x: -2.86, z: 2.05, w: 0.62, h: 0.5, d: 0.58, rotation: -0.38, paper: papers.pine, ribbon: ivoryRibbon },
    { x: -4.22, z: 0.78, w: 0.56, h: 0.46, d: 0.58, rotation: 0.48, paper: papers.cream, ribbon: goldRibbon },
    { x: 3.08, z: 1.6, w: 1.18, h: 0.82, d: 0.96, rotation: -0.14, paper: papers.pine, ribbon: goldRibbon },
    { x: 4.0, z: 0.82, w: 0.66, h: 0.54, d: 0.62, rotation: 0.36, paper: papers.cranberry, ribbon: ivoryRibbon },
    { x: 2.18, z: 2.35, w: 0.76, h: 0.58, d: 0.68, rotation: 0.1, paper: papers.cream, ribbon: wineRibbon },
    { x: 4.26, z: 1.75, w: 0.48, h: 0.42, d: 0.48, rotation: -0.24, paper: papers.plum, ribbon: goldRibbon },
  ];
  for (const spec of giftSpecs) {
    gifts.add(makeGift({
      ...spec,
      baseY: sampleHeight(spec.x, spec.z) + (spec.baseY || 0) - 0.012,
      shadowTexture,
      low,
    }));
  }
  // Boxes, lids and ribbon bands are static. Merge by paper/ribbon material
  // before the gift group is scaled for portrait, preserving that transform.
  mergeStaticByMaterial(gifts, { name: 'v8-gift-merged' });
  group.add(gifts);

  // ---- 地面接触阴影 -----------------------------------------------------
  const heroShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(9.4, 9.4),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
  );
  heroShadow.name = 'tree-contact-shadow';
  heroShadow.rotation.x = -Math.PI / 2;
  heroShadow.position.y = sampleHeight(0, 0) + 0.012;
  heroShadow.renderOrder = -1;
  group.add(heroShadow);

  const ownedGeometries = new Set();
  const ownedMaterials = new Set();
  const ownedTextures = new Set([shadowTexture, glowTexture, driftAlpha]);
  group.traverse((object) => {
    if (object.geometry) ownedGeometries.add(object.geometry);
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material) continue;
      ownedMaterials.add(material);
      if (material.map) ownedTextures.add(material.map);
    }
  });

  return {
    group,
    gifts,
    setViewport(width, height = 1) {
      const portrait = width < 780 && height > width * 1.2;
      gifts.scale.setScalar(portrait ? 0.86 : 1.06);
      gifts.position.set(portrait ? 0.1 : 0, 0, portrait ? 0.2 : 0);
      heroShadow.scale.setScalar(portrait ? 0.86 : 1);
    },
    update(dt, time) {
      for (const mist of mists) {
        mist.sprite.position.x = mist.baseX + Math.sin(time * 0.015 + mist.phase) * 0.9;
        mist.sprite.position.z = mist.baseZ + Math.cos(time * 0.012 + mist.phase) * 0.5;
        mist.sprite.material.opacity = mist.baseOpacity * (0.8 + 0.2 * Math.sin(time * 0.05 + mist.phase));
      }
    },
    dispose() {
      for (const geometry of ownedGeometries) geometry.dispose();
      for (const material of ownedMaterials) material.dispose();
      for (const texture of ownedTextures) texture.dispose();
    },
  };
}
