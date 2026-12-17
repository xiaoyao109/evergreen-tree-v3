import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { config } from '../config.js';
import { clamp, damp, lerp, smoothstep } from '../utils/math.js';
import { makeGlowTexture, makePhotoBackTexture } from '../utils/textures.js';
import { buildRibbonLayout, aspectBucket, presetFor, ribbonPathPoint } from './ribbonLayout.js';
import { TREE } from './treeShape.js';

const photoVertex = /* glsl */ `
  varying vec2 vUv;
  varying float vFacing;

  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vec3 n = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
    vec3 toCamera = normalize(cameraPosition - world.xyz);
    vFacing = dot(n, toCamera);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const photoFragment = /* glsl */ `
  precision highp float;
  uniform sampler2D uPhoto;
  uniform float uOpacity;
  uniform float uFocus;
  uniform float uTime;
  uniform float uImageAspect;
  uniform float uSlotAspect;
  varying vec2 vUv;
  varying float vFacing;

  vec2 coverUv(vec2 uv) {
    float imageA = max(0.2, uImageAspect);
    float slotA = max(0.2, uSlotAspect);
    if (imageA > slotA) {
      float k = slotA / imageA;
      uv.x = 0.5 + (uv.x - 0.5) * k;
    } else {
      float k = imageA / slotA;
      uv.y = 0.5 + (uv.y - 0.5) * k;
    }
    return uv;
  }

  void main() {
    vec2 uv = coverUv(vUv);
    // 背面不采样照片，压成深色纸背，避免镜像穿帮
    vec3 color = texture2D(uPhoto, uv).rgb;
    float facing = smoothstep(-0.06, 0.16, vFacing);
    vec3 paper = vec3(0.035, 0.075, 0.062);
    color = mix(paper, color, facing);

    // 极轻的暖色调和暗角，让生成照片和场景的色温一致
    color *= vec3(1.035, 0.995, 0.94);
    vec2 d = vUv - 0.5;
    float vignette = 1.0 - dot(d, d) * (0.26 - uFocus * 0.16);
    color *= vignette;
    color *= 0.9 + 0.1 * smoothstep(0.0, 0.35, vUv.y);

    gl_FragColor = vec4(color, uOpacity);
  }
`;

const bandVertex = /* glsl */ `
  uniform float uProgress;
  uniform float uReveal;
  uniform float uTime;
  attribute float aT;
  varying vec2 vUv;
  varying float vRipple;
  varying vec3 vNormalW;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    float d = aT - uProgress;
    vRipple = exp(-(d * d) / 0.0016) * uReveal;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const bandFragment = /* glsl */ `
  precision highp float;
  uniform vec3 uWine;
  uniform vec3 uWineDeep;
  uniform vec3 uGold;
  uniform float uOpacity;
  uniform float uReveal;
  uniform float uMagic;
  uniform float uTime;
  varying vec2 vUv;
  varying float vRipple;
  varying vec3 vNormalW;
  varying vec3 vViewDir;

  void main() {
    float edge = smoothstep(0.34, 0.5, abs(vUv.y - 0.5));
    float facing = clamp(dot(normalize(vNormalW), normalize(vViewDir)), 0.0, 1.0);
    vec3 velvet = mix(uWineDeep, uWine, 0.32 + 0.68 * facing);
    // 斜向织纹，避免丝带是一块纯色塑料
    float weave = 0.94 + 0.06 * sin((vUv.x * 240.0 + vUv.y * 26.0));
    velvet *= weave;
    vec3 color = mix(velvet, uGold, edge * 0.62);
    color += uGold * vRipple * 0.55;
    // 照片显形前，丝带先是魔法金光；第一张照片清晰后，再慢慢回到酒红绒布。
    color = mix(color, uGold * (0.52 + 0.2 * facing), uMagic * 0.9);
    float alpha = uOpacity * (1.0 - smoothstep(0.46, 0.5, abs(vUv.y - 0.5)) * 0.1);
    gl_FragColor = vec4(color, alpha * 0.86);
  }
`;

function makeBandGeometry(layout) {
  const samples = 620;
  const positions = [];
  const uvs = [];
  const normals = [];
  const ts = [];
  const indices = [];

  for (let i = 0; i < samples; i += 1) {
    const t = 0.1 + (i / (samples - 1)) * 0.8;
    const point = ribbonPathPoint(layout, t);
    const next = ribbonPathPoint(layout, Math.min(0.905, t + 0.004));
    const tangent = new THREE.Vector3(next.x - point.x, next.y - point.y, next.z - point.z).normalize();
    const outward = new THREE.Vector3(Math.sin(point.angle), 0, Math.cos(point.angle));

    const tail = t > 0.86 ? Math.max(0.08, 1 - (t - 0.86) / 0.045) : 1;
    const width = (0.24 + 0.05 * Math.sin(t * Math.PI) + (t < 0.14 ? (0.14 - t) * 3.2 : 0)) * tail;
    for (const sign of [-1, 1]) {
      const p = new THREE.Vector3(
        point.x - outward.x * 0.012,
        point.y + sign * width * 0.5,
        point.z - outward.z * 0.012,
      );
      positions.push(p.x, p.y, p.z);
      normals.push(outward.x, 0.25, outward.z);
      uvs.push(i / (samples - 1), sign < 0 ? 0 : 1);
      ts.push(t);
    }

    if (i > 0) {
      const a = (i - 1) * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aT', new THREE.Float32BufferAttribute(ts, 1));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

// V9.3 相纸：一张有纤维、有极轻压痕、在夜色里仍然读成暖象牙的相纸。
// 不是白色 UI 框，也不是会随树影变绿的塑料边。
let photoPaperTexture = null;
function getPhotoPaperTexture() {
  if (photoPaperTexture) return photoPaperTexture;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#efe1c9';
  ctx.fillRect(0, 0, size, size);
  let seed = 9173;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  // 长纤维：非常低对比度，只在近景读得出来。
  for (let i = 0; i < 900; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 4 + rand() * 28;
    ctx.strokeStyle = rand() > 0.45
      ? `rgba(255,252,243,${0.02 + rand() * 0.05})`
      : `rgba(118,92,60,${0.015 + rand() * 0.035})`;
    ctx.lineWidth = 0.5 + rand() * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (rand() - 0.5) * 4);
    ctx.stroke();
  }
  // 细小的纸浆颗粒与两道几乎看不见的压痕。
  for (let i = 0; i < 2200; i += 1) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(90,68,42,0.025)';
    ctx.fillRect(rand() * size, rand() * size, 1, 1);
  }
  const fold = ctx.createLinearGradient(0, size * 0.42, 0, size * 0.58);
  fold.addColorStop(0, 'rgba(255,255,255,0)');
  fold.addColorStop(0.48, 'rgba(112,87,55,0.05)');
  fold.addColorStop(0.52, 'rgba(255,252,244,0.10)');
  fold.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = fold;
  ctx.fillRect(0, size * 0.42, size, size * 0.16);
  photoPaperTexture = new THREE.CanvasTexture(canvas);
  photoPaperTexture.colorSpace = THREE.SRGBColorSpace;
  photoPaperTexture.anisotropy = 4;
  return photoPaperTexture;
}

// V9.2 照片框：从“厚白 UI 边框”改成一张真正的暖象牙相纸。
// 边框收窄到 4–7%，底部留白略大，接近拍立得/冲印相纸的比例；
// 厚度降到 14 mm，倒角只有 5 mm，侧面不再是一块厚重的白色积木。
function makeFrameGeometry(width, height) {
  const left = 0.034;
  const right = 0.034;
  const top = 0.038;
  const bottom = 0.062;
  const radius = 0.024;
  const x = -width / 2;
  const y = -height / 2;
  const innerX = x + left;
  const innerY = y + bottom;
  const innerW = width - left - right;
  const innerH = height - top - bottom;

  const shape = new THREE.Shape();
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);

  const hole = new THREE.Path();
  const ir = 0.012;
  hole.moveTo(innerX + ir, innerY);
  hole.lineTo(innerX + innerW - ir, innerY);
  hole.quadraticCurveTo(innerX + innerW, innerY, innerX + innerW, innerY + ir);
  hole.lineTo(innerX + innerW, innerY + innerH - ir);
  hole.quadraticCurveTo(innerX + innerW, innerY + innerH, innerX + innerW - ir, innerY + innerH);
  hole.lineTo(innerX + ir, innerY + innerH);
  hole.quadraticCurveTo(innerX, innerY + innerH, innerX, innerY + innerH - ir);
  hole.lineTo(innerX, innerY + ir);
  hole.quadraticCurveTo(innerX, innerY, innerX + ir, innerY);
  shape.holes.push(hole);

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.004,
    bevelThickness: 0.004,
    curveSegments: 3,
  });
  geometry.translate(0, 0, -0.007);
  return geometry;
}

// 顶部的小黄铜夹：照片不是“贴”在树上，而是被一枚旧铜夹夹在丝带上。
function makeClipGeometry() {
  const bar = new THREE.BoxGeometry(0.145, 0.026, 0.014);
  bar.translate(0, 0.012, 0);
  const left = new THREE.BoxGeometry(0.012, 0.082, 0.014);
  left.translate(-0.062, -0.026, 0);
  const right = new THREE.BoxGeometry(0.012, 0.082, 0.014);
  right.translate(0.062, -0.026, 0);
  const merged = mergeGeometries([bar, left, right], false);
  bar.dispose();
  left.dispose();
  right.dispose();
  return merged;
}

/**
 * 丝带：始终挂在树上；照片本身默认隐藏，由点星后的 reveal 序列逐张出现。
 */
export function createRibbon(photos, options = {}) {
  const aspects = photos.map((photo) => photo.aspect ?? 0.8);
  let layout = buildRibbonLayout({
    count: photos.length,
    aspects,
    preset: options.preset ?? 'desktop',
  });

  const group = new THREE.Group();
  group.name = 'ribbon';
  const items = [];
  const frameGeometries = new Map();
  let clipGeometry = null;
  let clipMaterial = null;
  const photoTextures = [];
  const backTextures = [];
  const bandGeometry = makeBandGeometry(layout);

  const bandUniforms = {
    uProgress: { value: -1 },
    uReveal: { value: 0 },
    uOpacity: { value: 0 },
    uWine: { value: new THREE.Color('#511722') },
    uWineDeep: { value: new THREE.Color('#1d060b') },
    uGold: { value: new THREE.Color('#c9a45c') },
    uMagic: { value: 0 },
    uTime: { value: 0 },
  };

  const bandMaterial = new THREE.ShaderMaterial({
    uniforms: bandUniforms,
    vertexShader: bandVertex,
    fragmentShader: bandFragment,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const band = new THREE.Mesh(bandGeometry, bandMaterial);
  band.name = 'ribbon-band';
  band.renderOrder = 0;
  group.add(band);

  const glowTexture = makeGlowTexture(128);
  const loader = new THREE.TextureLoader();

  const getFrameGeometry = (width, height) => {
    const key = `${aspectBucket(width / height)}:${width.toFixed(2)}:${height.toFixed(2)}`;
    if (!frameGeometries.has(key)) {
      frameGeometries.set(key, makeFrameGeometry(width, height));
    }
    return frameGeometries.get(key);
  };

  photos.forEach((photo, index) => {
    const slot = layout.items[index];
    const itemGroup = new THREE.Group();
    itemGroup.name = `photo-${index}`;
    itemGroup.position.set(slot.position.x, slot.position.y, slot.position.z);

    const frameGeometry = getFrameGeometry(slot.width, slot.height);
    // 相纸不靠树上的暖光“打亮”：它在夜里也应该保持暖象牙，而不是被
    // 针叶的绿色环境光染成灰绿。因此使用无光照的纸纹材质，阴影交给
    // 下面那层窄纸衬和丝带本身的遮挡。
    const frameMaterial = new THREE.MeshBasicMaterial({
      map: getPhotoPaperTexture(),
      color: '#fff8eb',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: true,
    });
    const frame = new THREE.Mesh(frameGeometry, frameMaterial);
    frame.renderOrder = 3;
    frame.name = 'frame';

    const photoWidth = slot.width - 0.068;
    const photoHeight = slot.height - 0.100;

    // 照片下面只留一层极窄的暖纸衬，负责照片边缘的接触阴影，
    // 不再是一整块奶油色卡纸——厚白边正是 V9.1 最突兀的地方。
    const matMaterial = new THREE.MeshStandardMaterial({
      color: '#dfcfb3',
      roughness: 0.9,
      metalness: 0.01,
      emissive: '#2b2318',
      emissiveIntensity: 0.04,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const mat = new THREE.Mesh(
      new THREE.PlaneGeometry(slot.width - 0.048, slot.height - 0.076),
      matMaterial,
    );
    mat.position.z = 0.012;
    mat.renderOrder = 2;
    mat.name = 'photo-mat';

    const photoMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uPhoto: { value: null },
        uOpacity: { value: 0 },
        uFocus: { value: 0 },
        uTime: { value: 0 },
        uImageAspect: { value: slot.aspect },
        uSlotAspect: { value: slot.width / slot.height },
      },
      vertexShader: photoVertex,
      fragmentShader: photoFragment,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const photoMesh = new THREE.Mesh(new THREE.PlaneGeometry(photoWidth, photoHeight), photoMaterial);
    photoMesh.position.z = 0.024;
    // 丝带与相纸都是透明材质；不写深度时，背后的带体会被排到后面绘制、
    // 从照片正面透出来。用显式绘制顺序保证相纸永远盖住带体。
    photoMesh.renderOrder = 4;
    photoMesh.name = 'photo-surface';

    const backMaterial = new THREE.MeshStandardMaterial({
      map: makePhotoBackTexture(index, photos.length, 256),
      roughness: 0.86,
      metalness: 0.05,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    backTextures.push(backMaterial.map);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(photoWidth, photoHeight), backMaterial);
    back.position.z = -0.026;
    back.rotation.y = Math.PI;
    back.name = 'photo-back';

    const glowMaterial = new THREE.SpriteMaterial({
      map: glowTexture,
      color: '#ffbf76',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glow = new THREE.Sprite(glowMaterial);
    glow.scale.set(slot.width * 2.5, slot.height * 2.1, 1);
    glow.position.z = -0.06;

    const hit = new THREE.Mesh(
      new THREE.PlaneGeometry(slot.width * 1.12, slot.height * 1.1),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hit.position.z = 0.04;
    hit.name = 'hit';
    hit.userData.index = index;

    // 黄铜小夹：夹在照片上缘，一半在前一半在后，像真的被夹在丝带上。
    // 12 张照片共用同一个几何与材质，只多 12 个很小的 draw call。
    if (!clipGeometry) clipGeometry = makeClipGeometry();
    if (!clipMaterial) {
      clipMaterial = new THREE.MeshStandardMaterial({
        color: '#c69a5b',
        roughness: 0.32,
        metalness: 0.8,
        envMapIntensity: 0.5,
        emissive: '#6f4c22',
        emissiveIntensity: 0.22,
        transparent: true,
        opacity: 0,
      });
    }
    const clip = new THREE.Mesh(clipGeometry, clipMaterial);
    clip.position.set(0, slot.height / 2 - 0.018, 0.018);
    clip.renderOrder = 5;
    clip.name = 'photo-clip';
    clip.rotation.z = ((index % 3) - 1) * 0.03;

    itemGroup.add(glow, frame, mat, photoMesh, back, hit, clip);
    group.add(itemGroup);

    const item = {
      index,
      group: itemGroup,
      frame,
      mat,
      photo: photoMesh,
      back,
      glow,
      hit,
      clip,
      layout: slot,
      width: slot.width,
      height: slot.height,
      reveal: 0,
      revealTarget: 0,
      opacity: 0,
      frontFactor: 1,
      basePosition: new THREE.Vector3(slot.position.x, slot.position.y, slot.position.z),
      baseScale: 1,
      focusAmount: 0,
      hoverAmount: 0,
      haloMix: 0,
      haloPosition: new THREE.Vector3(),
      haloOutward: new THREE.Vector3(slot.outward.x, 0, slot.outward.z),
      outward: new THREE.Vector3(slot.outward.x, 0, slot.outward.z),
      loaded: false,
      failed: false,
      hasFull: Boolean(photo.thumb),
      fullRequested: false,
      fullLoaded: false,
      photoSrc: photo.src,
      photoData: photo,
    };

    // 星环（可选实验）位置：围绕树冠的扁椭圆
    const haloRadius = options.preset === 'compact' ? 3.0 : 4.05;
    const haloAngle = (index / photos.length) * Math.PI * 2 + 0.25;
    item.haloPosition.set(
      Math.sin(haloAngle) * haloRadius,
      TREE.baseY + TREE.height * 0.56 + Math.sin(index * 1.7) * 0.12,
      Math.cos(haloAngle) * haloRadius * 0.62,
    );
    item.haloOutward.set(Math.sin(haloAngle), 0, Math.cos(haloAngle));

    const onPhotoLoaded = (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = options.anisotropy ?? 8;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      photoTextures.push(texture);
      photoMaterial.uniforms.uPhoto.value = texture;
      photoMaterial.uniforms.uImageAspect.value =
        texture.image?.width && texture.image?.height
          ? texture.image.width / texture.image.height
          : slot.aspect;
      photoMaterial.needsUpdate = true;
      item.loaded = true;
      options.onPhotoReady?.(index);
    };
    const onPhotoFailed = (error) => {
      item.failed = true;
      options.onPhotoError?.(index, error);
    };
    const primary = photo.thumb || photo.src;
    loader.load(
      primary,
      onPhotoLoaded,
      undefined,
      (error) => {
        // 缩略图失败时退回原图；原图也失败才把相框标记为失败，避免整条丝带卡住。
        if (photo.src && photo.src !== primary) {
          loader.load(photo.src, onPhotoLoaded, undefined, onPhotoFailed);
        } else {
          onPhotoFailed(error);
        }
      },
    );

    items.push(item);
  });

  const state = {
    preset: layout.preset,
    revealed: false,
    revealing: false,
    revealClock: 0,
    revealDelay: 0,
    collapsing: false,
    collapseClock: 0,
    visibleCount: 0,
    focusIndex: -1,
    orbit: 0,
    haloMode: false,
    haloAmount: 0,
    haloMixTarget: 0,
    hoverIndex: -1,
  };

  const scratch = new THREE.Vector3();
  const scratchFacing = new THREE.Vector3();
  const cameraDirection = new THREE.Vector3();
  const fullQueue = [];
  let fullTimer = 0;
  let viewportWidth = 1;
  let viewportHeight = 1;
  const ndcCenter = new THREE.Vector3();
  const ndcEdge = new THREE.Vector3();
  const cameraRight = new THREE.Vector3();

  function loadFull(item) {
    if (!item || !item.hasFull || item.fullRequested || item.failed) return;
    item.fullRequested = true;
    const applyTexture = (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = options.anisotropy ?? 8;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      photoTextures.push(texture);
      item.photo.material.uniforms.uPhoto.value = texture;
      item.photo.material.uniforms.uImageAspect.value =
        texture.image?.width && texture.image?.height
          ? texture.image.width / texture.image.height
          : item.layout.aspect;
      item.photo.material.needsUpdate = true;
      item.fullLoaded = true;
      options.onFullPhotoReady?.(item.index);
    };
    const fail = () => {
      // 原图失败时保留缩略图，不把照片孔洞留给用户
      item.fullRequested = false;
    };
    if (typeof item.photoData?.loadFull === 'function' && !item.photoSrc) {
      // 私密照片：原图加密存储，需要高清纹理时再下载并解密。
      item.photoData.loadFull()
        .then((url) => {
          if (!url || item.failed) {
            fail();
            return;
          }
          loader.load(url, applyTexture, undefined, fail);
        })
        .catch(fail);
      return;
    }
    loader.load(item.photoSrc, applyTexture, undefined, fail);
  }

  function applyTransform(item, dt, camera) {
    const targetPos = scratch;
    if (state.haloAmount > 0.001) {
      targetPos.copy(item.basePosition).lerp(item.haloPosition, state.haloAmount);
    } else {
      targetPos.copy(item.basePosition);
    }

    const reveal = item.reveal;
    const focus = item.focusAmount;
    const outward = item.outward;

    // 焦点只放大卡片，不再把卡片沿法线往前推：
    // 相机会围绕卡片原位重新构图，卡片移动会让对焦目标偏移、竖屏被裁切。
    // 焦点时把照片沿丝带外向轻推 1.6m：相机同步后退同样的距离，
    // 构图大小不变，但照片离开树冠轮廓，不会被近处枝叶切掉半边。
    item.group.position.copy(targetPos);

    const scale = (0.58 + 0.42 * reveal) * (1 + focus * 0.24) * item.baseScale;
    item.group.scale.setScalar(Math.max(0.001, scale));

    // 朝向：以丝带外向法线为主，向相机方向混合 70%。这样卡片既读得清，
    // 又真正挂在三维螺旋上，而不是一排永远正对镜头的贴纸。
    const facingPoint = scratchFacing
      .copy(targetPos)
      .addScaledVector(outward, 0.32)
      .lerp(camera.position, 0.86);
    item.group.lookAt(facingPoint);
    item.group.rotateZ(item.layout.roll * (1 - focus * 0.85) * (1 - state.haloAmount * 0.6));
    // 朝向确定后再沿卡片自身法线前移 6 cm：无论照片在树的哪一侧，
    // 丝带都从相纸背后经过，不会从照片正面穿出来。
    item.group.translateZ(0.06);

    const facing = item.outward
      .dot(cameraDirection.copy(camera.position).sub(targetPos).normalize());
    const front = smoothstep(-0.42, 0.12, facing);
    const haloFront = state.haloAmount > 0.01
      ? smoothstep(-0.3, 0.2, item.haloOutward.dot(cameraDirection))
      : 1;
    item.frontFactor = lerp(front, haloFront, state.haloAmount);

    // 背面不再做成半透明幽灵：提高不透明度，侧后方直接整张隐藏，避免透视相框。
    const baseAlpha = reveal * (0.72 + 0.28 * item.frontFactor);
    const focusDim = state.focusIndex === -1 || state.focusIndex === item.index
      ? 1
      : 1 - focus * 0.92;
    const isFocused = state.focusIndex === item.index;
    // 焦点照片可能来自树的背面：此时丝带外向法线与相机方向相反，
    // 不能再套用“正面才显示”的规则，否则会进入一个空镜头的焦点模式。
    item.opacity = isFocused ? 1 : baseAlpha * focusDim * (1 - state.haloAmount * 0.1);

    item.frame.material.opacity = Math.min(1, item.opacity * 1.32);
    item.mat.material.opacity = Math.min(1, item.opacity * 1.0);
    item.clip.material.opacity = Math.min(1, item.opacity * 1.2);
    const photoReveal = smoothstep(0.06, 0.72, reveal);
    item.photo.material.uniforms.uOpacity.value = item.opacity * photoReveal;
    item.photo.material.uniforms.uFocus.value = focus;
    item.back.material.opacity = item.opacity * photoReveal;
    // 金色轮廓先于照片出现，照片清晰后再把轮廓收回到普通木框。
    item.frame.material.emissiveIntensity = 0.05 + (1 - photoReveal) * 0.34 + focus * 0.08;
    item.glow.material.opacity = item.opacity * (0.1 + focus * 0.24) + reveal * (1 - reveal) * 0.55;

    // 背面卡片完全隐藏：宁可让用户转动镜头，也不留下半透明幽灵相框。
    item.group.visible = isFocused || (item.reveal > 0.006 && item.opacity > 0.004 && item.frontFactor > 0.38);
  }

  function cullCompactOverlaps(camera) {
    if (state.preset !== 'compact' || state.focusIndex !== -1 || state.haloMode) return;
    const width = Math.max(1, viewportWidth);
    const height = Math.max(1, viewportHeight);
    cameraRight.setFromMatrixColumn(camera.matrixWorld, 0);
    const accepted = [];
    const candidates = items
      .filter((item) => item.group.visible && item.frontFactor > 0.32)
      .sort((a, b) => b.frontFactor - a.frontFactor);
    for (const item of candidates) {
      item.group.getWorldPosition(ndcCenter);
      ndcCenter.project(camera);
      item.group.getWorldPosition(ndcEdge);
      ndcEdge.addScaledVector(cameraRight, item.width * 0.5).project(camera);
      const radius = Math.hypot(
        (ndcEdge.x - ndcCenter.x) * width * 0.5,
        (ndcEdge.y - ndcCenter.y) * height * 0.5,
      );
      const cx = (ndcCenter.x * 0.5 + 0.5) * width;
      const cy = (-ndcCenter.y * 0.5 + 0.5) * height;
      const clash = accepted.some((other) => {
        const dist = Math.hypot(cx - other.x, cy - other.y);
        return dist < (radius + other.radius) * 1.02;
      });
      if (clash) {
        item.group.visible = false;
      } else {
        accepted.push({ x: cx, y: cy, radius });
      }
    }
  }

  function updateReveal(dt) {
    if (state.revealed) {
      state.revealClock += dt;
      const total = layout.leadIn + (photos.length - 1) * layout.revealStep + layout.revealDuration;
      if (state.revealClock >= total) {
        state.revealClock = total;
        state.revealing = false;
      }
    } else if (state.collapsing) {
      state.collapseClock += dt;
    }

    items.forEach((item, i) => {
      if (state.revealed) {
        const t = clamp(
          (state.revealClock - layout.leadIn - i * layout.revealStep) / layout.revealDuration,
          0,
          1,
        );
        item.revealTarget = t;
      } else if (state.collapsing) {
        const delay = (photos.length - 1 - i) * 0.055;
        item.revealTarget = 1 - clamp((state.collapseClock - delay) / 0.46, 0, 1);
      } else {
        item.revealTarget = 0;
      }
      const speed = state.revealed ? 6.5 : 7.5;
      item.reveal = damp(item.reveal, item.revealTarget, speed, dt);

      const focusTarget = state.focusIndex === i ? 1 : 0;
      item.focusAmount = damp(item.focusAmount, focusTarget, 5.2, dt);

      item.haloMix = damp(item.haloMix, state.haloMixTarget, 3.4, dt);
    });

    state.visibleCount = items.filter((item) => item.group.visible && item.reveal > 0.06).length;
    state.haloAmount = items.length > 0 ? items[0].haloMix : 0;
  }

  function updateBand(dt, time) {
    bandUniforms.uTime.value = time;
    const progress = state.revealed ? state.revealClock : -1;
    bandUniforms.uProgress.value = lerp(
      bandUniforms.uProgress.value,
      progress,
      1 - Math.exp(-6 * dt),
    );
    const targetReveal = state.revealed ? 1 : 0;
    bandUniforms.uReveal.value = damp(bandUniforms.uReveal.value, targetReveal, 2.2, dt);
    // 封印状态不露出红丝带；点亮星星后，丝带也要等光带走到树腰、
    // 照片开始显形时才出现，不能抢在星芒爆发之前铺满树。
    const revealStarted = state.revealed && state.revealClock >= 0;
    const firstPhoto = state.revealed
      ? smoothstep(layout.leadIn + 0.55, layout.leadIn + 1.05, state.revealClock)
      : 0;
    const bandTarget = revealStarted ? (state.focusIndex >= 0 ? 0.42 : 0.66) * firstPhoto : 0;
    bandUniforms.uOpacity.value = damp(bandUniforms.uOpacity.value, bandTarget, 3, dt);
    const goldWindow = 1 - smoothstep(layout.leadIn + 0.55, layout.leadIn + 1.5, state.revealClock);
    bandUniforms.uMagic.value = damp(bandUniforms.uMagic.value, goldWindow, 2.6, dt);
  }

  const api = {
    group,
    items,
    layout,
    state,
    preset: layout.preset,
    pendingPreset: null,
    get baseScale() {
      return 1;
    },
    get visibleCount() {
      return state.visibleCount;
    },
    get revealed() {
      return state.revealed;
    },
    get hoverIndex() {
      return state.hoverIndex;
    },
    get revealTiming() {
      return layout.revealTiming;
    },
    setViewport(width, height) {
      viewportWidth = width;
      viewportHeight = height;
      const preset = presetFor(width, height);
      if (preset !== state.preset) {
        api.pendingPreset = preset;
      }
    },
    setEnvironment(environment) {
      for (const item of items) {
        item.frame.material.envMap = environment;
        item.frame.material.needsUpdate = true;
      }
    },
    setHaloMode(on) {
      state.haloMode = Boolean(on);
      state.haloMixTarget = state.haloMode ? 1 : 0;
      if (state.haloMode) api.setRevealed(true);
    },
    setRevealed(on, { delay = 0 } = {}) {
      const next = Boolean(on);
      if (next === state.revealed) return;
      if (next) {
        state.revealed = true;
        state.revealing = true;
        state.revealDelay = Math.max(0, Number(delay) || 0);
        // 负的起点让照片在魔法光带走到树腰之后才真正开始显形。
        state.revealClock = -state.revealDelay;
        state.collapsing = false;
        state.focusIndex = -1;
        // 原图按需加载：先第一张，其余在 update 里逐张取，避免一次打满请求
        fullQueue.length = 0;
        items.forEach((item) => {
          if (item.hasFull) fullQueue.push(item);
        });
        if (fullQueue.length) loadFull(fullQueue.shift());
      } else {
        state.revealed = false;
        state.revealing = false;
        state.collapsing = true;
        state.revealDelay = 0;
        state.collapseClock = 0;
        state.revealClock = 0;
        state.focusIndex = -1;
      }
    },
    setFocus(index) {
      state.focusIndex = index;
      // 焦点里连丝带一起收起，避免金色光带从照片中间穿过。
      band.visible = index < 0;
    },
    setHover(index) {
      state.hoverIndex = index;
      for (const item of items) {
        item.hoverAmount = item.index === index ? 1 : 0;
      }
    },
    photoWorldPosition(index) {
      return items[index]?.group.position ?? null;
    },
    update(dt, time, camera) {
      // 独立于相机的缓慢环绕：整条照片丝带围绕树身轻轻摆动。
      // 用户拖拽/悬停/进入焦点时减速或停住，避免和手感抢戏。
      const orbitTarget = state.focusIndex >= 0
        ? state.orbit
        : Math.sin(time * 0.057) * (state.hoverIndex >= 0 ? 0.035 : 0.18);
      state.orbit = damp(state.orbit, orbitTarget, state.focusIndex >= 0 ? 3 : 0.55, dt);
      group.rotation.y = state.orbit;
      updateReveal(dt);
      updateBand(dt, time);
      if (state.revealed) {
        fullTimer += dt;
        if (fullTimer > 0.09 && fullQueue.length) {
          fullTimer = 0;
          loadFull(fullQueue.shift());
        }
      }
      for (const item of items) {
        if (item.group.visible || item.revealTarget > 0.001) applyTransform(item, dt, camera);
        item.photo.material.uniforms.uTime.value = time;
      }
      cullCompactOverlaps(camera);
    },
    /** 视口方向改变时，按新预设重排同一条丝带（不重建场景，不丢焦点）。 */
    relayout(preset) {
      if (preset === state.preset) return false;
      const next = buildRibbonLayout({ count: photos.length, aspects, preset });
      layout = next;
      api.layout = next;
      api.preset = preset;
      state.preset = preset;

      const oldBand = band.geometry;
      band.geometry = makeBandGeometry(next);
      oldBand.dispose();

      items.forEach((item, i) => {
        const slot = next.items[i];
        item.layout = slot;
        item.width = slot.width;
        item.height = slot.height;
        item.basePosition.set(slot.position.x, slot.position.y, slot.position.z);
        item.frame.geometry = getFrameGeometry(slot.width, slot.height);
        item.photo.geometry.dispose();
        item.photo.geometry = new THREE.PlaneGeometry(slot.width - 0.068, slot.height - 0.100);
        item.back.geometry.dispose();
        item.back.geometry = new THREE.PlaneGeometry(slot.width - 0.068, slot.height - 0.100);
        item.mat.geometry.dispose();
        item.mat.geometry = new THREE.PlaneGeometry(slot.width - 0.048, slot.height - 0.076);
        item.clip.position.y = slot.height / 2 - 0.018;
        item.hit.geometry.dispose();
        item.hit.geometry = new THREE.PlaneGeometry(slot.width * 1.12, slot.height * 1.1);
        item.glow.scale.set(slot.width * 2.5, slot.height * 2.1, 1);
        item.photo.material.uniforms.uSlotAspect.value = slot.width / slot.height;

        const haloRadius = next.preset === 'compact' ? 3.0 : 4.05;
        const haloAngle = (i / photos.length) * Math.PI * 2 + 0.25;
        item.haloPosition.set(
          Math.sin(haloAngle) * haloRadius,
          TREE.baseY + TREE.height * 0.56 + Math.sin(i * 1.7) * 0.12,
          Math.cos(haloAngle) * haloRadius * 0.62,
        );
        item.outward.set(slot.outward.x, 0, slot.outward.z);
        item.haloOutward.set(Math.sin(haloAngle), 0, Math.cos(haloAngle));
      });
      return true;
    },
    dispose() {
      bandGeometry.dispose();
      bandMaterial.dispose();
      glowTexture.dispose();
      for (const geometry of frameGeometries.values()) geometry.dispose();
      for (const texture of photoTextures) texture.dispose();
      for (const texture of backTextures) texture.dispose();
      for (const item of items) {
        item.frame.material.dispose();
        item.mat.geometry.dispose();
        item.mat.material.dispose();
        item.photo.geometry.dispose();
        item.photo.material.dispose();
        item.back.geometry.dispose();
        item.back.material.dispose();
        item.glow.material.dispose();
        item.hit.geometry.dispose();
        item.hit.material.dispose();
      }
      clipGeometry?.dispose();
      clipMaterial?.dispose();
    },
  };

  // 初始全部隐藏：第一幕只留下丝带本身
  for (const item of items) {
    item.group.visible = false;
  }

  return api;
}
