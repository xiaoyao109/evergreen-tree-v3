import { defineConfig } from 'vite';

// base './' keeps the bundle portable: it can be served from any sub-path,
// including a plain static host or a CDN folder.
export default defineConfig({
  base: './',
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
