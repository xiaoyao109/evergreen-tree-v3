/**
 * V4 交互与 12 张照片验收：真实浏览器、真实点击、真实截图。
 * 与 V3 审计的区别：
 *  - V4 只显示朝向相机的照片，因此“全部揭晓”以 ribbon.revealed 为准，
 *    不再要求 12 张同时出现在正面视野；
 *  - 逐张调用 focusPhoto，确认每一张都能进入焦点模式；
 *  - 额外跑 24 张压力模式，验证资源与时间线稳定。
 */
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const WINDOWS_CHROME = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const CHROME = process.env.CHROME_PATH || (existsSync(WINDOWS_CHROME) ? WINDOWS_CHROME : '/usr/local/bin/chromium');
const server = await startServer(path.join(ROOT, 'dist'), 4428);
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'],
});

const report = { startedAt: new Date().toISOString(), chrome: CHROME, checks: [], errors: [] };
const check = (name, pass, detail) => {
  report.checks.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${detail}` : ''}`);
};

async function openPage(viewport, query = '') {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, isMobile: viewport.width < 600, hasTouch: viewport.width < 600 });
  page.on('pageerror', (e) => report.errors.push(`pageerror: ${e.message}`));
  page.setDefaultTimeout(120000);
  page.on('console', (m) => { if (m.type() === 'error') report.errors.push(`console: ${m.text()}`); });
  await page.goto(`${server.url}/index.html?quality=high&adaptive=0${query}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000, polling: 300 });
  await page.waitForSelector('#loading.is-done', { timeout: 30000 });
  await page.evaluate(() => { window.__evergreen.freeze(); window.__evergreen.advance(1.2); });
  return page;
}

async function stats(page) { return page.evaluate(() => window.__evergreen.stats()); }
async function starPoint(page) {
  return page.evaluate(() => {
    const app = window.__evergreen.app;
    const v = app.star.group.position.clone().project(app.camera);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
  });
}

async function revealByClick(page) {
  const sp = await starPoint(page);
  await page.mouse.click(sp.x, sp.y);
  await page.evaluate(() => window.__evergreen.advance(6.2));
  await page.waitForTimeout(1200);
  return stats(page);
}

const desk = await openPage({ width: 900, height: 620 });
const d0 = await stats(desk);
check('桌面：12 张照片全部加载', d0.loaded === 12 && d0.photos === 12, `loaded=${d0.loaded}, photos=${d0.photos}`);
check('桌面：封印态无照片', d0.visiblePhotos === 0 && d0.act === 'sealed', `visible=${d0.visiblePhotos}, act=${d0.act}`);
check('桌面：无运行时错误', d0.errors.length === 0, d0.errors.join('; '));
await desk.screenshot({ path: path.join(ROOT, 'shots', 'v4-e2e-desktop-sealed.png') });

const d1 = await revealByClick(desk);
check('桌面：点星后全部照片进入已揭晓状态', d1.revealed === true && d1.act === 'open', `revealed=${d1.revealed}, act=${d1.act}`);
check('桌面：正面同时可见的照片不少于 4 张', d1.visiblePhotos >= 4, `visible=${d1.visiblePhotos}`);
await desk.screenshot({ path: path.join(ROOT, 'shots', 'v4-e2e-desktop-open.png') });

let focusOk = 0;
for (let i = 0; i < 12; i += 1) {
  await desk.evaluate((index) => window.__evergreen.focusPhoto(index), i);
  await desk.evaluate(() => window.__evergreen.advance(1.8));
  await desk.waitForTimeout(250);
  const f = await stats(desk);
  const caption = await desk.evaluate(() => document.getElementById('caption')?.getAttribute('aria-hidden'));
  if (f.mode === 'focus' && caption === 'false') focusOk += 1;
  await desk.evaluate(() => window.__evergreen.closeFocus());
  await desk.evaluate(() => window.__evergreen.advance(1.0));
}
check('桌面：12 张照片均可逐张进入焦点模式', focusOk === 12, `focusOk=${focusOk}/12`);

await desk.close();
const mobile = await openPage({ width: 390, height: 844 });
const m0 = await stats(mobile);
check('手机：12 张照片全部加载', m0.loaded === 12 && m0.photos === 12, `loaded=${m0.loaded}, photos=${m0.photos}`);
await mobile.screenshot({ path: path.join(ROOT, 'shots', 'v4-e2e-mobile-sealed.png') });
const m1 = await revealByClick(mobile);
check('手机：点星后全部照片进入已揭晓状态', m1.revealed === true && m1.act === 'open', `revealed=${m1.revealed}, act=${m1.act}`);
check('手机：正面同时可见的照片不少于 2 张', m1.visiblePhotos >= 2, `visible=${m1.visiblePhotos}`);
await mobile.screenshot({ path: path.join(ROOT, 'shots', 'v4-e2e-mobile-open.png') });
let mobileFocus = 0;
for (let i = 0; i < 12; i += 1) {
  await mobile.evaluate((index) => window.__evergreen.focusPhoto(index), i);
  await mobile.evaluate(() => window.__evergreen.advance(1.8));
  await mobile.waitForTimeout(200);
  const f = await stats(mobile);
  if (f.mode === 'focus') mobileFocus += 1;
  await mobile.evaluate(() => window.__evergreen.closeFocus());
  await mobile.evaluate(() => window.__evergreen.advance(1.0));
}
check('手机：12 张照片均可逐张进入焦点模式', mobileFocus === 12, `focusOk=${mobileFocus}/12`);

await mobile.close();
const stress = await openPage({ width: 900, height: 620 }, '&photos=24&stress=1');
const s0 = await stats(stress);
const s1 = await revealByClick(stress);
check('压力：24 张照片全部加载', s0.loaded === 24 && s0.photos === 24, `loaded=${s0.loaded}, photos=${s0.photos}`);
check('压力：24 张时间线走完且无错误', s1.revealed === true && s1.errors.length === 0, `revealed=${s1.revealed}, errors=${s1.errors.length}`);
check('压力：draw calls 不超过 260', s1.drawCalls <= 260, `drawCalls=${s1.drawCalls}, tri=${s1.triangles}, tex=${s1.textures}`);
await stress.screenshot({ path: path.join(ROOT, 'shots', 'v4-e2e-stress24.png') });

report.summary = {
  desktop: d1, mobile: m1, stress: s1,
  passed: report.checks.filter((c) => c.pass).length,
  total: report.checks.length,
};
await fs.mkdir(path.join(ROOT, 'reports'), { recursive: true });
await fs.writeFile(path.join(ROOT, 'reports', 'v4-e2e.json'), JSON.stringify(report, null, 2));
console.log(`SUMMARY ${report.summary.passed}/${report.summary.total}`);
await browser.close();
await server.close?.();
process.exit(report.summary.passed === report.summary.total && report.errors.length === 0 ? 0 : 1);
