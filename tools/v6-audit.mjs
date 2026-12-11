import { chromium } from 'playwright-core';
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
await mkdir(path.join(root, 'reports'), { recursive: true });
const results = { startedAt: new Date().toISOString(), desktop: {}, mobile: {}, blocked: {}, failedAudio: {}, errors: [] };
const executablePath = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';

function collect(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: [
    '--ignore-gpu-blocklist',
    '--enable-gpu-rasterization',
    '--use-angle=d3d11',
    '--autoplay-policy=no-user-gesture-required',
    '--force-device-scale-factor=1',
  ],
});

// ---------- 桌面 1280 × 800：完整 12 张照片流程 ----------
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = collect(page);
  await page.goto('http://127.0.0.1:5173/?quality=high&adaptive=0', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(1200);
  const initial = await page.evaluate(() => ({
    music: window.__evergreen.musicState(),
    photos: window.__evergreen.app.photos.map((p) => ({ file: p.file, title: p.title, aspect: p.aspect })),
    render: window.__evergreen.stats(),
  }));

  await page.mouse.click(640, 62);
  await page.waitForTimeout(700);
  const opened = await page.evaluate(() => ({ act: window.__evergreen.act, music: window.__evergreen.musicState() }));
  if (opened.act === 'sealed') await page.evaluate(() => window.__evergreen.triggerStar());
  await page.waitForTimeout(9000);

  const titles = [];
  for (let index = 0; index < 12; index += 1) {
    await page.evaluate((i) => window.__evergreen.focusPhoto(i), index);
    await page.waitForTimeout(300);
    titles.push(await page.evaluate(() => ({
      index: document.getElementById('viewer-index').textContent,
      title: document.getElementById('viewer-title').textContent,
      meta: document.getElementById('viewer-meta').textContent,
      note: document.getElementById('viewer-note').textContent,
      open: document.getElementById('photo-viewer').classList.contains('is-open'),
    })));
  }

  // 连续换页与音乐连续性。
  await page.evaluate(() => window.__evergreen.focusPhoto(0));
  await page.waitForTimeout(900);
  const t0 = await page.evaluate(() => window.__evergreen.musicState().currentTime);
  const seen = [];
  for (let step = 0; step < 12; step += 1) {
    seen.push(await page.locator('#viewer-index').textContent());
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(120);
  }
  const focusAfter = await page.evaluate(() => ({
    index: document.getElementById('viewer-index').textContent,
    music: window.__evergreen.musicState(),
    mastOpacity: getComputedStyle(document.querySelector('.masthead')).opacity,
    viewerOpacity: getComputedStyle(document.getElementById('photo-viewer')).opacity,
  }));

  await page.evaluate(() => window.__evergreen.closeFocus());
  await page.waitForTimeout(2500);
  const afterCloseFocus = await page.evaluate(() => window.__evergreen.musicState());
  await page.evaluate(() => window.__evergreen.exitEgg());
  await page.waitForTimeout(3000);
  const closed = await page.evaluate(() => ({ act: window.__evergreen.act, music: window.__evergreen.musicState() }));

  // 快速重复触发：只验证最终状态与音乐轨道一致，不要求固定开/关。
  const rapid = [];
  for (let i = 0; i < 8; i += 1) {
    await page.evaluate(() => window.__evergreen.triggerStar());
    rapid.push(await page.evaluate(() => ({ act: window.__evergreen.act, track: window.__evergreen.musicState().currentTrack })));
    await page.waitForTimeout(70);
  }
  await page.waitForTimeout(1800);
  const afterRapid = await page.evaluate(() => ({ act: window.__evergreen.act, music: window.__evergreen.musicState() }));

  // 关闭声音后重新开启，当前场景应恢复 memory 而不是圣诞。
  if (afterRapid.act === 'sealed') await page.evaluate(() => window.__evergreen.triggerStar());
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__evergreen.toggleSound());
  await page.waitForTimeout(500);
  const muted = await page.evaluate(() => ({ music: window.__evergreen.musicState(), label: document.querySelector('.sound-label').textContent }));
  await page.evaluate(() => window.__evergreen.toggleSound());
  await page.waitForTimeout(1400);
  const unmuted = await page.evaluate(() => ({ music: window.__evergreen.musicState(), label: document.querySelector('.sound-label').textContent }));

  // 后台/前台。
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(400);
  const hidden = await page.evaluate(() => window.__evergreen.musicState());
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(1200);
  const visible = await page.evaluate(() => window.__evergreen.musicState());

  // 信件。
  await page.evaluate(() => window.__evergreen.openLetter());
  await page.waitForTimeout(800);
  const letter = await page.evaluate(() => ({
    open: document.getElementById('letter').classList.contains('is-open'),
    paragraphs: document.querySelectorAll('#letter-body p').length,
    music: window.__evergreen.musicState(),
  }));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const letterClosed = await page.evaluate(() => !document.getElementById('letter').classList.contains('is-open'));

  results.desktop = {
    initial, opened, titles, seen, focusAfter, t0,
    afterCloseFocus, closed, rapid, afterRapid, muted, unmuted, hidden, visible, letter, letterClosed, errors,
  };
  await context.close();
}

// ---------- 移动端 390 × 844：焦点、方向键/滑动、信件 ----------
{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const errors = collect(page);
  await page.goto('http://127.0.0.1:5173/?quality=medium&adaptive=0', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => { window.__evergreen.triggerStar(); window.__evergreen.advance(6); });
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__evergreen.focusPhoto(0));
  await page.waitForTimeout(1500);
  const layout = await page.evaluate(() => {
    const image = document.getElementById('viewer-image').getBoundingClientRect();
    const frame = document.querySelector('.viewer-frame').getBoundingClientRect();
    const caption = document.querySelector('.viewer-caption').getBoundingClientRect();
    return {
      image: { w: image.width, h: image.height, top: image.top, bottom: image.bottom },
      frame: { w: frame.width, h: frame.height, top: frame.top, bottom: frame.bottom },
      caption: { w: caption.width, h: caption.height, top: caption.top },
      overflow: document.documentElement.scrollWidth > innerWidth,
    };
  });
  await page.screenshot({ path: 'shots/v6-mobile-audit.png' });

  const client = await context.newCDPSession(page);
  const beforeSwipe = await page.locator('#viewer-index').textContent();
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y: 400 }] });
  for (const x of [260, 210, 150, 100]) {
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: 400 }] });
    await page.waitForTimeout(35);
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(500);
  const afterSwipe = await page.locator('#viewer-index').textContent();

  await page.evaluate(() => window.__evergreen.openLetter());
  await page.waitForTimeout(700);
  const letter = await page.evaluate(() => ({
    open: document.getElementById('letter').classList.contains('is-open'),
    rect: document.querySelector('.letter-card').getBoundingClientRect().toJSON(),
    scrollable: document.querySelector('.letter-body').scrollHeight >= document.querySelector('.letter-body').clientHeight,
  }));
  results.mobile = { layout, beforeSwipe, afterSwipe, letter, errors };
  await context.close();
}

// ---------- 自动播放受阻：必须用不带 autoplay 放行参数的独立浏览器 ----------
{
  const blockedBrowser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--ignore-gpu-blocklist', '--use-angle=d3d11'],
  });
  const context = await blockedBrowser.newContext({ viewport: { width: 1000, height: 700 } });
  const page = await context.newPage();
  const errors = collect(page);
  await page.goto('http://127.0.0.1:5173/?quality=high&adaptive=0', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(1200);
  const before = await page.evaluate(() => ({
    music: window.__evergreen.musicState(),
    cueVisible: !document.getElementById('sound-cue').hidden,
    label: document.querySelector('.sound-label').textContent,
  }));
  await page.click('#sound-cue');
  await page.waitForTimeout(1800);
  const after = await page.evaluate(() => ({
    music: window.__evergreen.musicState(),
    cueVisible: !document.getElementById('sound-cue').hidden,
    label: document.querySelector('.sound-label').textContent,
  }));
  results.blocked = { before, after, errors };
  await context.close();
  await blockedBrowser.close();
}

// ---------- 音频加载失败：不能假装播放 ----------
{
  const context = await browser.newContext({ viewport: { width: 1000, height: 700 } });
  const page = await context.newPage();
  const errors = collect(page);
  await context.route('**/*.m4a', (route) => route.abort());
  await page.goto('http://127.0.0.1:5173/?quality=high&adaptive=0', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  const failed = await page.evaluate(() => ({
    music: window.__evergreen.musicState(),
    label: document.querySelector('.sound-label').textContent,
    cueVisible: !document.getElementById('sound-cue').hidden,
  }));
  results.failedAudio = { failed, errors };
  await context.close();
}

results.finishedAt = new Date().toISOString();
await writeFile(path.join(root, 'reports', 'v6-audit.json'), `${JSON.stringify(results, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({
  desktopErrors: results.desktop.errors,
  mobileErrors: results.mobile.errors,
  desktop: {
    initialAct: results.desktop.initial.music.scene,
    initialTrack: results.desktop.initial.music.currentTrack,
    photoCount: results.desktop.initial.photos.length,
    uniqueTitles: new Set(results.desktop.titles.map((item) => item.title)).size,
    allViewerOpen: results.desktop.titles.every((item) => item.open),
    focusTrack: results.desktop.focusAfter.music.currentTrack,
    focusIndex: results.desktop.focusAfter.index,
    mastOpacity: results.desktop.focusAfter.mastOpacity,
    viewerOpacity: results.desktop.focusAfter.viewerOpacity,
    closedAct: results.desktop.closed.act,
    closedTrack: results.desktop.closed.music.currentTrack,
    mutedTrack: results.desktop.muted.music.currentTrack,
    unmutedTrack: results.desktop.unmuted.music.currentTrack,
    hidden: results.desktop.hidden.hidden,
    hiddenPlaying: results.desktop.hidden.playing,
    visiblePlaying: results.desktop.visible.playing,
    letterOpen: results.desktop.letter.open,
    letterClosed: results.desktop.letterClosed,
    rapidActs: results.desktop.rapid.map((item) => item.act),
    afterRapid: { act: results.desktop.afterRapid.act, track: results.desktop.afterRapid.music.currentTrack },
  },
  mobile: {
    layout: results.mobile.layout,
    swipe: [results.mobile.beforeSwipe, results.mobile.afterSwipe],
    letter: results.mobile.letter,
  },
  blocked: {
    before: { blocked: results.blocked.before.music.blocked, playing: results.blocked.before.music.playing, cue: results.blocked.before.cueVisible, label: results.blocked.before.label },
    after: { blocked: results.blocked.after.music.blocked, playing: results.blocked.after.music.playing, cue: results.blocked.after.cueVisible, label: results.blocked.after.label },
  },
  failedAudio: {
    error: results.failedAudio.failed.music.error,
    playing: results.failedAudio.failed.music.playing,
    label: results.failedAudio.failed.label,
  },
}, null, 2));
await browser.close();
