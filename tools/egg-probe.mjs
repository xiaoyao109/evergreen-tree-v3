import { chromium } from 'playwright-core';
import path from 'node:path';
import { startServer } from './static-server.mjs';
const ROOT = path.resolve(process.cwd());
const CHROME = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const server = await startServer(path.join(ROOT, 'dist'), 4409);
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--ignore-gpu-blocklist','--disable-gpu-watchdog'] });
const viewportWidth = Number(process.env.PROBE_W) || 1440;
const viewportHeight = Number(process.env.PROBE_H) || 900;
const outputName = process.env.PROBE_OUT || 'egg-probe.png';
const page = await browser.newPage({ viewport: { width: viewportWidth, height: viewportHeight } });
await page.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__evergreen?.ready === true, { timeout: 45000 });
await page.evaluate(() => { window.__evergreen.freeze(); window.__evergreen.app.stopLoop(); window.__evergreen.advance(3.2); });
const point = await page.evaluate(() => {
  const app = window.__evergreen.app;
  const v = app.star.group.position.clone().project(app.camera);
  return { x: (v.x * .5 + .5) * innerWidth, y: (-v.y * .5 + .5) * innerHeight };
});
await page.mouse.click(point.x, point.y);
await page.evaluate(() => window.__evergreen.advance(3.2));
await page.waitForTimeout(1200);
await page.evaluate(() => {
  document.getAnimations({ subtree: true }).forEach((animation) => {
    if (animation.constructor.name !== 'CSSTransition') return;
    try { animation.finish(); } catch { /* ignore */ }
  });
});
const state = await page.evaluate(() => {
  const el = (id) => document.getElementById(id);
  const style = (id) => {
    const s = getComputedStyle(el(id));
    return { opacity: s.opacity, visibility: s.visibility, transform: s.transform, display: s.display, z: s.zIndex };
  };
  return {
    mode: window.__evergreen.mode,
    viewport: [innerWidth, innerHeight],
    camera: {
      fov: window.__evergreen.app.camera.fov,
      aspect: window.__evergreen.app.camera.aspect,
      position: window.__evergreen.app.camera.position.toArray(),
    },
    rig: {
      radius: window.__evergreen.app.cameraRig.radius,
      fov: window.__evergreen.app.cameraRig.fov,
      override: window.__evergreen.app.cameraRig.override,
    },
    egg: {
      strength: window.__evergreen.app.egg.strength,
      target: window.__evergreen.app.egg.target,
    },
    projection: (() => {
      const app = window.__evergreen.app;
      const star = app.star.group.position.clone().project(app.camera);
      const base = app.star.group.position.clone().set(0, 0, 0).project(app.camera);
      return {
        starY: (-star.y * 0.5 + 0.5) * innerHeight,
        baseY: (-base.y * 0.5 + 0.5) * innerHeight,
        normalizedHeight: (base.y - star.y) * 0.5,
      };
    })(),
    eggClass: el('egg').className,
    eggHidden: el('egg').getAttribute('aria-hidden'),
    eggInert: el('egg').inert,
    eggStyle: style('egg'),
    eggCloseOpacity: getComputedStyle(el('egg-close')).opacity,
    masthead: style('masthead'),
    foot: style('foot'),
    hint: style('hint'),
    caption: style('caption'),
    text: el('egg').innerText,
    rect: el('egg').getBoundingClientRect().toJSON(),
  };
});
console.log(JSON.stringify(state, null, 2));
await page.screenshot({ path: path.join(ROOT, 'shots', outputName) });
await browser.close();
await server.close();
