import { chromium } from 'playwright-core';
import path from 'node:path';

const root = process.cwd();
const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--use-angle=d3d11'],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
await page.goto('http://127.0.0.1:4173/?quality=low&adaptive=0&bulblights=0', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 90000 });
await page.waitForTimeout(1200);

async function snap(name, setup) {
  await page.evaluate((fn) => {
    const app = window.__evergreen.app;
    if (!app.__saved) {
      app.__saved = {
        hero: app.scene.getObjectByName('tree-contact-shadow'),
        plane: app.ground.group.children.find((o) => o.isMesh && o.geometry?.type === 'PlaneGeometry' && o.geometry.parameters.width === 10.8),
        winter: app.winter.group,
        decor: app.decor.group,
        ground: app.ground.group,
      };
    }
    for (const key of ['hero', 'plane', 'winter', 'decor', 'ground']) app.__saved[key].visible = true;
    // eslint-disable-next-line no-new-func
    new Function('s', fn)(app.__saved);
    app.stopLoop();
    app.camera.position.set(5.8, 9.31, 19.09);
    app.camera.lookAt(0, 4, 0);
    app.camera.updateMatrixWorld(true);
    app.post.render(0.016);
  }, setup);
  await page.screenshot({ path: path.join(root, 'shots', 'v8', 'audit', `debug-${name}.png`) });
}

await snap('base', 's.hero.visible = true;');
await snap('no-hero', 's.hero.visible = false;');
await snap('no-plane', 's.plane.visible = false;');
await snap('no-winter', 's.winter.visible = false;');
await snap('no-decor', 's.decor.visible = false;');
await browser.close();
