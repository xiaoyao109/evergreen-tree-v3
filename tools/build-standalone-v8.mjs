import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, dirname, basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');
const html = readFileSync(resolve(dist, 'index.html'), 'utf8');

const cssTag = html.match(/<link\b[^>]*rel="stylesheet"[^>]*>/i);
const jsTag = html.match(/<script\b[^>]*type="module"[^>]*src="[^"]+"[^>]*><\/script>/i);
if (!cssTag || !jsTag) throw new Error('Expected one CSS link and one module script');

const cssHref = cssTag[0].match(/href="([^"]+)"/i)?.[1];
const jsSrc = jsTag[0].match(/src="([^"]+)"/i)?.[1];
const css = readFileSync(resolve(dist, cssHref), 'utf8');
let js = readFileSync(resolve(dist, jsSrc), 'utf8');

// The photo virtual module uses its path keys for captions and thumb matching,
// and config.photos uses `file: "01-....jpg"` for the same purpose. Those
// strings must stay intact. Mask them before inlining so only the actual
// `new URL(...)` values become data URIs.
const keep = new Map();
let keepIndex = 0;
const keepString = (value) => {
  const token = `__EVERGREEN_KEEP_${keepIndex++}__`;
  keep.set(token, value);
  return token;
};
js = js.replace(/\/src\/assets\/photos\/(?:thumbs\/)?[^"']+\.(?:jpe?g|png|webp)/g, keepString);
js = js.replace(/(file:")([^"]+\.(?:jpe?g|png|webp))(")/g, (match, before, value, after) => `${before}${keepString(value)}${after}`);

const mime = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg' };
const toData = (file) => `data:${mime[extname(file).toLowerCase()] || 'application/octet-stream'};base64,${readFileSync(file).toString('base64')}`;

const assetDir = resolve(dist, 'assets');
const assets = readdirSync(assetDir).filter((name) => mime[extname(name).toLowerCase()]).map((name) => ({ name, file: resolve(assetDir, name), size: statSync(resolve(assetDir, name)).size }));

const resolveRef = (ref) => {
  const clean = ref.split(/[?#]/)[0];
  if (clean.startsWith('/src/assets/photos/')) {
    const stem = basename(clean);
    const candidates = assets.filter((item) => item.name.startsWith(stem.replace(/\.jpg$/i, '')));
    if (!candidates.length) return null;
    const wantThumb = clean.includes('/thumbs/');
    candidates.sort((a, b) => (a.size - b.size));
    return (wantThumb ? candidates[0] : candidates[candidates.length - 1]).file;
  }
  if (clean.startsWith('../assets/')) {
    const file = resolve(assetDir, clean.slice('../assets/'.length));
    try { if (statSync(file).isFile()) return file; } catch {}
  }
  const direct = resolve(assetDir, clean.replace(/^\.\//, ''));
  try { if (statSync(direct).isFile()) return direct; } catch {}
  const named = assets.find((item) => item.name === basename(clean));
  return named ? named.file : null;
};

const refPattern = /(?:\.{0,2}\/|\/)?(?:[\w.-]+\/)*[\w.-]+\.(?:jpe?g|png|webp|m4a|mp3)/gi;
const refs = new Set();
for (const text of [js, css]) {
  for (const match of text.matchAll(refPattern)) refs.add(match[0]);
}
let replaced = 0;
const assetTokens = new Map();
const refToken = new Map();
for (const ref of [...refs].sort((a, b) => b.length - a.length)) {
  const file = resolveRef(ref);
  if (!file) continue;
  if (!js.includes(ref) && !css.includes(ref)) continue;
  const token = `__EVERGREEN_ASSET_${assetTokens.size}__`;
  assetTokens.set(token, toData(file));
  refToken.set(ref, token);
  js = js.split(ref).join(token);
  replaced += 1;
}
// Resolve the placeholders only after every textual match has been replaced.
// Replacing real filenames directly is unsafe: the inserted base64 can contain
// substrings that look like another filename, corrupting photo ids and even
// duplicating arrays in the bundle.
for (const [token, data] of assetTokens) js = js.split(token).join(data);

const dataUri = (name, type) => `data:${type};base64,${readFileSync(resolve(dist, name)).toString('base64')}`;
const poster = dataUri('loading-poster.webp', 'image/webp');
const posterMobile = dataUri('loading-poster-mobile.webp', 'image/webp');
const posterLandscape = dataUri('loading-poster-landscape.webp', 'image/webp');
const scene = dataUri('fallback-scene.webp', 'image/webp');
js = js
  .replaceAll('./fallback-scene.webp', scene)
  .replaceAll('./loading-poster.webp', poster)
  .replaceAll('./loading-poster-mobile.webp', posterMobile)
  .replaceAll('./loading-poster-landscape.webp', posterLandscape);

for (const [token, value] of keep) js = js.split(token).join(value);

const safeJs = js.replace(/<\/script/gi, '<\\/script');
let standalone = html
  .replace(cssTag[0], () => `<style>\n${css}\n</style>`)
  .replace(jsTag[0], () => `<script type="module">\n${safeJs}\n</script>`)
  .replace(/src="\.\/loading-poster\.webp"/, () => `src="${poster}"`)
  .replaceAll('./loading-poster-mobile.webp', posterMobile)
  .replaceAll('./loading-poster-landscape.webp', posterLandscape)
  .replaceAll('./loading-poster.webp', poster);
standalone = standalone.replace('</head>', `<script>window.__EVERGREEN_STATIC_SCENE__=${JSON.stringify(scene)};</script>\n</head>`);

if (/<link\b[^>]*rel="stylesheet"/i.test(standalone) || /src="\.\/assets\//.test(standalone)) throw new Error('standalone still references external build assets');
if (/srcset="\.\/loading-poster/i.test(standalone) || /src="\.\/loading-poster/i.test(standalone)) throw new Error('standalone still references an external poster');
writeFileSync(resolve(dist, 'standalone.html'), standalone);
console.log(`standalone: ${(standalone.length / 1024 / 1024).toFixed(2)} MB, media refs inlined: ${replaced}`);
