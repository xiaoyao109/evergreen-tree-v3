import { chromium } from 'playwright-core';
import { mkdir, rename, readdir } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const out = path.join(root, 'shots', 'v8', 'final');
const rawVideoDir = path.join(out, 'video-raw');
await mkdir(out, { recursive: true });
await mkdir(rawVideoDir, { recursive: true });

const chrome = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const args = [
  '--ignore-gpu-blocklist',
  '--enable-gpu-rasterization',
  '--use-angle=d3d11',
  '--autoplay-policy=no-user-gesture-required',
];
const browser = await chromium.launch({ executablePath: chrome, headless: true, args });

const mobileContext = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent:
    'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.47',
});

async function boot(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
  await page.evaluate(() => {
    const rig = window.__evergreen.app.cameraRig;
    rig.autoRotate = false;
  });
  await page.waitForTimeout(1200);
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(out, name), timeout: 120000 });
  console.log('shot', name);
}

// 1. Mobile low / high / lights off
let page = await mobileContext.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await boot(page, 'http://127.0.0.1:4173/?quality=low&adaptive=0');
await shot(page, 'mobile-low-sealed.png');

await boot(page, 'http://127.0.0.1:4173/?quality=high&adaptive=0');
await shot(page, 'mobile-high-sealed.png');

await boot(page, 'http://127.0.0.1:4173/?quality=low&adaptive=0&bulblights=0');
await shot(page, 'mobile-low-lights-off.png');
await page.close();

// 2. Magic stages on mobile low
page = await mobileContext.newPage();
await boot(page, 'http://127.0.0.1:4173/?quality=low&adaptive=0');
await page.evaluate(() => window.__evergreen.triggerStar());
await page.waitForTimeout(380);
await shot(page, 'mobile-magic-charge.png');
await page.waitForTimeout(550);
await shot(page, 'mobile-magic-burst.png');
await page.waitForTimeout(1100);
await shot(page, 'mobile-magic-flow.png');
await page.waitForTimeout(1500);
await shot(page, 'mobile-magic-photos.png');
await page.waitForTimeout(3600);
await shot(page, 'mobile-magic-open.png');
console.log('magic state', await page.evaluate(() => window.__evergreen.stats().act));
await page.close();

// 3. Letter themes on desktop, plus mobile letter
const desktopContext = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  deviceScaleFactor: 1,
});
for (const theme of ['ivory', 'midnight', 'memoir']) {
  const p = await desktopContext.newPage();
  await boot(p, `http://127.0.0.1:4173/?quality=high&letter=${theme}`);
  await p.evaluate(() => window.__evergreen.app.letter.show());
  await p.waitForTimeout(700);
  await shot(p, `letter-${theme}-envelope.png`);
  await p.click('#letter-seal');
  await p.waitForTimeout(380);
  await shot(p, `letter-${theme}-opening.png`);
  await p.waitForTimeout(2200);
  await shot(p, `letter-${theme}-reading.png`);
  await p.close();
}

page = await mobileContext.newPage();
await boot(page, 'http://127.0.0.1:4173/?quality=low&letter=ivory');
await page.evaluate(() => window.__evergreen.app.letter.show());
await page.waitForTimeout(700);
await shot(page, 'mobile-letter-envelope.png');
await page.click('#letter-seal');
await page.waitForTimeout(380);
await shot(page, 'mobile-letter-opening.png');
await page.waitForTimeout(2200);
await shot(page, 'mobile-letter-reading.png');
await page.evaluate(() => {
  document.getElementById('letter-paper').scrollTop = 520;
});
await page.waitForTimeout(300);
await shot(page, 'mobile-letter-scrolled.png');
console.log(
  'letter metrics',
  await page.evaluate(() => {
    const paper = document.getElementById('letter-paper');
    return {
      scrollHeight: paper.scrollHeight,
      clientHeight: paper.clientHeight,
      scrollWidth: paper.scrollWidth,
      clientWidth: paper.clientWidth,
      stage: document.getElementById('letter').dataset.stage,
    };
  }),
);
await page.close();

// 4. Desktop sealed + lights off + cabin close-up
page = await desktopContext.newPage();
await boot(page, 'http://127.0.0.1:4173/?quality=high&adaptive=0');
await shot(page, 'desktop-high-sealed.png');
await page.close();

page = await desktopContext.newPage();
await boot(page, 'http://127.0.0.1:4173/?quality=high&adaptive=0&bulblights=0');
await shot(page, 'desktop-high-lights-off.png');
await page.close();

page = await desktopContext.newPage();
await boot(page, 'http://127.0.0.1:4173/?quality=high&adaptive=0');
await page.evaluate(() => {
  document.querySelectorAll('.masthead,.foot,.hint,.sound-cluster,.settings,.star-key,.letter-open')
    .forEach((el) => { el.style.visibility = 'hidden'; });
  const rig = window.__evergreen.app.cameraRig;
  rig.autoRotate = false;
  rig.target.set(-12.2, 2.35, -18.0);
  rig.theta = 0.67;
  rig.thetaGoal = 0.67;
  rig.phi = 1.46;
  rig.phiGoal = 1.46;
  rig.radius = 9.2;
  rig.radiusGoal = 9.2;
});
await page.waitForTimeout(1600);
await shot(page, 'desktop-cabin-closeup.png');
await page.close();

// 5. Static fallback + standalone diag
page = await mobileContext.newPage();
await page.goto('http://127.0.0.1:4173/?fallback=1', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1500);
await shot(page, 'mobile-fallback-card.png');
await page.close();

page = await mobileContext.newPage();
await page.goto('http://127.0.0.1:4173/diag.html', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1200);
await shot(page, 'mobile-diag-standalone.png');
await page.close();

// 6. V7 / V8 same-viewport comparison
async function compareOne(context, url, label) {
  const p = await context.newPage();
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 }).catch(() => {});
  await p.evaluate(() => {
    const rig = window.__evergreen?.app?.cameraRig;
    if (rig) {
      rig.autoRotate = false;
      rig.theta = 0.22;
      rig.thetaGoal = 0.22;
    }
  });
  await p.waitForTimeout(1200);
  await shot(p, `${label}.png`);
  const stats = await p.evaluate(() => window.__evergreen?.stats?.() ?? null);
  console.log(label, stats ? { dc: stats.drawCalls, tri: stats.triangles } : 'no stats');
  await p.close();
}

const compareMobile = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent:
    'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
});
await compareOne(compareMobile, 'http://127.0.0.1:4175/v7/', 'compare-mobile-v7');
await compareOne(compareMobile, 'http://127.0.0.1:4173/?quality=low&adaptive=0', 'compare-mobile-v8');
await compareMobile.close();

const compareDesktop = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
});
await compareOne(compareDesktop, 'http://127.0.0.1:4175/v7/?quality=high', 'compare-desktop-v7');
await compareOne(compareDesktop, 'http://127.0.0.1:4173/?quality=high&adaptive=0', 'compare-desktop-v8');
await compareDesktop.close();

// 7. Magic video on mobile, raw webm; audio is muxed later with ffmpeg
const videoContext = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
  recordVideo: { dir: rawVideoDir, size: { width: 390, height: 844 } },
  userAgent:
    'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.47',
});
const vp = await videoContext.newPage();
await boot(vp, 'http://127.0.0.1:4173/?quality=low&adaptive=0');
await vp.waitForTimeout(1200);
await vp.evaluate(() => window.__evergreen.triggerStar());
await vp.waitForTimeout(7600);
await vp.close();
await videoContext.close();

const files = await readdir(rawVideoDir);
const raw = files.find((f) => f.endsWith('.webm'));
if (raw) {
  await rename(path.join(rawVideoDir, raw), path.join(out, 'magic-mobile-raw.webm'));
  console.log('video', path.join(out, 'magic-mobile-raw.webm'));
}

await browser.close();
console.log('done');
