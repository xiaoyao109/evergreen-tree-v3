import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const outDir = path.join(root, 'reports', 'v7-audit');
const shotDir = path.join(root, 'shots', 'v7', 'audit');
await mkdir(outDir, { recursive: true });
await mkdir(shotDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'],
});

const cases = [
  { name: 'normal-medium', quality: 'medium', delayA: 0, delayB: 0, abortA: false, abortB: false },
  { name: 'slow-leaf-a5-b10', quality: 'medium', delayA: 5000, delayB: 10000, abortA: false, abortB: false },
  { name: 'leaf-a-404', quality: 'medium', delayA: 0, delayB: 0, abortA: true, abortB: false },
  { name: 'leaf-both-404', quality: 'medium', delayA: 0, delayB: 0, abortA: true, abortB: true },
  { name: 'low-quality', quality: 'low', delayA: 0, delayB: 0, abortA: false, abortB: false },
];

async function snapshot(page) {
  return page.evaluate(() => {
    const app = window.__evergreen.app;
    const stats = window.__evergreen.stats();
    const meshes = [];
    app.tree?.group.traverse((object) => {
      if (!object.isMesh && !object.isInstancedMesh) return;
      const image = object.material?.map?.image;
      meshes.push({
        name: object.name,
        visible: object.visible,
        count: object.count ?? null,
        hasMap: Boolean(object.material?.map),
        mapSize: image ? [image.width, image.height] : null,
        mapSrc: image?.src ? String(image.src).split('/').pop() : null,
      });
    });
    return {
      ready: window.__evergreen.ready,
      mode: window.__evergreen.mode,
      bootPhases: stats.bootPhases,
      textures: stats.textures,
      assets: stats.assets,
      health: stats.health,
      programs: stats.programs,
      drawCalls: stats.drawCalls,
      triangles: stats.triangles,
      points: stats.points,
      loadingVisible: !document.getElementById('loading').classList.contains('is-done'),
      loadingProgress: document.getElementById('loading-bar')?.style.width,
      loadingDetail: document.getElementById('loading-detail')?.textContent,
      treeTextures: stats.treeTextures,
      treeMeshes: meshes,
      errors: stats.errors,
      dpr: stats.dpr,
      size: stats.size,
    };
  });
}

const output = { startedAt: new Date().toISOString(), note: 'Playwright mobile emulation is not a real phone.', cases: {} };

for (const testCase of cases) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const network = [];
  page.on('pageerror', (error) => network.push(`pageerror: ${error.message}`));
  page.on('console', (message) => { if (message.type() === 'error') network.push(`console: ${message.text()}`); });
  page.on('requestfailed', (request) => {
    if (/fir-tuft/.test(request.url())) network.push(`requestfailed: ${request.url()} ${request.failure()?.errorText}`);
  });
  await page.route('**/fir-tuft-a*', async (route) => {
    if (testCase.delayA) await new Promise((resolve) => setTimeout(resolve, testCase.delayA));
    if (testCase.abortA) await route.abort('failed');
    else await route.continue();
  });
  await page.route('**/fir-tuft-b*', async (route) => {
    if (testCase.delayB) await new Promise((resolve) => setTimeout(resolve, testCase.delayB));
    if (testCase.abortB) await route.abort('failed');
    else await route.continue();
  });
  const started = Date.now();
  await page.goto(`http://127.0.0.1:5173/?quality=${testCase.quality}&adaptive=0`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
  const readyAt = Date.now() - started;
  const atReady = await snapshot(page);
  await page.screenshot({ path: path.join(shotDir, `${testCase.name}-ready.png`) });
  await page.waitForTimeout(8000);
  const after = await snapshot(page);
  await page.screenshot({ path: path.join(shotDir, `${testCase.name}-8s.png`) });

  // The tree must be fully covered at the moment the loading veil leaves.
  const a = atReady.treeTextures;
  const crownOk = Boolean(atReady.ready) && a && (
    a.a?.status === 'ready' || a.b?.status === 'ready' || a.fallback?.a || a.fallback?.b
  );
  output.cases[testCase.name] = { readyAt, atReady, after, network, crownOk };
  await context.close();
}

// WebGL context loss / restore.
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('http://127.0.0.1:5173/?quality=medium&adaptive=0', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
  const before = await snapshot(page);
  const lost = await page.evaluate(() => {
    const gl = window.__evergreen.app.renderer.getContext();
    const ext = gl.getExtension('WEBGL_lose_context');
    if (!ext) return { supported: false };
    ext.loseContext();
    return { supported: true };
  });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(shotDir, 'context-lost.png') });
  await page.evaluate(() => {
    const gl = window.__evergreen.app.renderer.getContext();
    gl.getExtension('WEBGL_lose_context')?.restoreContext();
  });
  await page.waitForTimeout(3500);
  const after = await snapshot(page);
  await page.screenshot({ path: path.join(shotDir, 'context-restored.png') });
  output.cases['context-loss'] = { before, lost, after, errors };
  await context.close();
}

// Portrait -> landscape -> portrait.
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:5173/?quality=medium&adaptive=0', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(shotDir, 'landscape.png') });
  const landscape = await page.evaluate(() => window.__evergreen.stats());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(shotDir, 'portrait-again.png') });
  const portrait = await page.evaluate(() => window.__evergreen.stats());
  output.cases['orientation'] = { landscape: { size: landscape.size, dpr: landscape.dpr, errors: landscape.errors }, portrait: { size: portrait.size, dpr: portrait.dpr, errors: portrait.errors } };
  await context.close();
}

await writeFile(path.join(outDir, 'v7-mobile-audit.json'), JSON.stringify(output, null, 2));
console.log(JSON.stringify(Object.fromEntries(Object.entries(output.cases).map(([name, value]) => [name, {
  readyAt: value.readyAt,
  crownOk: value.crownOk,
  treeTextures: value.atReady?.treeTextures ?? value.after?.treeTextures,
  loadingVisibleAtReady: value.atReady?.loadingVisible,
  loadingVisibleAfter: value.after?.loadingVisible,
  errors: value.errors ?? value.after?.errors,
  network: value.network,
  contextLost: value.after?.health?.contextLostCount,
  contextRestored: value.after?.health?.contextRestoredCount,
  landscape: value.landscape,
  portrait: value.portrait,
}])), null, 2));
await browser.close();
