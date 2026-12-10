import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { makeGlowTexture, makeShadowTexture } from '../utils/textures.js';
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

function makePaperTexture(base, accent, seed = 1) {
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

function makeBow(material, scale = 1) {
  const group = new THREE.Group();

  // 压扁的缎带环：保留真实蝴蝶结的“孔”和折面，而不是实心花瓣。
  const loopGeo = new THREE.TorusGeometry(0.115, 0.019, 8, 28);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 2; i += 1) {
      const loop = new THREE.Mesh(loopGeo, material);
      const s = i === 0 ? 1.18 : 0.86;
      loop.scale.set(s * 1.22, s * 0.5, s * 0.34);
      loop.position.set(side * (0.085 + i * 0.036), 0.026 + i * 0.012, i === 0 ? 0.025 : -0.022);
      loop.rotation.z = side * (0.3 + i * 0.2);
      loop.rotation.y = side * (i === 0 ? -0.34 : 0.28);
      group.add(loop);
    }
  }

  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), material);
  knot.scale.set(1.2, 0.78, 0.72);
  group.add(knot);

  group.scale.setScalar(scale);
  return group;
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
}) {
  const gift = new THREE.Group();
  gift.position.set(x, baseY, z);
  gift.rotation.y = rotation;

  const bodyGeo = new RoundedBoxGeometry(w, h, d, 3, Math.min(0.07, h * 0.14));
  const body = new THREE.Mesh(bodyGeo, paper);
  body.position.y = h * 0.5;
  gift.add(body);

  // 独立盒盖：略大一圈、压在盒身上，给礼物一个真实的上下结构和接缝阴影。
  const lidH = Math.max(0.06, h * 0.16);
  const lidGeo = new RoundedBoxGeometry(w * 1.035, lidH, d * 1.035, 3, Math.min(0.05, lidH * 0.3));
  const lid = new THREE.Mesh(lidGeo, paper);
  lid.position.y = h - lidH * 0.5 + 0.006;
  gift.add(lid);

  // 缎带：横向与纵向两条带子，都是带圆角的薄板，贴在盒面上
  const bandH = new RoundedBoxGeometry(w * 1.018, h * 0.14, d * 1.018, 2, 0.012);
  const bandV = new RoundedBoxGeometry(w * 0.15, h * 1.014, d * 1.018, 2, 0.012);
  const bandA = new THREE.Mesh(bandH, ribbon);
  const bandB = new THREE.Mesh(bandV, ribbon);
  bandA.position.y = h * 0.5;
  bandB.position.y = h * 0.5;
  gift.add(bandA, bandB);

  const bow = makeBow(ribbon, Math.max(0.95, Math.min(w, d) * 1.5 * bowScale));
  bow.position.y = h + 0.018;
  gift.add(bow);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 2.1, d * 2.1),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.006;
  gift.add(shadow);

  gift.userData.size = { w, h, d };
  return gift;
}

export function createWinterScene() {
  const group = new THREE.Group();
  group.name = 'winter-scenery';
  const shadowTexture = makeShadowTexture(256);
  const glowTexture = makeGlowTexture(128);

  // ---- 远景森林树线 -----------------------------------------------------
  const bands = [
    {
      // 一条足够远、足够密的树线：远到不会露出重复的单棵轮廓，
      // 近处不再摆任何大圣诞树剪影，把层次交给雾、月光和空气透视。
      radius: 68,
      height: 10,
      count: 165,
      color: '#28474b',
      opacity: 0.24,
      y: 4.6,
      seed: 19,
      minHeight: 0.2,
      maxHeight: 0.54,
      blur: 1.15,
      order: -8,
    },
    {
      radius: 82,
      height: 12,
      count: 95,
      color: '#163236',
      opacity: 0.16,
      y: 4.4,
      seed: 71,
      minHeight: 0.2,
      maxHeight: 0.56,
      blur: 1.3,
      order: -9,
    },
  ];

  const forestTextures = [];
  for (const band of bands) {
    const texture = makeForestTexture({
      treeCount: band.count,
      color: band.color,
      seed: band.seed,
      minHeight: band.minHeight,
      maxHeight: band.maxHeight,
      blur: band.blur,
    });
    forestTextures.push(texture);
    const geometry = new THREE.CylinderGeometry(
      band.radius,
      band.radius,
      band.height,
      128,
      1,
      true,
    );
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: band.opacity,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      color: '#ffffff',
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `forest-band-${band.radius}`;
    mesh.position.y = band.y;
    mesh.renderOrder = band.order;
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  // 雾交给场景 FogExp2 与地面 shader，不再叠加矩形 Sprite；
  // 之前 12 张雾 Sprite 在实拍里会露出方形边缘。
  const mists = [];

  // ---- 远处的窗光，不建模木屋 ------------------------------------------
  const windowLights = [];
  for (const spec of [
    { x: 18, y: 1.3, z: -28, scale: 2.6, opacity: 0.3 },
    { x: -26, y: 1.0, z: 8, scale: 1.8, opacity: 0.16 },
  ]) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture,
        color: '#ffb46a',
        transparent: true,
        opacity: spec.opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
    );
    sprite.position.set(spec.x, spec.y, spec.z);
    sprite.scale.set(spec.scale, spec.scale, 1);
    group.add(sprite);
    windowLights.push(sprite);
  }

  // ---- 树根雪堆 ---------------------------------------------------------
  // 树不是插在平板上的：用几层压扁的雪堆盖住树干根部，形成真实的接触过渡。
  const moundMaterial = new THREE.MeshStandardMaterial({
    color: '#7b9698',
    roughness: 0.94,
    metalness: 0,
  });
  const moundSpecs = [
    { x: 0, z: 0, sx: 2.25, sz: 1.75, sy: 0.16 },
    { x: -0.55, z: 0.5, sx: 1.45, sz: 1.1, sy: 0.12 },
    { x: 0.7, z: -0.35, sx: 1.5, sz: 1.15, sy: 0.11 },
  ];
  for (const spec of moundSpecs) {
    const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), moundMaterial);
    mound.scale.set(spec.sx, spec.sy, spec.sz);
    mound.position.set(spec.x, 0.01, spec.z);
    mound.name = 'tree-snow-mound';
    group.add(mound);
  }

  // ---- 礼物 -------------------------------------------------------------
  const papers = {
    cranberry: new THREE.MeshPhysicalMaterial({
      map: makePaperTexture('#6e2230', '#d6ad69', 3),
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
      map: makePaperTexture('#cdbb9f', '#b48b4f', 7),
      roughness: 0.7,
      metalness: 0,
      clearcoat: 0.03,
      sheen: 0.22,
      sheenColor: new THREE.Color('#efe3cd'),
      bumpScale: 0.014,
    }),
    pine: new THREE.MeshPhysicalMaterial({
      map: makePaperTexture('#1d3c31', '#c5a264', 13),
      roughness: 0.6,
      metalness: 0,
      clearcoat: 0.05,
      sheen: 0.3,
      sheenColor: new THREE.Color('#6c9a7d'),
      bumpScale: 0.012,
    }),
    plum: new THREE.MeshPhysicalMaterial({
      map: makePaperTexture('#432d3e', '#c7a66a', 19),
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
    gifts.add(makeGift({ ...spec, shadowTexture }));
  }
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
  heroShadow.position.y = 0.008;
  heroShadow.renderOrder = -1;
  group.add(heroShadow);

  const ownedGeometries = new Set();
  const ownedMaterials = new Set();
  const ownedTextures = new Set([shadowTexture, glowTexture, ...forestTextures]);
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
      for (let i = 0; i < windowLights.length; i += 1) {
        windowLights[i].material.opacity = (i === 0 ? 0.26 : 0.13) + Math.sin(time * 0.7 + i * 2) * 0.025;
      }
    },
    dispose() {
      for (const geometry of ownedGeometries) geometry.dispose();
      for (const material of ownedMaterials) material.dispose();
      for (const texture of ownedTextures) texture.dispose();
    },
  };
}
