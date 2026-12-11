import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');
const html = readFileSync(resolve(dist, 'index.html'), 'utf8');

const cssTag = html.match(/<link\b[^>]*rel="stylesheet"[^>]*>/i);
const jsTag = html.match(/<script\b[^>]*type="module"[^>]*src="[^"]+"[^>]*><\/script>/i);
if (!cssTag || !jsTag) throw new Error('Expected one CSS link and one module script in dist/index.html');

const cssHref = cssTag[0].match(/href="([^"]+)"/i)?.[1];
const jsSrc = jsTag[0].match(/src="([^"]+)"/i)?.[1];
if (!cssHref || !jsSrc) throw new Error('Could not resolve built asset paths');

const css = readFileSync(resolve(dist, cssHref), 'utf8');
const js = readFileSync(resolve(dist, jsSrc), 'utf8');

const dataUri = (name) => {
  const bytes = readFileSync(resolve(dist, name));
  return `data:image/webp;base64,${bytes.toString('base64')}`;
};

const poster = dataUri('loading-poster.webp');
const scene = dataUri('fallback-scene.webp');

const safeJs = js
  .replace(/<\/script/gi, '<\\/script')
  .replaceAll('./fallback-scene.webp', scene)
  .replaceAll('./loading-poster.webp', poster);

let standalone = html
  .replace(cssTag[0], () => `<style>\n${css}\n</style>`)
  .replace(jsTag[0], () => `<script type="module">\n${safeJs}\n</script>`)
  .replace(/src="\.\/loading-poster\.webp"/, () => `src="${poster}"`);

standalone = standalone.replace(
  '</head>',
  `<script>window.__EVERGREEN_STATIC_SCENE__=${JSON.stringify(scene)};</script>\n</head>`
);

if (/<link\b[^>]*rel="stylesheet"/i.test(standalone) || /src="\.\/assets\//.test(standalone)) {
  throw new Error('Standalone still references external build assets');
}

writeFileSync(resolve(dist, 'standalone.html'), standalone);
console.log(`standalone: ${(standalone.length / 1024 / 1024).toFixed(2)} MB -> dist/standalone.html`);
