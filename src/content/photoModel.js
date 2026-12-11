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
      return {
        path: entry.path,
        src: entry.src,
        file,
        id: caption?.id || safeId(baseName(file)),
        order: Number.isFinite(caption?.order) ? caption.order : (caption?.position ?? 1000 + position),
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
    .sort((a, b) => a.order - b.order || a.file.localeCompare(b.file, 'en'));

  return fulls.map((photo, index) => ({
    ...photo,
    index,
    title: photo.title || '',
    thumb: photo.thumb || photo.src,
  }));
}
