/**
 * V3 四幕交互验收：真实浏览器 + 真实点击 + 真实截图。
 * 每个断言都对应任务书里的一条验收要求，输出 JSON 供报告引用。
 */
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs/promises';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const CHROME = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const server = await startServer(path.join(ROOT, 'dist'), 4427);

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

const report = { startedAt: new Date().toISOString(), checks: [], errors: [] };
const check = (name, pass, detail) => {
  report.checks.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${detail}` : ''}`);
};

async function openPage(viewport, query = '') {
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: 1,
    isMobile: viewport.width < 600,
    hasTouch: viewport.width < 600,
  });
  page.on('pageerror', (e) => report.errors.push(`pageerror: ${e.message}`));
  page.setDefaultTimeout(90000);
  page.on('console', (m) => {
    if (m.type() === 'error') report.errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${server.url}/index.html?quality=high&adaptive=0${query}`, {
    waitUntil: 'load',
    timeout: 90000,
  });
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
    window.__evergreen.advance(1.6);
  });
  return page;
}

async function starPoint(page) {
  return page.evaluate(() => {
    const app = window.__evergreen.app;
    const v = app.star.group.position.clone().project(app.camera);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
  });
}

async function stats(page) {
  return page.evaluate(() => window.__evergreen.stats());
}

// ---------------- desktop 1440x900 ----------------
const desk = await openPage({ width: 1440, height: 900 });
await desk.screenshot({ path: path.join(ROOT, 'shots', 'v3-act1-sealed.png') });
const s0 = await stats(desk);
check('第一幕：初始无照片', s0.visiblePhotos === 0 && s0.act === 'sealed', `visible=${s0.visiblePhotos}, act=${s0.act}`);
check('第一幕：8 张缩略图已就绪', s0.loaded === 8, `loaded=${s0.loaded}`);
check('第一幕：无运行时错误', s0.errors.length === 0, s0.errors.join('; '));

const sp = await starPoint(desk);
await desk.mouse.click(sp.x, sp.y);
await desk.evaluate(() => window.__evergreen.advance(0.75));
await desk.waitForTimeout(120);
const mid = await stats(desk);
await desk.screenshot({ path: path.join(ROOT, 'shots', 'v3-act2-igniting.png') });
check('第二幕：点星后进入点亮态', ['igniting', 'revealing'].includes(mid.act), `act=${mid.act}`);
check('第二幕：照片开始逐张出现', mid.visiblePhotos > 0 && mid.visiblePhotos < 8, `visible=${mid.visiblePhotos}`);

await desk.evaluate(() => window.__evergreen.advance(3.2));
await desk.waitForTimeout(3800);
const full = await stats(desk);
const eggHidden = await desk.evaluate(() => document.getElementById('egg').getAttribute('aria-hidden'));
await desk.screenshot({ path: path.join(ROOT, 'shots', 'v3-act3-revealed.png') });
check('第三幕：全部照片揭晓', full.visiblePhotos === 8 && full.act === 'open', `visible=${full.visiblePhotos}, act=${full.act}`);
check('第三幕：片尾文案已出现', eggHidden === 'false', `aria-hidden=${eggHidden}`);

const front = await desk.evaluate(() => {
  const items = window.__evergreen.app.ribbon.items
    .map((item) => ({ i: item.index, front: item.frontFactor, pos: window.__evergreen.photoScreenPosition(item.index) }))
    .filter((row) => row.pos.visible)
    .sort((a, b) => b.front - a.front);
  return items[0];
});
check('第三幕：存在可点击的正面照片', Boolean(front), JSON.stringify(front));
if (front) {
  await desk.mouse.click(front.pos.x, front.pos.y);
  await desk.evaluate(() => window.__evergreen.advance(1.1));
  await desk.waitForTimeout(2800);
  const focus = await stats(desk);
  const focusIndex = await desk.evaluate(() => window.__evergreen.focusIndex);
  const captionOpen = await desk.evaluate(() => document.getElementById('caption').getAttribute('aria-hidden'));
  await desk.screenshot({ path: path.join(ROOT, 'shots', 'v3-act4-focus.png') });
  check('第四幕：点击照片进入焦点模式', focus.mode === 'focus' && Number.isFinite(focusIndex), `mode=${focus.mode}, index=${focusIndex}`);
  check('第四幕：说明文字展开', captionOpen === 'false', `aria-hidden=${captionOpen}`);

  await desk.click('#cap-close');
  await desk.evaluate(() => window.__evergreen.advance(0.9));
  await desk.waitForTimeout(2800);
  const back = await stats(desk);
  check('第四幕：可从焦点返回树前', back.mode !== 'focus' && back.act === 'open', `mode=${back.mode}, act=${back.act}`);
}

const sp2 = await starPoint(desk);
await desk.mouse.click(sp2.x, sp2.y);
await desk.evaluate(() => window.__evergreen.advance(2.2));
const closed = await stats(desk);
await desk.screenshot({ path: path.join(ROOT, 'shots', 'v3-act1-returned.png') });
check('第四幕：再次点星可收起回忆', closed.act === 'sealed' && closed.visiblePhotos === 0, `act=${closed.act}, visible=${closed.visiblePhotos}`);
await desk.close();

// ---------------- 可选星环 ----------------
const ring = await openPage({ width: 1440, height: 900 }, '&ring=1');
const ringBtn = await starPoint(ring);
await ring.mouse.click(ringBtn.x, ringBtn.y);
await ring.evaluate(() => window.__evergreen.advance(3.4));
await ring.waitForTimeout(160);
await ring.screenshot({ path: path.join(ROOT, 'shots', 'v3-experiment-ring.png') });
const ringStats = await stats(ring);
check('实验：星环模式可运行', ringStats.act === 'open' && ringStats.halo === true, `act=${ringStats.act}, halo=${ringStats.halo}`);
await ring.close();

// ---------------- 对照：v29 卡片树 ----------------
const card = await openPage({ width: 1440, height: 900 }, '&tree=card');
await card.screenshot({ path: path.join(ROOT, 'shots', 'v3-control-card-tree.png') });
const cardStats = await stats(card);
check('对照：?tree=card 可切回卡片树', cardStats.treeScheme === 'card', `scheme=${cardStats.treeScheme}`);
await card.close();

// ---------------- 移动竖屏 390x844 ----------------
const mob = await openPage({ width: 390, height: 844 });
await mob.screenshot({ path: path.join(ROOT, 'shots', 'v3-mobile-sealed.png') });
const msp = await starPoint(mob);
await mob.touchscreen.tap(msp.x, msp.y);
await mob.evaluate(() => window.__evergreen.advance(0.8));
await mob.waitForTimeout(120);
await mob.screenshot({ path: path.join(ROOT, 'shots', 'v3-mobile-igniting.png') });
await mob.evaluate(() => window.__evergreen.advance(3.2));
await mob.waitForTimeout(3800);
const mFull = await stats(mob);
await mob.screenshot({ path: path.join(ROOT, 'shots', 'v3-mobile-revealed.png') });
check('移动端：点星后照片全部揭晓', mFull.visiblePhotos === 8 && mFull.act === 'open', `visible=${mFull.visiblePhotos}, act=${mFull.act}`);
const mOverflow = await mob.evaluate(() => document.documentElement.scrollWidth - innerWidth);
check('移动端：无横向溢出', mOverflow <= 1, `overflow=${mOverflow}`);

const mCandidates = await mob.evaluate(() => {
  const app = window.__evergreen.app;
  return app.ribbon.items
    .map((item) => {
      const pos = window.__evergreen.photoScreenPosition(item.index);
      const el = pos.visible ? document.elementFromPoint(pos.x, pos.y) : null;
      return {
        i: item.index,
        front: item.frontFactor,
        pos,
        hit: el ? `${el.tagName}#${el.id}.${el.className}` : 'none',
      };
    })
    .filter((row) => row.pos.visible);
});
console.log('MOBILE_CANDIDATES', JSON.stringify(mCandidates, null, 2));
const mFront = mCandidates
  .slice()
  .sort((a, b) => (a.hit === 'CANVAS#scene.' ? -1 : 0) - (b.hit === 'CANVAS#scene.' ? -1 : 0) || b.front - a.front)[0];
if (mFront) {
  await mob.touchscreen.tap(mFront.pos.x, mFront.pos.y);
  await mob.evaluate(() => window.__evergreen.advance(1.1));
  await mob.waitForTimeout(2800);
  const mFocus = await stats(mob);
  const mFocusIndex = await mob.evaluate(() => window.__evergreen.focusIndex);
  await mob.screenshot({ path: path.join(ROOT, 'shots', 'v3-mobile-focus.png') });
  check('移动端：可进入照片焦点', mFocus.mode === 'focus' && Number.isFinite(mFocusIndex), `mode=${mFocus.mode}, index=${mFocusIndex}`);
  if (mFocus.mode === 'focus') {
    await mob.click('#cap-close');
    await mob.evaluate(() => window.__evergreen.advance(0.8));
  }
}
await mob.close();

report.finishedAt = new Date().toISOString();
report.summary = {
  total: report.checks.length,
  passed: report.checks.filter((c) => c.pass).length,
  failed: report.checks.filter((c) => !c.pass).length,
};
await fs.writeFile(path.join(ROOT, 'shots', 'v3-audit.json'), JSON.stringify(report, null, 2));
console.log('SUMMARY', JSON.stringify(report.summary));
console.log('ERRORS', JSON.stringify(report.errors));

await browser.close();
await server.close();
process.exit(report.summary.failed === 0 && report.errors.length === 0 ? 0 : 1);
