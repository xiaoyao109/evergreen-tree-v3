import { config } from '../config.js';

/**
 * Photos are auto-discovered so that personalisation stays a "drop files in
 * a folder" job. `?inline` keeps the single-file build self contained, which
 * matters for the offline deliverable and for hosts without an assets folder.
 */
const modules = import.meta.glob('../assets/photos/*.{jpg,jpeg,png,webp}', {
  eager: true,
  query: '?inline',
  import: 'default',
});

function fileName(path) {
  return path.split('/').pop() || path;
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
  const sorted = Object.entries(modules).sort(([a], [b]) => a.localeCompare(b, 'en'));

  if (sorted.length === 0) {
    return Array.from({ length: Math.min(8, config.photos.length || 6) }, (_, index) => {
      const caption = config.photos[index] || {};
      return {
        src: placeholder(index),
        file: `placeholder-${index + 1}.jpg`,
        index,
        title: caption.title || `${config.defaultPhotoTitle} ${index + 1}`,
        date: caption.date || '',
        note: caption.note || '把照片放进 src/assets/photos，它就会挂到这里。',
      };
    });
  }

  return sorted.map(([path, src], index) => {
    const caption = config.photos[index] || {};
    return {
      src,
      file: fileName(path),
      index,
      title: caption.title || `${config.defaultPhotoTitle} ${String(index + 1).padStart(2, '0')}`,
      date: caption.date || '',
      note: caption.note || '',
    };
  });
}
