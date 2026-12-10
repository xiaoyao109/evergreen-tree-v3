import { defineConfig } from 'vite';

/**
 * Photos live in two shapes:
 *   - normal web build: hashed static URLs (photo bytes stay out of the JS chunk,
 *     thumbnails load first, full images only after the star is touched);
 *   - standalone build (`INLINE_PHOTOS=1`): everything inlined for file://.
 * The virtual module keeps both paths in one place without shipping both.
 */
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
      return `export default import.meta.glob('/src/assets/photos/**/*.{jpg,jpeg,png,webp}', { eager: true${query}, import: 'default' });`;
    },
  };
}

// base './' keeps the bundle portable: it can be served from any sub-path,
// including a plain static host or a CDN folder.
export default defineConfig({
  base: './',
  plugins: [photoSources()],
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2400,
    cssCodeSplit: false,
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
});
