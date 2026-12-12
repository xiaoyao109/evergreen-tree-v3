import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { findBrowser } from './browser-path.mjs';
import { ensurePreview } from './preview-server.mjs';

const root = process.cwd();
const outDir = `${root}/shots/v9/mobile-matrix`;
mkdirSync(outDir, { recursive: true });
const server = await ensurePreview(4173);
const browser = await chromium.launch({ executablePath: findBrowser(), headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const report = { generatedAt: new Date().toISOString(), note: 'Chromium mobile emulation, not a real Honor/WeChat device.', devices: [] };

const viewports = [
  { name: '360x800-dpr3', width: 360, height: 800, dpr: 3, mobile: true, ua: 'Mozilla/5.0 (Linux; Android 14; SM-S9210) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36' },
  { name: '390x844-dpr3', width: 390, height: 844, dpr: 3, mobile: true, ua: 'Mozilla/5.0 (Linux; Android 13; PGK110) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' },
  { name: '430x932-dpr3', width: 430, height: 932, dpr: 3, mobile: true, ua: 'Mozilla/5.0 (Linux; Android 14; 23127PN0CC) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36' },
  { name: '844x390-landscape', width: 844, height: 390, dpr: 2, mobile: true, ua: 'Mozilla/5.0 (Linux; Android 14; SM-S9210) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36' },
  { name: '1440x1000-desktop', width: 1440, height: 1000, dpr: 1, mobile: false, ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36' },
];

try {
  for (const device of viewports) {
    const context = await browser.newContext({
      viewport: { width: device.width, height: device.height },
      deviceScaleFactor: device.dpr,
      isMobile: device.mobile,
      hasTouch: device.mobile,
      userAgent: device.ua,
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${server.url}?quality=low&adaptive=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
    await page.waitForTimeout(900);
    const state = await page.evaluate(() => {
      const app = window.__evergreen.app;
      const stats = window.__evergreen.stats();
      const p = app.star.group.position.clone().project(app.camera);
      return {
        boot: stats.bootState,
        errors: stats.errors,
        photos: stats.photos,
        loaded: stats.loaded,
        forest: stats.forest?.map((item) => [item.name, item.visible, item.textureStatus]),
        tree: stats.treeInstances,
        quality: stats.qualityInfo,
        canvas: stats.canvasCss,
        buffer: stats.size,
        render: { drawCalls: stats.drawCalls, triangles: stats.triangles, lights: stats.lights, textures: stats.textures, programs: stats.programs },
        overflow: document.documentElement.scrollWidth - innerWidth,
        star: { x: (p.x * 0.5 + 0.5) * innerWidth, y: (-p.y * 0.5 + 0.5) * innerHeight },
        starButton: (() => { const r = document.getElementById('star-key')?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; })(),
        titleBox: (() => { const r = document.getElementById('masthead')?.getBoundingClientRect(); return r ? { y: r.y, h: r.height } : null; })(),
      };
    });
    const starInView = state.star.x > 8 && state.star.x < device.width - 8 && state.star.y > 8 && state.star.y < device.height - 8;
    const starTap = device.mobile
      ? page.touchscreen.tap(state.star.x, state.star.y)
      : page.mouse.click(state.star.x, state.star.y);
    await starTap;
    await page.waitForFunction(() => window.__evergreen.stats().act === 'open', null, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(700);
    const opened = await page.evaluate(() => ({
      act: window.__evergreen.stats().act,
      cards: window.__evergreen.stats().photos,
      letter: !document.getElementById('letter-open')?.hidden,
      errors: window.__evergreen.stats().errors,
    }));
    await page.screenshot({ path: `${outDir}/${device.name}.png` });
    const pass = state.boot.startsWith('READY') && state.errors.length === 0 && errors.length === 0 && starInView && opened.act === 'open' && state.overflow <= 1;
    report.devices.push({ ...device, pass, state, opened, pageErrors: errors });
    console.log(`${pass ? 'PASS' : 'FAIL'} ${device.name} :: boot=${state.boot} dpr=${state.quality?.dpr} tri=${state.render.triangles} dc=${state.render.drawCalls} buf=${state.buffer[0]}x${state.buffer[1]} star=${state.star.x.toFixed(0)},${state.star.y.toFixed(0)} overflow=${state.overflow} act=${opened.act}`);
    await context.close();
  }
} finally {
  await browser.close();
  await server.stop();
}

report.summary = {
  total: report.devices.length,
  passed: report.devices.filter((item) => item.pass).length,
  failed: report.devices.filter((item) => !item.pass).length,
};
writeFileSync(`${root}/reports/v9-mobile-matrix.json`, JSON.stringify(report, null, 2));
console.log(`\nV9 mobile matrix: ${report.summary.passed}/${report.summary.total} passed, ${report.summary.failed} failed`);
if (report.summary.failed) process.exit(1);
