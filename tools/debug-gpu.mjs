import { chromium } from 'playwright-core';
import path from 'node:path';
import { startServer } from './static-server.mjs';
const ROOT = path.resolve(process.cwd());
const exe = process.argv[2] || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const server = await startServer(path.join(ROOT, 'dist'), 4463);
const browser = await chromium.launch({
  executablePath: exe,
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
page.on('pageerror', (e) => console.log('PAGEERROR', String(e)));
const gpu = await page.evaluate(() => {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  if (!gl) return { webgl2: false };
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    webgl2: true,
    vendor: gl.getParameter(ext ? ext.UNMASKED_VENDOR_WEBGL : gl.VENDOR),
    renderer: gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
    version: gl.getParameter(gl.VERSION),
  };
});
console.log('GPU', gpu);
await page.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load', timeout: 90000 });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000, polling: 250 });
await page.waitForSelector('#loading.is-done');
await page.waitForTimeout(2500);
console.log(await page.evaluate(() => window.__evergreen.stats()));
await page.screenshot({ path: path.join(ROOT, 'shots', 'debug-edge.png') });
await browser.close();
await server.close();

