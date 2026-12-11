import * as THREE from 'three';
import { makeRandom } from './math.js';

/**
 * A single fir "sprig": one stem with paired twigs and needles. Drawn as
 * tapered polygons rather than hairline strokes so the card still reads as
 * foliage at 40–80 px on screen instead of dissolving into wire.
 */
export function makeNeedleTexture(size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const random = makeRandom(97);
  const cx = size * 0.5;
  const stemBottom = size * 0.975;
  const stemTop = size * 0.035;

  const needle = (x0, y0, x1, y1, w0, w1, alpha) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    ctx.fillStyle = `rgba(255,255,255,${alpha})`;
    ctx.beginPath();
    ctx.moveTo(x0 + nx * w0 * 0.5, y0 + ny * w0 * 0.5);
    ctx.lineTo(x1 + nx * w1 * 0.5, y1 + ny * w1 * 0.5);
    ctx.lineTo(x1 - nx * w1 * 0.5, y1 - ny * w1 * 0.5);
    ctx.lineTo(x0 - nx * w0 * 0.5, y0 - ny * w0 * 0.5);
    ctx.closePath();
    ctx.fill();
  };

  // stem
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = size * 0.022;
  ctx.beginPath();
  ctx.moveTo(cx, stemBottom);
  ctx.quadraticCurveTo(cx + size * 0.012, size * 0.52, cx, stemTop);
  ctx.stroke();

  // paired twigs
  const rows = 11;
  for (let i = 0; i < rows; i += 1) {
    const t = i / (rows - 1);
    const y = size * (0.86 - t * 0.72);
    const len = size * (0.17 + (1 - t) * 0.14) * random.range(0.85, 1.1);

    for (const side of [-1, 1]) {
      const angle = Math.PI * (0.24 + random.range(-0.03, 0.06));
      const ex = cx + side * Math.sin(angle) * len;
      const ey = y - Math.cos(angle) * len;
      const bx = cx + side * size * 0.012;
      const by = y;

      // twig body
      needle(bx, by, ex, ey, size * 0.014, size * 0.004, 0.88);

      const needleCount = 7;
      for (let n = 0; n < needleCount; n += 1) {
        const p = 0.16 + (n / needleCount) * 0.82;
        const sx = bx + (ex - bx) * p;
        const sy = by + (ey - by) * p;
        const local = len * (0.42 + (1 - p) * 0.1);
        for (const flip of [-1, 1]) {
          const na = angle * flip * 0.9 + (flip === 1 ? 0.28 : -0.28);
          const nx = sx + Math.sin(na) * local * flip * 0.55 + size * 0.006 * flip;
          const ny = sy - Math.cos(na) * local * 0.55;
          needle(
            sx,
            sy,
            nx,
            ny,
            size * 0.011,
            size * 0.002,
            random.range(0.55, 0.92),
          );
        }
      }
    }
  }

  // crown needles at the tip
  for (let i = 0; i < 9; i += 1) {
    const spread = (i / 8 - 0.5) * 1.5;
    const len = size * (0.12 + random.next() * 0.06);
    needle(
      cx,
      size * 0.045,
      cx + Math.sin(spread) * len,
      size * 0.045 - Math.cos(spread) * len,
      size * 0.01,
      size * 0.002,
      0.88,
    );
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/**
 * V7 叶片替代纹理
 * ---------------------------------------------------------------------------
 * 当两张 720×720 的叶片 PNG 都失败时，树冠不能只剩树干和灯泡。
 * 这里用已经在 V5 验证过的白色针叶笔触，旋转叠加成三簇，再用实例颜色
 * 染成圣诞绿。它不会伪装成原图的照片级细节，但能保证树冠轮廓完整、透明
 * 边缘干净，并且不依赖任何网络请求。
 */
export function makeFallbackFirTexture(variant = 0) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const base = makeNeedleTexture(size).image;
  const pivotX = size * 0.5;
  const pivotY = size * 0.96;
  const rotations = variant % 2 === 0
    ? [-0.52, -0.18, 0.2, 0.54]
    : [-0.42, -0.06, 0.3, 0.6];
  for (let i = 0; i < rotations.length; i += 1) {
    ctx.save();
    ctx.globalAlpha = 0.78 + (i % 2) * 0.14;
    ctx.translate(pivotX, pivotY);
    ctx.rotate(rotations[i]);
    ctx.drawImage(base, -pivotX, -size, size, size);
    // 第二层错位笔触把单枝的“鸡毛掸子”轮廓打散。
    if (i < 2) {
      ctx.globalAlpha = 0.34;
      ctx.drawImage(base, -pivotX + (i === 0 ? -size * 0.06 : size * 0.06), -size * 0.92, size, size);
    }
    ctx.restore();
  }

  // 回退纹理必须继承 V5 树冠的常青绿，而不是在暖光下变成一棵白树。
  ctx.globalCompositeOperation = 'source-atop';
  const green = ctx.createLinearGradient(0, 0, size, size);
  green.addColorStop(0, 'rgba(30, 76, 48, 0.66)');
  green.addColorStop(0.55, 'rgba(42, 94, 58, 0.56)');
  green.addColorStop(1, 'rgba(16, 56, 34, 0.72)');
  ctx.fillStyle = green;
  ctx.fillRect(0, 0, size, size);
  // 轻微的冷色边缘，避免回退材质在暖光下发黄成塑料片。
  const tint = ctx.createLinearGradient(0, 0, size, size);
  tint.addColorStop(0, 'rgba(205,232,220,0.12)');
  tint.addColorStop(0.55, 'rgba(255,255,255,0.02)');
  tint.addColorStop(1, 'rgba(120,190,160,0.1)');
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function makeGlowTexture(size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.18, 'rgba(255,244,224,0.72)');
  grad.addColorStop(0.45, 'rgba(255,214,160,0.22)');
  grad.addColorStop(0.78, 'rgba(255,190,120,0.05)');
  grad.addColorStop(1, 'rgba(255,190,120,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function makeBokehTexture(size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.42, 'rgba(255,246,228,0.55)');
  grad.addColorStop(0.72, 'rgba(255,224,180,0.18)');
  grad.addColorStop(1, 'rgba(255,224,180,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(half, half, half, 0, Math.PI * 2);
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Four-point anamorphic flare. Drawn thin on purpose: the star's own geometry
 * has to stay readable, so the flare is a hint of light, not a white blob.
 */
export function makeFlareTexture(size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size / 2;
  ctx.clearRect(0, 0, size, size);

  const streak = (angle, length, thickness, alpha) => {
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(angle);
    const grad = ctx.createLinearGradient(-length, 0, length, 0);
    grad.addColorStop(0, 'rgba(255,225,170,0)');
    grad.addColorStop(0.35, `rgba(255,230,185,${alpha * 0.5})`);
    grad.addColorStop(0.5, `rgba(255,248,225,${alpha})`);
    grad.addColorStop(0.65, `rgba(255,230,185,${alpha * 0.5})`);
    grad.addColorStop(1, 'rgba(255,225,170,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(-length, -thickness / 2, length * 2, thickness);
    ctx.restore();
  };

  streak(0, half * 0.96, size * 0.012, 0.9);
  streak(Math.PI / 2, half * 0.7, size * 0.01, 0.75);
  streak(Math.PI / 4, half * 0.34, size * 0.006, 0.35);
  streak(-Math.PI / 4, half * 0.34, size * 0.006, 0.35);

  const core = ctx.createRadialGradient(half, half, 0, half, half, half * 0.2);
  core.addColorStop(0, 'rgba(255,252,240,0.95)');
  core.addColorStop(0.4, 'rgba(255,226,170,0.35)');
  core.addColorStop(1, 'rgba(255,210,140,0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function makeShadowTexture(size = 256) {  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(0,0,0,0.72)');
  grad.addColorStop(0.42, 'rgba(0,0,0,0.36)');
  grad.addColorStop(0.72, 'rgba(0,0,0,0.1)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  return texture;
}

export function makeSnowNormal(size = 128) {
  // reserved: a small tileable sparkle mask used by the ground shader
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(0,0,0,0)';
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  return texture;
}


/**
 * Printed back for the photo cards. Deep pine paper, a hairline gold rule, a
 * four-point star and a small archive number: the reverse side should feel
 * like an object, because half the ribbon faces away from the camera.
 */
export function makePhotoBackTexture(index, total = 8, size = 256) {
  const width = size;
  const height = Math.round(size * 1.22);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  const bg = ctx.createRadialGradient(
    width * 0.5,
    height * 0.36,
    width * 0.05,
    width * 0.5,
    height * 0.55,
    width * 0.8,
  );
  bg.addColorStop(0, '#17453a');
  bg.addColorStop(0.55, '#0c2a23');
  bg.addColorStop(1, '#061611');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // paper grain
  const random = makeRandom(31 + index);
  for (let i = 0; i < 900; i += 1) {
    const a = random.range(0.02, 0.07);
    ctx.fillStyle = `rgba(220,240,225,${a})`;
    ctx.fillRect(random.range(0, width), random.range(0, height), 1, 1);
  }

  // gold rule
  const inset = width * 0.085;
  ctx.strokeStyle = 'rgba(201,164,92,0.72)';
  ctx.lineWidth = 2;
  ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
  ctx.strokeStyle = 'rgba(201,164,92,0.24)';
  ctx.lineWidth = 1;
  ctx.strokeRect(inset + 6, inset + 6, width - inset * 2 - 12, height - inset * 2 - 12);

  // four-point star
  const cx = width * 0.5;
  const cy = height * 0.38;
  const outer = width * 0.115;
  const inner = outer * 0.16;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? outer : inner;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(224,190,120,0.92)';
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(232,219,190,0.9)';
  ctx.font = `600 ${Math.round(width * 0.072)}px Georgia, 'Times New Roman', serif`;
  ctx.fillText('EVERGREEN', cx, height * 0.68);

  ctx.fillStyle = 'rgba(201,164,92,0.78)';
  ctx.font = `500 ${Math.round(width * 0.05)}px Georgia, 'Times New Roman', serif`;
  ctx.fillText('A QUIET ARCHIVE', cx, height * 0.745);

  const number = String(index + 1).padStart(2, '0');
  ctx.fillStyle = 'rgba(232,219,190,0.62)';
  ctx.font = `500 ${Math.round(width * 0.045)}px Georgia, 'Times New Roman', serif`;
  ctx.fillText(`NO. ${number} / ${String(total).padStart(2, '0')}`, cx, height * 0.86);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
