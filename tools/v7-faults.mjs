import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';

const outDir = 'reports/v7-faults';
await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'],
});

async function mobilePage(extra = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    ...extra,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error.message)));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text().slice(0, 240)); });
  return { context, page, errors };
}

const results = {};

// 1. 强制 Shader 编译失败：验证首屏仍能降级并移除遮罩。
{
  const { context, page, errors } = await mobilePage();
  await page.goto('http://127.0.0.1:4173/?quality=low&adaptive=0&shaderfail=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(1400);
  const stats = await page.evaluate(() => window.__evergreen.stats());
  await page.screenshot({ path: 'shots/v7/audit/shaderfail.png' });
  results.shaderfail = {
    ready: stats.ready,
    loadingVisible: stats.loading.visible,
    treeTextures: stats.treeTextures,
    shaderCompileErrors: stats.health.events.filter((event) => event.type === 'shader-compile-error'),
    errors,
  };
  await context.close();
}

// 2. 回忆音轨延迟 6 秒：视觉不等待音频，BGM 不应进入错误状态。
{
  const { context, page, errors } = await mobilePage();
  await page.route('**/memory-nocturne-*.m4a', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 6000));
    await route.continue();
  });
  await page.goto('http://127.0.0.1:4173/?quality=low&adaptive=0', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
  await page.evaluate(() => window.__evergreen.triggerStar());
  await page.waitForTimeout(8000);
  const stats = await page.evaluate(() => window.__evergreen.stats());
  await page.screenshot({ path: 'shots/v7/audit/memory-delay.png' });
  results.memoryDelay = {
    musicScene: stats.music?.scene,
    musicEnabled: stats.music?.enabled,
    act: stats.act,
    errors,
  };
  await context.close();
}

// 3. 第一张照片缩略图失败：应回退到原图，而不是让相框空白。
{
  const { context, page, errors } = await mobilePage();
  let blocked = false;
  await page.route('**/*.jpg', async (route) => {
    const url = route.request().url();
    if (!blocked && url.includes('01-winter-window')) {
      blocked = true;
      await route.abort();
      return;
    }
    await route.continue();
  });
  await page.goto('http://127.0.0.1:4173/?quality=low&adaptive=0', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
  await page.evaluate(() => window.__evergreen.triggerStar());
  await page.waitForTimeout(4300);
  await page.screenshot({ path: 'shots/v7/audit/thumb-fallback.png' });
  const stats = await page.evaluate(() => window.__evergreen.stats());
  results.thumbFallback = {
    blocked,
    loaded: stats.loaded,
    visiblePhotos: stats.visiblePhotos,
    errors,
  };
  await context.close();
}

// 4. 魔法动画期间快速重复点星：不应重复叠加到崩溃。
{
  const { context, page, errors } = await mobilePage();
  await page.goto('http://127.0.0.1:4173/?quality=low&adaptive=0', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
  await page.evaluate(() => window.__evergreen.triggerStar());
  await page.waitForTimeout(120);
  await page.evaluate(() => window.__evergreen.triggerStar());
  await page.waitForTimeout(8000);
  const stats = await page.evaluate(() => window.__evergreen.stats());
  await page.screenshot({ path: 'shots/v7/audit/rapid-star.png' });
  results.rapidStar = {
    act: stats.act,
    musicScene: stats.music?.scene,
    errors,
  };
  await context.close();
}

await writeFile('reports/v7-faults.json', JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
await browser.close();
