import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { resolve, dirname, basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist-standalone');
const vite = resolve(root, 'node_modules/vite/bin/vite.js');

// A standalone HTML cannot depend on the shared MusicManager chunk that the
// normal main+lite build emits. Rebuild only index.html with STANDALONE=1.
const built = spawnSync(process.execPath, [vite, 'build', '--outDir', 'dist-standalone', '--emptyOutDir'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, STANDALONE: '1' },
});
if (built.status !== 0) throw new Error('standalone production build failed');

const html = readFileSync(resolve(dist, 'index.html'), 'utf8');
const cssTag = html.match(/<link\b[^>]*rel="stylesheet"[^>]*>/i);
const jsTag = html.match(/<script\b[^>]*type="module"[^>]*src="[^"]+"[^>]*><\/script>/i);
if (!cssTag || !jsTag) throw new Error('Expected one CSS link and one module script');

const cssHref = cssTag[0].match(/href="([^"]+)"/i)?.[1];
const jsSrc = jsTag[0].match(/src="([^"]+)"/i)?.[1];
const css = readFileSync(resolve(dist, cssHref), 'utf8');
let js = readFileSync(resolve(dist, jsSrc), 'utf8');
if (/from\s*["']\.\/MusicManager-/.test(js)) throw new Error('standalone still imports the shared MusicManager chunk');

// Keep path-like photo ids and captions intact while replacing actual media
// references with data URIs. Base64 can contain filename-like substrings, so
// replacement happens through tokens after every textual scan.
const keep = new Map();
let keepIndex = 0;
const keepString = (value) => {
  const token = `__EVERGREEN_KEEP_${keepIndex++}__`;
  keep.set(token, value);
  return token;
};
js = js.replace(/\/src\/assets\/photos\/(?:thumbs\/)?[^"']+\.(?:jpe?g|png|webp)/g, keepString);
js = js.replace(/(file:")([^"]+\.(?:jpe?g|png|webp))(")/g, (match, before, value, after) => `${before}${keepString(value)}${after}`);

const mime = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
};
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
    try { if (statSync(file).isFile()) return file; } catch { /* next */ }
  }
  if (clean.startsWith('./assets/')) {
    const file = resolve(dist, clean.slice(2));
    try { if (statSync(file).isFile()) return file; } catch { /* next */ }
  }
  const direct = resolve(assetDir, clean.replace(/^\.\//, ''));
  try { if (statSync(direct).isFile()) return direct; } catch { /* next */ }
  const named = assets.find((item) => item.name === basename(clean));
  return named ? named.file : null;
};

const refPattern = /(?:\.{0,2}\/|\/)?(?:[\w.-]+\/)*[\w.-]+\.(?:jpe?g|png|webp|m4a|mp3|woff2|svg)/gi;
const refs = new Set();
for (const text of [js, css, html]) {
  for (const match of text.matchAll(refPattern)) refs.add(match[0]);
}
let replaced = 0;
const assetTokens = new Map();
for (const ref of [...refs].sort((a, b) => b.length - a.length)) {
  const file = resolveRef(ref);
  if (!file) continue;
  if (!js.includes(ref) && !css.includes(ref)) continue;
  const token = `__EVERGREEN_ASSET_${assetTokens.size}__`;
  assetTokens.set(token, toData(file));
  js = js.split(ref).join(token);
  replaced += 1;
}
for (const [token, data] of assetTokens) js = js.split(token).join(data);

const poster = toData(resolve(dist, 'loading-poster.webp'));
const posterMobile = toData(resolve(dist, 'loading-poster-mobile.webp'));
const posterLandscape = toData(resolve(dist, 'loading-poster-landscape.webp'));
const scene = toData(resolve(dist, 'fallback-scene.webp'));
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
// A single-file gift does not ship lite.html or diag.html next to itself.
// Mark the document before any inline script runs so fallback UI hides those
// links and keeps only entries that really exist inside this file.
standalone = standalone.replace('<head>', '<head>\n<script>window.__EVERGREEN_STANDALONE__=true;</script>');

// The normal build leaves crests and three wordmark variants as relative
// images in the HTML. A single-file gift must carry those too, otherwise it
// fails offline even though the CSS and photos are inlined.
for (const ref of [...refs].sort((a, b) => b.length - a.length)) {
  if (!standalone.includes(ref)) continue;
  const file = resolveRef(ref);
  if (!file) continue;
  standalone = standalone.split(ref).join(toData(file));
}

const wordmarkDir = resolve(dist, 'assets/typography');
const wordmarkFiles = [
  'merry-christmas.svg',
  'merry-christmas-stacked.svg',
  'merry-christmas-copperplate.svg',
  'merry-christmas-copperplate-stacked.svg',
  'merry-christmas-decorative.svg',
  'merry-christmas-decorative-horizontal.svg',
  'merry-christmas-modern.svg',
  'merry-christmas-modern-stacked.svg',
];
const wordmarkMap = {};
for (const file of wordmarkFiles) {
  const path = resolve(wordmarkDir, file);
  if (existsSync(path)) wordmarkMap[file] = toData(path);
}
standalone = standalone.replace('</head>', `<script>window.__EVERGREEN_INLINE_WORDMARKS__=${JSON.stringify(wordmarkMap)};</script>\n</head>`);

if (/<link\b[^>]*rel="stylesheet"/i.test(standalone) || /src="\.\/assets\//.test(standalone)) throw new Error('standalone still references external build assets');
if (/srcset="\.\/loading-poster/i.test(standalone) || /src="\.\/loading-poster/i.test(standalone)) throw new Error('standalone still references an external poster');
mkdirSync(resolve(root, 'dist'), { recursive: true });
writeFileSync(resolve(dist, 'standalone.html'), standalone);
copyFileSync(resolve(dist, 'standalone.html'), resolve(root, 'dist/standalone.html'));
console.log(`standalone: ${(standalone.length / 1024 / 1024).toFixed(2)} MB, media refs inlined: ${replaced}`);
