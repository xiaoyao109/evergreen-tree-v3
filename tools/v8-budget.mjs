import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'],
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.47',
});
const page = await context.newPage();
await page.goto('http://127.0.0.1:4173/?quality=low', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
await page.waitForTimeout(2500);
const rows = await page.evaluate(() => {
  const scene = window.__evergreen.app.scene;
  const out = [];
  scene.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry;
    const tris = (g.index ? g.index.count : g.attributes.position?.count || 0) / 3;
    const count = o.isInstancedMesh ? o.count : 1;
    out.push({ name: o.name || o.parent?.name || '?', tris: Math.round(tris), instances: count, total: Math.round(tris * count), visible: o.visible });
  });
  return out.sort((a, b) => b.total - a.total).slice(0, 18);
});
console.log(JSON.stringify(rows, null, 2));
await browser.close();
