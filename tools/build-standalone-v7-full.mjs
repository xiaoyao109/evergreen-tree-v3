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
for (const ref of [...refs].sort((a, b) => b.length - a.length)) {
  const file = resolveRef(ref);
  if (!file) continue;
  const data = toData(file);
  if (!js.includes(ref) && !css.includes(ref)) continue;
  js = js.split(ref).join(data);
  replaced += 1;
}

const poster = `data:image/webp;base64,${readFileSync(resolve(dist, 'loading-poster.webp')).toString('base64')}`;
const scene = `data:image/webp;base64,${readFileSync(resolve(dist, 'fallback-scene.webp')).toString('base64')}`;
js = js.replaceAll('./fallback-scene.webp', scene).replaceAll('./loading-poster.webp', poster);

const safeJs = js.replace(/<\/script/gi, '<\\/script');
let standalone = html
  .replace(cssTag[0], () => `<style>\n${css}\n</style>`)
  .replace(jsTag[0], () => `<script type="module">\n${safeJs}\n</script>`)
  .replace(/src="\.\/loading-poster\.webp"/, () => `src="${poster}"`);
standalone = standalone.replace('</head>', `<script>window.__EVERGREEN_STATIC_SCENE__=${JSON.stringify(scene)};</script>\n</head>`);

if (/<link\b[^>]*rel="stylesheet"/i.test(standalone) || /src="\.\/assets\//.test(standalone)) throw new Error('standalone still references external build assets');
writeFileSync(resolve(dist, 'standalone.html'), standalone);
console.log(`standalone: ${(standalone.length / 1024 / 1024).toFixed(2)} MB, media refs inlined: ${replaced}`);
