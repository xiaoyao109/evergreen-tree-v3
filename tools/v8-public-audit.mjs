import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const out = path.join(root, 'shots', 'v8', 'public');
await mkdir(out, { recursive: true });

const chrome = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const url = 'https://xiaoyao109.github.io/evergreen-tree-v6/v8/?quality=low&adaptive=0';
const browser = await chromium.launch({
  executablePath: chrome,
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'],
});

const profiles = [
  {
    name: 'honor-chrome',
    ua: 'Mozilla/5.0 (Linux; Android 14; HONOR BVL-AN16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  },
  {
    name: 'honor-wechat',
    ua: 'Mozilla/5.0 (Linux; Android 14; HONOR BVL-AN16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.50.2701(0x28003257) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64',
  },
];

const results = [];
for (const profile of profiles) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent: profile.ua,
  });
  const page = await context.newPage();
  const errors = [];
  const failed = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('requestfailed', (r) => failed.push({ url: r.url(), error: r.failure()?.errorText }));

  const started = Date.now();
  let ready = false;
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000 });
    ready = true;
  } catch (e) {
    errors.push(`READY_TIMEOUT ${e.message}`);
  }
  const elapsed = Date.now() - started;
  await page.waitForTimeout(1200);
  const report = await page.evaluate(() => {
    const stats = window.__evergreen?.stats?.() ?? null;
    return {
      title: document.title,
      ready: Boolean(window.__evergreen?.ready),
      stats,
      resources: performance.getEntriesByType('resource')
        .filter((e) => /\.(js|css|webp|m4a|jpg|png)(\?|$)/.test(e.name))
        .map((e) => ({
          name: e.name.split('/').slice(-2).join('/'),
          duration: Math.round(e.duration),
          transferSize: e.transferSize,
          encodedBodySize: e.encodedBodySize,
        })),
      canvas: (() => {
        const c = document.querySelector('canvas');
        if (!c) return null;
        const r = c.getBoundingClientRect();
        return { css: [Math.round(r.width), Math.round(r.height)], buffer: [c.width, c.height] };
      })(),
    };
  }).catch((e) => ({ evalError: String(e) }));
  await page.screenshot({ path: path.join(out, `${profile.name}.png`), timeout: 120000 });
  await context.close();
  results.push({ profile: profile.name, elapsed, ready, errors, failed, ...report });
  console.log(profile.name, { ready, elapsed, stats: report.stats && {
    act: report.stats.act,
    photos: report.stats.photos,
    drawCalls: report.stats.drawCalls,
    triangles: report.stats.triangles,
    forest: report.stats.forest?.length,
    dpr: report.stats.dpr,
  }, errors: errors.slice(0, 2), failed: failed.slice(0, 2) });
}

await writeFile(
  path.join(root, 'reports', 'v8-public-audit.json'),
  JSON.stringify({ url, generatedAt: new Date().toISOString(), note: 'Headless Chromium against the public GitHub Pages URL; not a real Honor phone test.', results }, null, 2),
);
await browser.close();
console.log('wrote reports/v8-public-audit.json');
