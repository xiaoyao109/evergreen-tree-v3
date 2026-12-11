import { chromium } from 'playwright-core';
import path from 'node:path';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const server = await startServer(path.join(ROOT, 'dist'), 4499);
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'],
});
const page = await browser.newPage({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => { errors.push(`PAGE: ${e.message}`); console.log('PAGEERROR', e.message); });
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
await page.goto('http://127.0.0.1:4499/index.html?quality=high&adaptive=0', { waitUntil: 'domcontentloaded', timeout: 90000 });
for (let i = 0; i < 12; i += 1) {
  await page.waitForTimeout(5000);
  const state = await page.evaluate(() => ({
    has: !!window.__evergreen,
    ready: window.__evergreen?.ready ?? null,
    stats: (() => { try { return window.__evergreen?.stats?.() ?? null; } catch (e) { return String(e); } })(),
    loading: document.getElementById('loading')?.className ?? null,
  }));
  console.log(i, JSON.stringify(state));
  if (state.ready) break;
}
await page.screenshot({ path: path.resolve(ROOT, 'shots/v5-debug.png') });
console.log('errors', JSON.stringify(errors));
await browser.close();
server.close();
