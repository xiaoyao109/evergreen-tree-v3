import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const images = path.join(root, 'docs', 'images');
const shots = path.join(root, 'shots', 'v7', 'hero');
await mkdir(images, { recursive: true });
await mkdir(shots, { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'],
});

async function capture({ name, viewport, dpr, mobile, quality, action }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: dpr, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(`http://127.0.0.1:5173/?quality=${quality}&adaptive=0`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(900);
  if (action === 'open') {
    await page.evaluate(() => { window.__evergreen.app.stopLoop(); window.__evergreen.triggerStar(); window.__evergreen.advance(7.2); });
    await page.waitForTimeout(300);
  }
  const canvas = page.locator('canvas').first();
  await page.addStyleTag({ content: '#masthead,#hint,.sound-cluster,#sound-cue,#foot,#star-key,#loading,#caption,#egg,#photo-viewer,#letter,.focus-veil,.focus-warm{opacity:0!important;visibility:hidden!important}' });
  await page.waitForTimeout(120);
  await canvas.screenshot({ path: path.join(shots, `${name}.png`) });
  const state = await page.evaluate(() => window.__evergreen.stats());
  await context.close();
  return { name, errors, state };
}

const results = [];
results.push(await capture({
  name: 'v7-desktop-sealed',
  viewport: { width: 1440, height: 900 },
  dpr: 1,
  mobile: false,
  quality: 'high',
}));
results.push(await capture({
  name: 'v7-desktop-open',
  viewport: { width: 1440, height: 900 },
  dpr: 1,
  mobile: false,
  quality: 'high',
  action: 'open',
}));
results.push(await capture({
  name: 'v7-mobile-sealed',
  viewport: { width: 390, height: 844 },
  dpr: 3,
  mobile: true,
  quality: 'low',
}));
results.push(await capture({
  name: 'v7-mobile-open',
  viewport: { width: 390, height: 844 },
  dpr: 3,
  mobile: true,
  quality: 'low',
  action: 'open',
}));

for (const name of ['v7-desktop-sealed', 'v7-desktop-open', 'v7-mobile-sealed', 'v7-mobile-open']) {
  await sharp(path.join(shots, `${name}.png`)).png().toFile(path.join(images, `${name}.png`));
}

// Clean hero plates for the loading poster and the static greeting card.
await sharp(path.join(shots, 'v7-mobile-sealed.png'))
  .resize({ width: 1170 })
  .webp({ quality: 88, effort: 6 })
  .toFile(path.join(root, 'public', 'loading-poster.webp'));
await sharp(path.join(shots, 'v7-desktop-sealed.png'))
  .resize({ width: 1600 })
  .webp({ quality: 88, effort: 6 })
  .toFile(path.join(root, 'public', 'fallback-scene.webp'));

await writeFile(path.join(root, 'reports', 'v7-hero-shots.json'), JSON.stringify(results.map((r) => ({
  name: r.name,
  errors: r.errors,
  drawCalls: r.state.drawCalls,
  triangles: r.state.triangles,
  programs: r.state.programs,
  firstFrameAt: r.state.firstFrameAt,
  textureReadyAt: r.state.textures?.readyAt,
})), null, 2));

console.log(JSON.stringify(results.map((r) => ({
  name: r.name,
  errors: r.errors,
  drawCalls: r.state.drawCalls,
  triangles: r.state.triangles,
  programs: r.state.programs,
  firstFrameAt: r.state.firstFrameAt,
  textureReadyAt: r.state.textures?.readyAt,
})), null, 2));
await browser.close();
