/**
 * 照片清单的纯函数部分，方便单元测试。
 * 关键原则：照片与文案通过 file 或 id 匹配，而不是用数组下标碰运气。
 */

export function fileName(path = '') {
  return path.split(/[\\/]/).pop() || path;
}

export function baseName(path = '') {
  return fileName(path).replace(/\.[a-z0-9]+$/i, '');
}

export function safeId(value = '') {
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'memory';
}

export const MONTH_LABELS = [
  '一月', '二月', '三月', '四月', '五月', '六月',
  '七月', '八月', '九月', '十月', '十一月', '十二月',
];

/**
 * 月份是照片档案的一等字段，而不是从文件名里猜出来的装饰。
 * 支持显式 month（1–12 或 "12"），也支持 date 里的
 * 2026 · 12 · 03 / 2026-12-03 / 2026年12月3日 三种常见写法。
 */
export function monthOf(value) {
  if (value === null || value === undefined || value === '') return null;
  const numeric = Number(value);
  if (Number.isInteger(numeric) && numeric >= 1 && numeric <= 12) return numeric;
  const text = String(value);
  let match = text.match(/(?:^|\D)(1[0-2]|0?[1-9])\s*(?:月|[-/.]|\s)/);
  if (!match) match = text.match(/(?:月|[-/.])\s*(1[0-2]|0?[1-9])(?:\D|$)/);
  if (!match) return null;
  const month = Number(match[1]);
  return month >= 1 && month <= 12 ? month : null;
}

export function monthLabelOf(month) {
  return Number.isInteger(month) && month >= 1 && month <= 12 ? MONTH_LABELS[month - 1] : '';
}

/**
 * 按月份分组，保留组内原有的指定顺序；没有月份的照片归入“未分组”，
 * 不会被丢弃，也不会被强行塞进十二月。
 */
export function groupPhotosByMonth(photos = []) {
  const groups = new Map();
  for (const photo of photos) {
    const month = photo?.month ?? null;
    const key = month ?? 'none';
    if (!groups.has(key)) {
      groups.set(key, {
        month,
        label: month ? monthLabelOf(month) : '未分组',
        photos: [],
      });
    }
    groups.get(key).photos.push(photo);
  }
  return Array.from(groups.values()).sort((a, b) => {
    const left = a.month ?? 99;
    const right = b.month ?? 99;
    return left - right;
  });
}


export function buildCaptionIndex(captions = []) {
  const byFile = new Map();
  const byBase = new Map();
  const byId = new Map();
  captions.forEach((caption, position) => {
    const entry = { ...caption, position };
    if (caption.file) {
      byFile.set(fileName(caption.file).toLowerCase(), entry);
      byBase.set(baseName(caption.file).toLowerCase(), entry);
    }
    if (caption.id) byId.set(String(caption.id).toLowerCase(), entry);
  });
  return { byFile, byBase, byId };
}

export function matchCaption(path, index) {
  const file = fileName(path).toLowerCase();
  const base = baseName(path).toLowerCase();
  return (
    index.byFile.get(file) ||
    index.byBase.get(base) ||
    index.byId.get(base) ||
    index.byId.get(file) ||
    null
  );
}

/**
 * @param {Array<{path: string, src: string}>} entries
 * @param {Array} captions config.photos
 * @param {Map<string, number>} aspectMap path -> width / height
 */
export function normalizePhotoEntries(entries, captions = [], aspectMap = new Map()) {
  const index = buildCaptionIndex(captions);
  const thumbs = new Map();
  for (const entry of entries) {
    if (entry.path.includes('/thumbs/') || entry.path.includes('\\thumbs\\')) {
      thumbs.set(fileName(entry.path).toLowerCase(), entry.src);
    }
  }

  const fulls = entries
    .filter((entry) => !entry.path.includes('/thumbs/') && !entry.path.includes('\\thumbs\\'))
    .map((entry, position) => {
      const caption = matchCaption(entry.path, index);
      const file = fileName(entry.path);
      const month = monthOf(caption?.month) ?? monthOf(caption?.date);
      return {
        path: entry.path,
        src: entry.src,
        file,
        id: caption?.id || safeId(baseName(file)),
        order: Number.isFinite(caption?.order) ? caption.order : (caption?.position ?? 1000 + position),
        month,
        monthLabel: monthLabelOf(month),
        year: caption?.year || (caption?.date ? String(caption.date).match(/(?:^|\D)((?:19|20)\d{2})(?:\D|$)/)?.[1] || '' : ''),
        aspect: aspectMap.get(entry.path) || caption?.aspect || 0.8,
        configuredAspect: caption?.aspect ?? null,
        title: caption?.title || '',
        date: caption?.date || '',
        place: caption?.place || '',
        note: caption?.note || '',
        focus: caption?.focus || null,
        thumb: thumbs.get(file.toLowerCase()) || null,
        captionIndex: caption?.position ?? -1,
      };
    })
    .sort((a, b) => {
      const leftMonth = a.month ?? 99;
      const rightMonth = b.month ?? 99;
      return leftMonth - rightMonth || a.order - b.order || a.file.localeCompare(b.file, 'en');
    });

  return fulls.map((photo, index) => ({
    ...photo,
    index,
    title: photo.title || '',
    thumb: photo.thumb || photo.src,
  }));
}
