import { defineConfig } from 'vite';
import { resolve } from 'node:path';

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

export default defineConfig({
  base: './',
  plugins: [photoSources()],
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
