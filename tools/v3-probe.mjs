import { chromium } from 'playwright-core';
import path from 'node:path';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const CHROME = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const server = await startServer(path.join(ROOT, 'dist'), 4425);

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    '--enable-unsafe-swiftshader',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--ignore-gpu-blocklist',
    '--disable-gpu-watchdog',
  ],
});

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const logs = [];
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`);
});
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));

await page.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000 });
await page.waitForSelector('#loading.is-done', { timeout: 30000 });
await page.waitForFunction(
  () => {
    const el = document.getElementById('loading');
    return !el || parseFloat(getComputedStyle(el).opacity) < 0.02;
  },
  null,
  { timeout: 20000 },
);
await page.evaluate(() => {
  window.__evergreen.freeze();
  window.__evergreen.advance(2.0);
});
await page.waitForTimeout(400);

console.log('IDLE', JSON.stringify(await page.evaluate(() => ({
  stats: window.__evergreen.stats(),
  act: window.__evergreen.act,
  photos: Array.from({ length: 8 }, (_, i) => window.__evergreen.photoScreenPosition(i)),
})), null, 2));

await page.screenshot({ path: path.join(ROOT, 'shots', 'v3-probe-idle.png'), timeout: 90000 });

// 近景：验证针叶、树芯遮挡、装饰球材质在 6 米处是否仍然成立
await page.evaluate(() => {
  const rig = window.__evergreen.app.cameraRig;
  rig.radius = 6.4;
  rig.radiusGoal = 6.4;
  rig.target.set(0, 4.3, 0);
  rig.theta = 0.55;
  rig.thetaGoal = 0.55;
  rig.phi = 1.35;
  rig.phiGoal = 1.35;
  window.__evergreen.advance(2.2);
});
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(ROOT, 'shots', 'v3-probe-closeup.png'), timeout: 90000 });

await page.evaluate(() => {
  const rig = window.__evergreen.app.cameraRig;
  rig.radius = rig.baseRadius;
  rig.radiusGoal = rig.baseRadius;
  rig.target.set(0, 5.05, 0);
  rig.theta = 0.22;
  rig.thetaGoal = 0.22;
  window.__evergreen.advance(1.2);
});
await page.waitForTimeout(200);

const star = await page.evaluate(() => {
  const app = window.__evergreen.app;
  const v = app.star.group.position.clone().project(app.camera);
  return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
});
console.log('STAR', star);
await page.mouse.click(star.x, star.y);
await page.evaluate(() => window.__evergreen.advance(3.5));

console.log('REVEALED', JSON.stringify(await page.evaluate(() => ({
  stats: window.__evergreen.stats(),
  act: window.__evergreen.act,
  photos: Array.from({ length: 8 }, (_, i) => window.__evergreen.photoScreenPosition(i)),
  caption: document.getElementById('cap-title').textContent,
  egg: document.getElementById('egg').getAttribute('aria-hidden'),
})), null, 2));

await page.screenshot({ path: path.join(ROOT, 'shots', 'v3-probe-revealed.png'), timeout: 90000 });

const shot = await page.evaluate(() => {
  const app = window.__evergreen.app;
  return app.ribbon.items.map((item) => ({
    i: item.index,
    reveal: Number(item.reveal.toFixed(2)),
    opacity: Number(item.opacity.toFixed(2)),
    scale: Number(item.group.scale.x.toFixed(2)),
    front: Number(item.frontFactor.toFixed(2)),
    pos: item.group.position.toArray().map((n) => Number(n.toFixed(2))),
  }));
});
console.log('ITEMS', JSON.stringify(shot, null, 2));
await page.close();

// 移动竖屏：390x844，触屏，验证首屏构图、丝带宽度和星星命中区
const mobile = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
});
mobile.on('pageerror', (e) => console.log('MOBILE PAGEERROR', e.message));
await mobile.goto(`${server.url}/index.html?quality=high&adaptive=0`, {
  waitUntil: 'load',
  timeout: 90000,
});
await mobile.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000 });
await mobile.waitForSelector('#loading.is-done', { timeout: 30000 });
await mobile.waitForFunction(
  () => {
    const el = document.getElementById('loading');
    return !el || parseFloat(getComputedStyle(el).opacity) < 0.02;
  },
  null,
  { timeout: 20000 },
);
await mobile.evaluate(() => {
  window.__evergreen.freeze();
  window.__evergreen.advance(2.0);
});
await mobile.waitForTimeout(400);
console.log('MOBILE', JSON.stringify(await mobile.evaluate(() => ({
  stats: window.__evergreen.stats(),
  act: window.__evergreen.act,
  star: (() => {
    const app = window.__evergreen.app;
    const v = app.star.group.position.clone().project(app.camera);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
  })(),
})), null, 2));
await mobile.screenshot({ path: path.join(ROOT, 'shots', 'v3-probe-mobile.png'), timeout: 90000 });

console.log('LOGS', JSON.stringify(logs, null, 2));
await browser.close();
await server.close();
