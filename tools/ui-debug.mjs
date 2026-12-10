import { chromium } from 'playwright-core';
import path from 'node:path';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const CHROME = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const server = await startServer(path.join(ROOT, 'dist'), 4429);
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`${server.url}/index.html?quality=high&adaptive=0`, { waitUntil: 'load', timeout: 90000 });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000 });
await page.waitForSelector('#loading.is-done');
await page.waitForTimeout(1800);
console.log('ACT0', await page.evaluate(() => window.__evergreen.act));
await page.evaluate(() => window.__evergreen.triggerStar());
await page.evaluate(() => window.__evergreen.advance(4));
await page.waitForTimeout(2200);
console.log('ACT1', await page.evaluate(() => window.__evergreen.act));
await page.waitForTimeout(1200);
console.log('ANIM', JSON.stringify(await page.evaluate(() => document.getAnimations()
  .filter((a) => a.effect?.target?.id === 'egg' || a.effect?.target?.closest?.('#egg'))
  .map((a) => ({
    prop: a.transitionProperty || a.animationName,
    state: a.playState,
    time: a.currentTime,
    target: a.effect?.target?.className,
  }))), null, 2));
console.log('EGG', JSON.stringify(await page.evaluate(() => {
  const el = document.getElementById('egg');
  const cs = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  const line = el.querySelector('.egg-line');
  return {
    cls: el.className,
    aria: el.getAttribute('aria-hidden'),
    inert: el.inert,
    opacity: cs.opacity,
    display: cs.display,
    visibility: cs.visibility,
    zIndex: cs.zIndex,
    rect: { x: r.x, y: r.y, w: r.width, h: r.height },
    text: el.innerText,
    lineColor: line ? getComputedStyle(line).color : null,
    lineOpacity: line ? getComputedStyle(line).opacity : null,
    lineRect: line ? (() => { const q = line.getBoundingClientRect(); return { x: q.x, y: q.y, w: q.width, h: q.height }; })() : null,
    hit: (() => { const q = line.getBoundingClientRect(); const e = document.elementFromPoint(q.x + 10, q.y + 10); return e ? `${e.tagName}#${e.id}.${e.className}` : 'none'; })(),
  };
}), null, 2));
await page.screenshot({ path: path.join(ROOT, 'shots', 'debug-egg.png') });
await browser.close();
await server.close();
