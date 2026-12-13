import * as THREE from 'three';
import { makeShadowTexture } from '../utils/textures.js';
import { makeRandom } from '../utils/math.js';

/**
 * V5 雪地
 * ---------------------------------------------------------------------------
 * V4 是一块 62 米半径的圆形平面加片元颜色，没有起伏，也没有真实雪材质。
 * V5 换成位移网格：树周围压平，向外逐渐出现风吹雪脊和小雪堆；顶点色
 * 负责冷暖过渡，细颗粒凹凸负责近景的雪面质感。
 */

function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function smoothNoise(x, z) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi);
  const b = hash2(xi + 1, zi);
  const c = hash2(xi, zi + 1);
  const d = hash2(xi + 1, zi + 1);
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

function fbm(x, z) {
  return smoothNoise(x, z) * 0.55
    + smoothNoise(x * 2.02 + 4.2, z * 2.02 - 1.7) * 0.28
    + smoothNoise(x * 4.13 - 9.1, z * 4.13 + 6.4) * 0.17;
}

function makeSnowBump() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const random = makeRandom(8841);
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = x / size;
      const ny = y / size;
      const broad = fbm(nx * 5.0, ny * 5.0);
      const fine = hash2(x * 1.7, y * 1.9);
      const value = 126 + broad * 42 + (fine - 0.5) * 20;
      const i = (y * size + x) * 4;
      image.data[i] = value;
      image.data[i + 1] = value;
      image.data[i + 2] = value;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  // 少量较亮的雪粒，只在近处形成细小高光。
  for (let i = 0; i < 760; i += 1) {
    const x = random.range(0, size);
    const y = random.range(0, size);
    ctx.fillStyle = `rgba(255,255,255,${random.range(0.14, 0.34)})`;
    ctx.beginPath();
    ctx.arc(x, y, random.range(0.45, 1.0), 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 8);
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
}

function makeSnowColor() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = x / size;
      const ny = y / size;
      const broad = fbm(nx * 4.2 + 3.1, ny * 4.2 - 5.8);
      const fine = fbm(nx * 13.0 - 2.0, ny * 13.0 + 7.4);
      const shade = 214 + (broad - 0.5) * 34 + (fine - 0.5) * 18;
      const i = (y * size + x) * 4;
      image.data[i] = shade + 4;
      image.data[i + 1] = shade + 5;
      image.data[i + 2] = shade + 3;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(7, 7);
  return texture;
}

function makeSnowNormal() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  // 法线贴图必须首尾可循环；V5 早期用非周期 fbm 做差分，平铺接缝会在雪面上
  // 留下几道细黑线。这里改成格点可循环的值噪声，边界自然闭合，也不会出现
  // 规则的正弦条纹。
  const pnoise = (nx, ny, period) => {
    const x = nx * period;
    const y = ny * period;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const wrap = (value) => ((value % period) + period) % period;
    const h = (i, j) => hash2(wrap(i), wrap(j));
    const a = h(xi, yi);
    const b = h(xi + 1, yi);
    const c = h(xi, yi + 1);
    const d = h(xi + 1, yi + 1);
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
  };
  const sample = (x, y) => {
    const nx = x / size;
    const ny = y / size;
    return pnoise(nx, ny, 5) * 0.55
      + pnoise(nx, ny, 11) * 0.3
      + pnoise(nx, ny, 23) * 0.15;
  };
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * 3.2;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * 3.2;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      image.data[i] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      image.data[i + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      image.data[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(12, 12);
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
}

function makeFootprintTexture() {
  const width = 256;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // 踩实的雪径：中间略暗，两侧渐渐化开，避免出现一条硬边地毯。
  const grad = ctx.createLinearGradient(0, 0, width, 0);
  grad.addColorStop(0, 'rgba(126,150,156,0)');
  grad.addColorStop(0.24, 'rgba(126,150,156,0.15)');
  grad.addColorStop(0.5, 'rgba(110,137,144,0.24)');
  grad.addColorStop(0.76, 'rgba(126,150,156,0.15)');
  grad.addColorStop(1, 'rgba(126,150,156,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const boot = (x, y, rot, flip) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(flip, 1);
    // 压下去的鞋印：深色底 + 前掌 + 后跟，边缘留一圈被挤高的亮雪。
    ctx.fillStyle = 'rgba(62,83,92,0.32)';
    ctx.beginPath();
    ctx.ellipse(0, 7, 12, 19, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, -12, 10, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(238,247,247,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 5, 14, 21, 0, -1.15, 1.15);
    ctx.stroke();
    ctx.restore();
  };

  const steps = [
    [84, 72, -0.18, 1],
    [166, 148, 0.12, -1],
    [78, 248, -0.14, 1],
    [170, 330, 0.16, -1],
    [88, 426, -0.1, 1],
  ];
  for (const [x, y, rot, flip] of steps) boot(x, y, rot, flip);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function terrainHeight(x, z) {
  const r = Math.hypot(x, z);
  const clearing = THREE.MathUtils.smoothstep(r, 2.2, 10.5);
  const broad = fbm(x * 0.09 + 2.1, z * 0.09 - 4.3);
  const fine = fbm(x * 0.34 - 7.2, z * 0.34 + 3.8);
  let h = (broad - 0.42) * 0.62 + (fine - 0.5) * 0.14;
  h *= clearing;
  // 风吹出来的雪脊和细小起伏：只出现在树周围空地以外，不破坏礼物落脚面。
  const ridge = Math.sin(x * 0.72 + Math.sin(z * 0.22) * 2.1 + z * 0.34) * 0.5
    + Math.sin(x * 1.63 - z * 0.87 + 1.7) * 0.24;
  h += ridge * 0.11 * THREE.MathUtils.smoothstep(r, 3.2, 10.0);
  const grain = Math.sin(x * 2.7 + z * 1.9) * Math.sin(z * 2.3 - x * 0.8);
  h += grain * 0.028 * THREE.MathUtils.smoothstep(r, 3.0, 10.0);
  // 中景几处有体积的雪丘。V9.2 把原来半埋在雪里的球体实例全部并进高度场：
  // 雪丘和地面共用同一张网格、同一条法线、同一层材质，因此不再有接缝、
  // 悬浮边缘或从侧面看像一块白板的问题。位置避开树脚、木屋和石板路。
  const drifts = [
    [7.0, -6.0, 2.8, 0.2],
    [-9.0, -2.0, 3.2, 0.16],
    [10.0, 4.0, 2.4, 0.14],
    [-4.0, -10.0, 3.6, 0.13],
    [2.0, -18.0, 4.2, 0.11],
    [-16.4, -5.4, 3.6, 0.44],
    [13.2, -11.0, 3.1, 0.36],
    [7.8, 8.6, 2.8, 0.3],
    [-6.8, 10.2, 3.4, 0.32],
    [18.5, -21.0, 4.4, 0.5],
    [-22.0, -14.0, 4.0, 0.42],
    [11.0, -27.0, 5.0, 0.46],
  ];
  for (const [dx, dz, dr, amp] of drifts) {
    const d2 = ((x - dx) * (x - dx) + (z - dz) * (z - dz)) / (dr * dr);
    h += amp * Math.exp(-d2);
  }
  // 木屋墙根的积雪也并进高度场：沿木屋外轮廓生成一圈 0.16 m 高的贴墙雪埂，
  // 雪埂与地面共用同一张网格，不再是一颗颗半埋的球。这样无论从哪个角度看，
  // 墙根都只是地面自然堆高，不会出现白色椭圆片或硬边。
  {
    const dx = Math.abs(x + 12.4) - 3.15;
    const dz = Math.abs(z + 18.2) - 2.05;
    const outside = Math.max(dx, dz);
    const band = THREE.MathUtils.smoothstep(outside, -0.35, -0.02)
      * (1 - THREE.MathUtils.smoothstep(outside, 0.05, 1.25));
    h += band * 0.16;
  }
  // 树根周围只保留极浅的落脚面。过高、过于完美的圆丘会在灯下形成
  // 一块像舞台光斑的亮盘，破坏雪地的自然起伏。
  h += Math.exp(-Math.pow(r / 2.6, 2.0)) * 0.008;
  // 从树脚向木屋门前踩出的浅雪径。V9.2 让它沿石板路的走向微微弯曲，
  // 石板正好落在这一道被踩低的雪槽里，而不是浮在雪面上。
  const pathU = THREE.MathUtils.clamp((-z - 3.2) / 11.8, 0, 1);
  const pathX = -2.2 - pathU * 9.3 + Math.sin(pathU * Math.PI) * 0.35;
  const path = Math.exp(-Math.pow((x - pathX) / 1.75, 2.0))
    * THREE.MathUtils.smoothstep(-z, 2.4, 3.8)
    * (1 - THREE.MathUtils.smoothstep(-z, 15.0, 17.2));
  h -= path * 0.055;
  return h;
}

export function createGround({ mobile = false } = {}) {
  const group = new THREE.Group();
  group.name = 'ground-v5';

  // A phone does not need 220 x 220 terrain quads. 120 keeps the visible
  // drifts and the flat tree-base clearing while cutting another ~17k
  // triangles from the light tier. The broad shapes come from vertex height,
  // not from the tessellation density.
  const segments = mobile ? 96 : 220;
  const geometry = new THREE.PlaneGeometry(150, 150, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  const colors = new Float32Array(positions.count * 3);
  const snowBase = new THREE.Color('#dfe9e4');
  const snowWarm = new THREE.Color('#efe7d6');
  const snowCool = new THREE.Color('#9bb2b8');

  for (let i = 0; i < positions.count; i += 1) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const y = terrainHeight(x, z);
    positions.setY(i, y);
    // 树周围不能出现“舞台光斑”。V7 用径向增亮把树脚照亮，在暖色后期下
    // 变成一块边界明显的亮盘；V8 改为几乎均匀的雪色，只保留很低频的
    // 风向明暗差，真正落在雪上的暖光交给树灯和木屋窗光。
    const light = 0.585 + (fbm(x * 0.3, z * 0.3) - 0.5) * 0.09;
    const color = snowCool.clone().lerp(snowBase, THREE.MathUtils.clamp(light, 0, 1));
    color.lerp(snowWarm, 0.018);
    // 低洼处的冷蓝阴影，让雪面有厚度。
    if (y < -0.02) color.lerp(snowCool, Math.min(0.24, Math.abs(y) * 0.7));
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  const bump = makeSnowBump();
  const normal = makeSnowNormal();
  const colorMap = makeSnowColor();
  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: colorMap,
    vertexColors: true,
    roughness: 0.9,
    metalness: 0,
    bumpMap: bump,
    bumpScale: 0.055,
    normalMap: normal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    envMapIntensity: 0.24,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'snow-terrain';
  mesh.receiveShadow = true;
  group.add(mesh);

  // V9.2：雪堆必须长在地形里，而不是半埋的球体或悬空的白色平面。
  // 所有起伏都在 terrainHeight 中完成，地面本身就是唯一一层雪，
  // 因此从任何角度看都不会再出现“白板”“贴片”“浮空雪块”。
  const shadowTexture = makeShadowTexture(256);
  const shadowMaterial = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });
  // 接触阴影也贴合地形，避免平面在雪脊上被切成硬边三角形。
  const shadowGeometry = new THREE.PlaneGeometry(11.4, 11.4, 18, 18);
  shadowGeometry.rotateX(-Math.PI / 2);
  const shadowPos = shadowGeometry.attributes.position;
  for (let i = 0; i < shadowPos.count; i += 1) {
    shadowPos.setY(i, terrainHeight(shadowPos.getX(i), shadowPos.getZ(i)) + 0.012);
  }
  shadowGeometry.computeVertexNormals();
  const shadowPlane = new THREE.Mesh(shadowGeometry, shadowMaterial);
  shadowPlane.renderOrder = 1;
  group.add(shadowPlane);

  return {
    group,
    mesh,
    sampleHeight: terrainHeight,
    dispose() {
      geometry.dispose();
      material.dispose();
      bump.dispose();
      normal.dispose();
      colorMap.dispose();
      shadowTexture.dispose();
      shadowMaterial.dispose();
      shadowGeometry.dispose();
    },
  };
}
