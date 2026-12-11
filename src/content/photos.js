import { config } from '../config.js';
import photoSources from 'virtual:photo-sources';
import { normalizePhotoEntries } from './photoModel.js';

/**
 * 照片清单（V6）
 * ---------------------------------------------------------------------
 * 常规云端版本：照片是独立静态资源，启动时只取 480px 缩略图，
 * 点亮圣诞树后再按需加载原图。standalone 构建时由 Vite 插件
 * 换成 ?inline，单文件里仍然自包含。
 *
 * 文案匹配已从“按文件名排序 + 数组下标”改为 file / id 映射，
 * 因此换照片、改文件名或插入新照片不会把文案串到别人身上。
 */

function makePlaceholder(index) {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 900;
  const ctx = canvas.getContext('2d');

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

  return canvas.toDataURL('image/jpeg', 0.82);
}

export function placeholderPhotos(count = 12) {
  const total = Math.max(12, count, config.photos.length);
  return Array.from({ length: total }, (_, index) => {
    const caption = config.photos[index] || {};
    return {
      id: caption.id || `placeholder-${index + 1}`,
      src: makePlaceholder(index),
      thumb: null,
      file: caption.file || `placeholder-${String(index + 1).padStart(2, '0')}.jpg`,
      index,
      order: index,
      aspect: caption.aspect ?? 0.8,
      title: caption.title || `${config.defaultPhotoTitle} ${index + 1}`,
      date: caption.date || '',
      place: caption.place || '',
      note: caption.note || '把照片放进 src/assets/photos，它就会挂到这里。',
      focus: caption.focus || null,
      isPlaceholder: true,
    };
  });
}

function imageAspect(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      resolve(image.naturalWidth && image.naturalHeight ? image.naturalWidth / image.naturalHeight : null);
    };
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

/**
 * 启动前读取缩略图真实宽高比；只有尺寸探测，不把整张原图塞进内存。
 * 若照片为空，回退到至少 12 张占位卡，保持丝带和布局可测试。
 */
export async function buildPhotoList({ onProgress = null } = {}) {
  const entries = Object.entries(photoSources).map(([path, src]) => ({ path, src }));
  const fulls = entries.filter(
    (entry) => !entry.path.includes('/thumbs/') && !entry.path.includes('\\thumbs\\'),
  );

  if (fulls.length === 0) {
    onProgress?.(1);
    return placeholderPhotos();
  }

  const aspectMap = new Map();
  let done = 0;
  await Promise.all(
    fulls.map(async (entry) => {
      const thumbEntry = entries.find(
        (candidate) =>
          (candidate.path.includes('/thumbs/') || candidate.path.includes('\\thumbs\\')) &&
          candidate.path.split(/[\\/]/).pop() === entry.path.split(/[\\/]/).pop(),
      );
      const aspect = await imageAspect(thumbEntry?.src || entry.src);
      if (aspect) aspectMap.set(entry.path, aspect);
      done += 1;
      onProgress?.(done / fulls.length);
    }),
  );

  return normalizePhotoEntries(entries, config.photos, aspectMap);
}
