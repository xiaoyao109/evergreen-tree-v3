import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * V6 手机叶片异常诊断：不是只截一张“看起来正常”的图，而是记录
 * 加载遮罩移除的瞬间，核心叶片纹理到底有没有完成解码和上传。
 */
const root = process.cwd();
const outDir = path.join(root, 'reports', 'v7-diagnosis');
await mkdir(outDir, { recursive: true });
await mkdir(path.join(root, 'shots', 'v7'), { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: [
    '--ignore-gpu-blocklist',
    '--enable-gpu-rasterization',
    '--use-angle=d3d11',
    '--autoplay-policy=no-user-gesture-required',
  ],
});

const cases = [
  { name: 'mobile-normal', delayA: 0, delayB: 0, abortA: false, abortB: false },
  { name: 'mobile-delay-a5-b10', delayA: 5000, delayB: 10000, abortA: false, abortB: false },
  { name: 'mobile-abort-a', delayA: 0, delayB: 0, abortA: true, abortB: false },
  { name: 'mobile-abort-both', delayA: 0, delayB: 0, abortA: true, abortB: true },
];

const output = { startedAt: new Date().toISOString(), cases: {} };

for (const testCase of cases) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  page.on('requestfailed', (request) => {
    if (/fir-tuft/.test(request.url())) errors.push(`requestfailed: ${request.url()} ${request.failure()?.errorText}`);
  });

  await page.route('**/fir-tuft-a.png*', async (route) => {
    if (testCase.delayA) await new Promise((resolve) => setTimeout(resolve, testCase.delayA));
    if (testCase.abortA) await route.abort('failed');
    else await route.continue();
  });
  await page.route('**/fir-tuft-b.png*', async (route) => {
    if (testCase.delayB) await new Promise((resolve) => setTimeout(resolve, testCase.delayB));
    if (testCase.abortB) await route.abort('failed');
    else await route.continue();
  });

  const started = Date.now();
  await page.goto('http://127.0.0.1:5173/?quality=medium&adaptive=0', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
  const readyAt = Date.now() - started;
  const atReady = await page.evaluate(() => {
    const app = window.__evergreen.app;
    const stats = window.__evergreen.stats();
    const meshes = [];
    app.tree?.group.traverse((object) => {
      if (!object.isMesh && !object.isInstancedMesh) return;
      const material = object.material;
      const image = material?.map?.image;
      meshes.push({
        name: object.name,
        visible: object.visible,
        count: object.count ?? null,
        hasMap: Boolean(material?.map),
        mapSize: image ? [image.width, image.height] : null,
        mapComplete: image ? Boolean(image.complete) : null,
        mapSrc: image?.src ? String(image.src).split('/').pop() : null,
        materialType: material?.type ?? null,
      });
    });
    return {
      ready: window.__evergreen.ready,
      bootPhases: stats.bootPhases,
      textures: stats.textures,
      programs: stats.programs,
      drawCalls: stats.drawCalls,
      errors: stats.errors,
      loadingVisible: !document.getElementById('loading').classList.contains('is-done'),
      loadingBar: document.getElementById('loading-bar').style.width,
      treeMeshes: meshes,
      treeCounts: {
        cardCount: app.tree?.cardCount,
        sprayCount: app.tree?.sprayCount,
        needleCount: app.tree?.needleCount,
      },
    };
  });
  await page.screenshot({ path: path.join(root, 'shots', 'v7', `diag-v6-${testCase.name}-ready.png`) });

  await page.waitForTimeout(12000);
  const after12s = await page.evaluate(() => {
    const app = window.__evergreen.app;
    const maps = [];
    app.tree?.group.traverse((object) => {
      if (!object.isMesh && !object.isInstancedMesh) return;
      const image = object.material?.map?.image;
      if (image) maps.push({ name: object.name, size: [image.width, image.height], complete: image.complete });
    });
    return {
      textures: window.__evergreen.stats().textures,
      maps,
      errors: window.__evergreen.stats().errors,
    };
  });
  await page.screenshot({ path: path.join(root, 'shots', 'v7', `diag-v6-${testCase.name}-12s.png`) });

  output.cases[testCase.name] = { readyAt, atReady, after12s, errors };
  await context.close();
}

await writeFile(path.join(outDir, 'v6-mobile-diagnosis.json'), JSON.stringify(output, null, 2));
await browser.close();
console.log(JSON.stringify(output, null, 2));
