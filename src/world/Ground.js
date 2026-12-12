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

function createSnowPath(sampleHeight) {
  const points = [
    new THREE.Vector3(-11.6, 0, -17.4),
    new THREE.Vector3(-10.2, 0, -12.8),
    new THREE.Vector3(-8.2, 0, -7.4),
    new THREE.Vector3(-7.0, 0, -2.4),
    new THREE.Vector3(-6.4, 0, 2.6),
    new THREE.Vector3(-6.0, 0, 7.6),
  ];
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.35);
  const segments = 150;
  const halfWidth = 0.95;
  const positions = [];
  const uvs = [];
  const indices = [];
  let distance = 0;
  let prev = null;
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const p = curve.getPoint(t);
    if (prev) distance += p.distanceTo(prev);
    prev = p.clone();
    const tangent = curve.getTangent(t).setY(0).normalize();
    const side = new THREE.Vector3(-tangent.z, 0, tangent.x);
    for (const s of [-1, 1]) {
      const x = p.x + side.x * halfWidth * s;
      const z = p.z + side.z * halfWidth * s;
      positions.push(x, sampleHeight(x, z) + 0.014, z);
      uvs.push(s < 0 ? 0 : 1, distance / 3.4);
    }
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const texture = makeFootprintTexture();
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    color: '#c9d7d7',
    transparent: true,
    opacity: 0.7,
    roughness: 0.94,
    metalness: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'v5-snow-path';
  mesh.renderOrder = 2;
  return {
    mesh,
    dispose() {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}

function createSnowBanks(sampleHeight) {
  const taken = [
    [-14.8, 2.4, 2.6, 0.22, 1.5],
    [-16.6, -3.2, 2.1, 0.18, 1.3],
    [-13.6, 8.2, 3.0, 0.2, 1.7],
    [12.6, 3.4, 2.7, 0.18, 1.5],
    [15.8, -3.8, 2.3, 0.24, 1.4],
    [11.6, 9.0, 2.1, 0.16, 1.6],
    [-9.8, 12.0, 2.0, 0.14, 1.2],
    [9.6, 13.4, 2.3, 0.15, 1.3],
    [-3.2, 12.6, 1.6, 0.12, 1.0],
    [5.4, 11.0, 1.5, 0.12, 1.1],
  ];
  const geometry = new THREE.SphereGeometry(1, 14, 8);
  const vertex = geometry.attributes.position;
  for (let i = 0; i < vertex.count; i += 1) {
    const x = vertex.getX(i);
    const y = vertex.getY(i);
    const z = vertex.getZ(i);
    const n = 1 + 0.14 * Math.sin(x * 7.3 + z * 5.1) + 0.08 * Math.sin(z * 11.7 - x * 3.4);
    vertex.setXYZ(i, x * n, y * (1 + 0.05 * Math.sin(x * 9.1 + z * 6.7)), z * n);
  }
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({
    color: '#dfeae8',
    roughness: 0.93,
    metalness: 0,
    envMapIntensity: 0.18,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, taken.length);
  mesh.name = 'v5-snow-banks';
  const dummy = new THREE.Object3D();
  taken.forEach(([x, z, sx, sy, sz], i) => {
    dummy.position.set(x, sampleHeight(x, z) - sy * 0.42, z);
    dummy.rotation.set(0, i * 1.37, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.receiveShadow = true;
  return {
    mesh,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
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
  // 中景几处缓慢的雪包，给平铺的雪面一点高差和受光变化。
  const drifts = [
    [7.0, -6.0, 2.8, 0.18],
    [-9.0, -2.0, 3.2, 0.14],
    [10.0, 4.0, 2.4, 0.12],
    [-4.0, -10.0, 3.6, 0.11],
    [2.0, -18.0, 4.2, 0.09],
  ];
  for (const [dx, dz, dr, amp] of drifts) {
    const d2 = ((x - dx) * (x - dx) + (z - dz) * (z - dz)) / (dr * dr);
    h += amp * Math.exp(-d2);
  }
  // 树根周围只保留极浅的落脚面。过高、过于完美的圆丘会在灯下形成
  // 一块像舞台光斑的亮盘，破坏雪地的自然起伏。
  h += Math.exp(-Math.pow(r / 2.6, 2.0)) * 0.008;
  // 从树向木屋方向踩出一条很浅的雪径，视觉上引导到暖光。
  const pathX = -9.5 + Math.sin(z * 0.07) * 1.2;
  const path = Math.exp(-Math.pow((x - pathX) / 2.8, 2.0))
    * THREE.MathUtils.smoothstep(z, -27, -22)
    * (1 - THREE.MathUtils.smoothstep(z, 2, 6));
  h -= path * 0.07;
  return h;
}

export function createGround({ mobile = false } = {}) {
  const group = new THREE.Group();
  group.name = 'ground-v5';

  // A phone does not need 220 x 220 terrain quads. 120 keeps the visible
  // drifts and the flat tree-base clearing while cutting another ~17k
  // triangles from the light tier. The broad shapes come from vertex height,
  // not from the tessellation density.
  const segments = mobile ? 120 : 220;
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
    roughness: 0.84,
    metalness: 0,
    bumpMap: bump,
    bumpScale: 0.12,
    normalMap: normal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    envMapIntensity: 0.28,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'snow-terrain';
  mesh.receiveShadow = true;
  group.add(mesh);

  // 雪径叠加面在起伏地形上会被地面切成断续的暗线，改为只保留地形本身的浅凹。
  const path = createSnowPath(terrainHeight);

  const banks = createSnowBanks(terrainHeight);
  group.add(banks.mesh);

  const shadowTexture = makeShadowTexture(256);
  const shadowMaterial = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(10.8, 10.8), shadowMaterial);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = terrainHeight(0, 0) + 0.009;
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
      path.dispose();
      banks.dispose();
    },
  };
}
