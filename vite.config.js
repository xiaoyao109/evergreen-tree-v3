import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const APP_VERSION = process.env.APP_VERSION || pkg.version || '9.4.0';
const PRIVATE_VAULT = process.env.STANDALONE !== '1'
  && process.env.PRIVATE_VAULT !== '0'
  && existsSync(resolve(process.cwd(), 'public/private/vault.json'));

function photoSources() {
  const virtualId = 'virtual:photo-sources';
  const resolved = `\0${virtualId}`;
  return {
    name: 'evergreen-photo-sources',
    resolveId(id) {
      if (id === virtualId) return resolved;
      return null;
    },
    load(id) {
      if (id !== resolved) return null;
      const inline = process.env.INLINE_PHOTOS === '1';
      const query = inline ? ", query: '?inline'" : '';
      const photoGlob = process.env.PHOTO_GLOB || '/src/assets/photos/**/*.{jpg,jpeg,png,webp}';
      return `export default import.meta.glob('${photoGlob}', { eager: true${query}, import: 'default' });`;
    },
  };
}

// public/diag.html is copied verbatim by Vite, so its version placeholder is
// filled in after the build lands in dist/. Keeps diag page, ?diag=1 panel
// and package.json on the same version instead of V8/V9/v9 drifting apart.
function injectDiagVersion() {
  let rootDir = process.cwd();
  let outDir = 'dist';
  return {
    name: 'evergreen-inject-diag-version',
    apply: 'build',
    configResolved(config) {
      rootDir = config.root || process.cwd();
      outDir = config.build.outDir || 'dist';
    },
    closeBundle() {
      const file = resolve(rootDir, outDir, 'diag.html');
      if (!existsSync(file)) return;
      const source = readFileSync(file, 'utf8');
      if (!source.includes('__EVERGREEN_VERSION__')) return;
      writeFileSync(file, source.split('__EVERGREEN_VERSION__').join(APP_VERSION));
    },
  };
}

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    // 只有 public/private/vault.json 存在时（npm run pack:private 生成）才启用解锁门。
    // 公开演示构建与离线单文件始终为 false，不会探测或加载私密内容。
    __PRIVATE_VAULT__: JSON.stringify(PRIVATE_VAULT),
  },
  plugins: [photoSources(), injectDiagVersion()],
  build: {
    target: 'es2020',
    assetsInlineLimit: process.env.INLINE_PHOTOS === '1' ? 100000000 : 0,
    chunkSizeWarningLimit: 2400,
    cssCodeSplit: false,
    rollupOptions: {
      // The offline single-file build must not leave a shared MusicManager
      // chunk next to the HTML. Build only the main entry for standalone.
      input: process.env.STANDALONE === '1'
        ? { main: resolve(process.cwd(), 'index.html') }
        : {
          main: resolve(process.cwd(), 'index.html'),
          lite: resolve(process.cwd(), 'lite.html'),
          stationery: resolve(process.cwd(), 'stationery.html'),
        },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
});