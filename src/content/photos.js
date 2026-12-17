import { config } from '../config.js';
import photoSources from 'virtual:photo-sources';
import { monthLabelOf, monthOf, normalizePhotoEntries } from './photoModel.js';
import { getPrivateContent } from '../privacy/contentStore.js';

/**
 * 照片清单（V7）
 * ---------------------------------------------------------------------
 * V6 在启动时等全部缩略图解码完宽高比，手机上这会和 1.5 MB 叶片纹理
 * 抢带宽，导致首屏先看到半棵树。V7 对配置里已经写明 aspect 的照片直接
 * 构建清单，缩略图由 Ribbon 之后按需加载；只有缺少 aspect 的新照片才
 * 在启动阶段探测尺寸，保证比例仍然准确。
 */
export async function buildPhotoList({ onProgress = null, deferAspect = true, onAspect = null } = {}) {
  const privateContent = getPrivateContent();
  if (privateContent?.photos?.length) {
    onProgress?.(1);
    return privateContent.photos;
  }
  const entries = Object.entries(photoSources).map(([path, src]) => ({ path, src }));
  const fulls = entries.filter(
    (entry) => !entry.path.includes('/thumbs/') && !entry.path.includes('\\thumbs\\'),
  );

  if (fulls.length === 0) {
    onProgress?.(1);
    return placeholderPhotos();
  }

  const probeAspects = async () => {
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
    return aspectMap;
  };

  if (deferAspect) {
    const preview = normalizePhotoEntries(entries, config.photos, new Map());
    const needsProbe = preview.some((photo) => !photo.configuredAspect);
    if (!needsProbe) {
      onProgress?.(1);
      return preview;
    }
    // 只有新照片没写 aspect 时才走完整探测，避免旧配置被误判。
    const aspectMap = await probeAspects();
    return normalizePhotoEntries(entries, config.photos, aspectMap);
  }

  const aspectMap = await probeAspects();
  // 背景探测到更准确的比例时通知调用方，但不阻塞当前首屏。
  if (onAspect) {
    setTimeout(() => {
      for (const [path, aspect] of aspectMap) onAspect(path, aspect);
    }, 0);
  }
  return normalizePhotoEntries(entries, config.photos, aspectMap);
}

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

export function placeholderPhotos(count = config.photos.length || 1) {
  // V9.3: 数量由实际内容决定，不再强制至少 12 张。
  // 这样 6 张、9 张、24 张的年度回忆都能按真实数量进入丝带和焦点层。
  const total = Math.max(1, Number.isFinite(count) ? count : config.photos.length || 1);
  return Array.from({ length: total }, (_, index) => {
    const caption = config.photos[index] || {};
    const month = monthOf(caption.month) ?? monthOf(caption.date);
    return {
      id: caption.id || `placeholder-${index + 1}`,
      src: makePlaceholder(index),
      thumb: null,
      file: caption.file || `placeholder-${String(index + 1).padStart(2, '0')}.jpg`,
      index,
      order: index,
      month,
      monthLabel: monthLabelOf(month),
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

