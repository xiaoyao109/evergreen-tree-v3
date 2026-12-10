import { config } from '../config.js';
import photoSources from 'virtual:photo-sources';

/**
 * 照片清单（V3）
 * ---------------------------------------------------------------------
 * 常规云端版本：照片是独立静态资源，启动时只取 320px 缩略图，
 * 点亮圣诞树后再按需加载 800px 原图。standalone 构建时由 Vite 插件
 * 换成 ?inline，单文件里仍然自包含。
 */

function fileName(path) {
  return path.split('/').pop() || path;
}

function baseName(path) {
  return fileName(path).replace(/\.[a-z0-9]+$/i, '');
}

function placeholder(index) {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 900;
  const ctx = canvas.getContext('2d');
  const warm = config.theme.warm;
  const gold = config.theme.gold;

  const grad = ctx.createLinearGradient(0, 0, 720, 900);
  grad.addColorStop(0, '#0c2a2b');
  grad.addColorStop(0.55, '#123b3a');
  grad.addColorStop(1, '#081a1d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 720, 900);

  for (let i = 0; i < 26; i += 1) {
    const x = Math.random() * 720;
    const y = Math.random() * 900;
    const r = Math.random() * 90 + 10;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, i % 3 === 0 ? 'rgba(255,190,120,0.22)' : 'rgba(180,230,220,0.16)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  ctx.strokeStyle = 'rgba(217,183,118,0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(46, 46, 628, 808);

  ctx.fillStyle = 'rgba(244,232,212,0.72)';
  ctx.font = '300 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(index + 1).padStart(2, '0'), 360, 470);

  ctx.fillStyle = 'rgba(244,232,212,0.42)';
  ctx.font = '300 16px "Microsoft YaHei", sans-serif';
  ctx.fillText('A MEMORY', 360, 506);

  ctx.fillStyle = warm;
  ctx.fillRect(340, 540, 40, 1);
  ctx.fillStyle = gold;
  ctx.fillRect(352, 552, 16, 1);

  return canvas.toDataURL('image/jpeg', 0.82);
}

export function buildPhotoList() {
  const entries = Object.entries(photoSources);
  const thumbs = new Map();
  for (const [path, src] of entries) {
    if (path.includes('/thumbs/')) thumbs.set(fileName(path), src);
  }
  const fulls = entries
    .filter(([path]) => !path.includes('/thumbs/'))
    .sort(([a], [b]) => a.localeCompare(b, 'en'));

  if (fulls.length === 0) {
    return Array.from({ length: Math.min(8, config.photos.length || 6) }, (_, index) => {
      const caption = config.photos[index] || {};
      return {
        id: `placeholder-${index + 1}`,
        src: placeholder(index),
        thumb: null,
        file: `placeholder-${index + 1}.jpg`,
        index,
        aspect: caption.aspect ?? 0.8,
        title: caption.title || `${config.defaultPhotoTitle} ${index + 1}`,
        date: caption.date || '',
        note: caption.note || '把照片放进 src/assets/photos，它就会挂到这里。',
      };
    });
  }

  return fulls.map(([path, src], index) => {
    const caption = config.photos[index] || {};
    const base = baseName(path);
    return {
      id: caption.id || base,
      src,
      thumb: thumbs.get(fileName(path)) || null,
      file: fileName(path),
      index,
      aspect: caption.aspect ?? 0.8,
      title: caption.title || `${config.defaultPhotoTitle} ${String(index + 1).padStart(2, '0')}`,
      date: caption.date || '',
      note: caption.note || '',
    };
  });
}
