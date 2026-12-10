import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs/promises';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const PORT = Number(process.argv[2] || 4471);
const QUALITY = process.argv[3] || 'high';
const WIDTH = Number(process.argv[4] || 1440);
const HEIGHT = Number(process.argv[5] || 900);
const OUT = process.argv[6] || `shots/capture-${QUALITY}-${WIDTH}x${HEIGHT}.png`;
const server = await startServer(path.join(ROOT, 'dist'), PORT);
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: [
    '--ignore-gpu-blocklist',
    '--enable-gpu',
    '--enable-unsafe-swiftshader',
    '--disable-gpu-watchdog',
    '--disable-gpu-process-crash-limit',
    '--disable-features=Vulkan',
  ],
});
const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text().slice(0, 300));
});
await page.goto(`${server.url}/index.html?quality=${QUALITY}&adaptive=0`, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000, polling: 300 });
await page.waitForSelector('#loading.is-done');
await page.waitForTimeout(4000);
console.log('GPU', await page.evaluate(() => {
  const canvas = document.querySelector('canvas');
  const gl = canvas?.getContext('webgl2');
  const ext = gl?.getExtension('WEBGL_debug_renderer_info');
  return gl ? gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : 'none';
}));
console.log(await page.evaluate(() => window.__evergreen.stats()));
await page.screenshot({ path: path.join(ROOT, OUT) });
console.log('errors', errors.slice(0, 6));
await browser.close();
await server.close();
