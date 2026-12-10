import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from './static-server.mjs';

const ROOT = path.resolve(process.cwd());
const SHOTS = path.join(ROOT, 'shots');
const CHROME = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const results = [];
const screenshots = [];

function assert(condition, message, detail = '') {
  if (!condition) throw new Error(`${message}${detail ? ` :: ${detail}` : ''}`);
  results.push({ ok: true, message });
}

async function boot(context, query = 'quality=high&adaptive=0') {
  const page = await context.newPage();
  const logs = [];
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) logs.push(`[${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => logs.push(`[pageerror] ${error.message}`));
  page.on('requestfailed', (request) => logs.push(`[requestfailed] ${request.url()} ${request.failure()?.errorText}`));
  await page.goto(`${globalThis.baseUrl}/index.html?${query}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__evergreen?.ready === true, { timeout: 45000 });
  await page.evaluate(() => {
    window.__evergreen.freeze();
    window.__evergreen.app.stopLoop();
    window.__evergreen.advance(3.2);
  });
  page.__logs = logs;
  return page;
}

async function screenshot(page, name) {
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    document.getAnimations({ subtree: true }).forEach((animation) => {
      if (animation.constructor.name !== 'CSSTransition') return;
      try { animation.finish(); } catch { /* ignore */ }
    });
  });
  const file = path.join(SHOTS, `audit-${name}.png`);
  await page.screenshot({ path: file, timeout: 90000 });
  screenshots.push(name);
  return file;
}

const server = await startServer(path.join(ROOT, 'dist'), 4405);
globalThis.baseUrl = server.url;

function launchBrowser() {
  return chromium.launch({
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
}

let browser = await launchBrowser();

try {
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await boot(desktop);

  // --- stateless inspection
  const initial = await page.evaluate(() => ({
    mode: window.__evergreen.mode,
    stats: window.__evergreen.stats(),
    capHidden: document.getElementById('caption').getAttribute('aria-hidden'),
    capInert: document.getElementById('caption').inert,
    eggInert: document.getElementById('egg').inert,
    starKeyEvents: getComputedStyle(document.getElementById('star-key')).pointerEvents,
    starKeyVisible: getComputedStyle(document.getElementById('star-key')).display,
    loadingPointer: getComputedStyle(document.getElementById('loading')).pointerEvents,
    photos: Array.from({ length: 8 }, (_, index) => window.__evergreen.photoScreenPosition(index)),
  }));
  assert(initial.mode === 'idle', 'page reaches idle after boot');
  assert(initial.loadingPointer === 'none', 'finished loading curtain no longer intercepts the first click');
  assert(initial.stats.ready === true, 'WebGL ready flag');
  assert(initial.stats.photos === 8 && initial.stats.loaded === 8, 'all eight photos decoded');
  assert(initial.stats.errors.length === 0, 'no runtime errors on boot', JSON.stringify(initial.stats.errors));
  const visibleIdlePhotos = initial.photos.filter(
    (photo) =>
      photo.visible &&
      photo.x > 0 &&
      photo.y > 0 &&
      photo.x < 1440 &&
      photo.y < 900,
  );
  assert(
    visibleIdlePhotos.length >= 4,
    'photo ribbon is already visible on the first idle frame (not only after the star egg)',
    JSON.stringify(initial.photos),
  );
  await screenshot(page, 'idle-first-frame');
  assert(initial.capHidden === 'true' && initial.capInert === true, 'closed caption is inert and hidden');
  assert(initial.eggInert === true, 'closed egg is inert');
  assert(initial.starKeyEvents === 'none', 'transparent star shortcut does not steal pointer events');

  const starPoint = await page.evaluate(() => {
    const app = window.__evergreen.app;
    const v = app.star.group.position.clone().project(app.camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  });
  await page.mouse.click(starPoint.x, starPoint.y);
  assert((await page.evaluate(() => window.__evergreen.mode)) === 'egg', 'clicking the 3D star opens the Easter egg');
  await page.evaluate(() => window.__evergreen.advance(3.2));
  await screenshot(page, 'egg-from-star');
  const eggState = await page.evaluate(() => ({
    cap: document.getElementById('caption').getAttribute('aria-hidden'),
    egg: document.getElementById('egg').getAttribute('aria-hidden'),
    eggInert: document.getElementById('egg').inert,
    closeFocus: document.activeElement?.id,
  }));
  assert(eggState.egg === 'false' && eggState.eggInert === false, 'egg panel is open and interactive');
  assert(eggState.closeFocus === 'egg-close', 'focus moves to egg close button', eggState.closeFocus);
  await page.keyboard.press('Escape');
  assert((await page.evaluate(() => window.__evergreen.mode)) === 'idle', 'Escape closes the egg');
  await page.evaluate(() => window.__evergreen.advance(2.0));

  // --- focus via actual photo tap
  const photoPoint = await page.evaluate(() => window.__evergreen.photoScreenPosition(1));
  await page.mouse.click(photoPoint.x, photoPoint.y);
  const modeAfterPhoto = await page.evaluate(() => window.__evergreen.mode);
  assert(modeAfterPhoto === 'focus', 'clicking a photo opens focus mode', modeAfterPhoto);
  assert((await page.evaluate(() => document.getElementById('cap-title').textContent)) === '第一场雪', 'caption title is the selected photo');
  await page.evaluate(() => window.__evergreen.advance(3.0));
  await screenshot(page, 'focus-first-snow');
  await page.keyboard.press('Escape');
  assert((await page.evaluate(() => window.__evergreen.mode)) === 'idle', 'Escape closes the photo focus');
  await page.evaluate(() => window.__evergreen.advance(2.0));

  // --- focus -> focus camera glide (must not hard cut)
  await page.evaluate(() => window.__evergreen.focusPhoto(1));
  await page.evaluate(() => window.__evergreen.advance(4.0));
  const before = await page.evaluate(() => window.__evergreen.app.camera.position.toArray());
  await page.evaluate(() => window.__evergreen.focusPhoto(2));
  await page.evaluate(() => window.__evergreen.advance(0.1));
  const after = await page.evaluate(() => window.__evergreen.app.camera.position.toArray());
  const jump = Math.hypot(after[0] - before[0], after[1] - before[1], after[2] - before[2]);
  assert(jump < 2.0, 'camera glides between focused photos instead of snapping', `jump=${jump.toFixed(2)}`);
  await page.evaluate(() => window.__evergreen.advance(3.0));
  await screenshot(page, 'focus-switched');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__evergreen.advance(2.0));

  // --- orbit drag and wheel zoom
  const thetaBefore = await page.evaluate(() => window.__evergreen.app.cameraRig.thetaGoal);
  const canvasBox = await page.locator('#scene').boundingBox();
  await page.mouse.move(canvasBox.x + canvasBox.width * 0.5, canvasBox.y + canvasBox.height * 0.55);
  await page.mouse.down();
  await page.mouse.move(canvasBox.x + canvasBox.width * 0.32, canvasBox.y + canvasBox.height * 0.48, { steps: 18 });
  await page.mouse.up();
  const thetaAfter = await page.evaluate(() => window.__evergreen.app.cameraRig.thetaGoal);
  assert(Math.abs(thetaAfter - thetaBefore) > 0.2, 'pointer drag orbits the tree', `${thetaBefore} -> ${thetaAfter}`);
  const radiusBefore = await page.evaluate(() => window.__evergreen.app.cameraRig.radiusGoal);
  await page.mouse.move(canvasBox.x + canvasBox.width * 0.5, canvasBox.y + canvasBox.height * 0.5);
  await page.mouse.wheel(0, -500);
  const radiusAfter = await page.evaluate(() => window.__evergreen.app.cameraRig.radiusGoal);
  assert(Math.abs(radiusAfter - radiusBefore) > 0.3, 'wheel zoom changes the camera radius', `${radiusBefore} -> ${radiusAfter}`);
  await page.evaluate(() => window.__evergreen.advance(1.4));
  await screenshot(page, 'drag-zoom');

  // --- sound toggle (default follows config.options.sound)
  const soundBefore = await page.getAttribute('#sound', 'aria-pressed');
  await page.click('#sound');
  const soundAfter = await page.getAttribute('#sound', 'aria-pressed');
  assert(soundAfter !== soundBefore, 'sound control flips its pressed state', `${soundBefore} -> ${soundAfter}`);
  await page.click('#sound');
  assert((await page.getAttribute('#sound', 'aria-pressed')) === soundBefore, 'sound control restores its previous state');

  // --- tab order respects inert panels
  await page.evaluate(() => document.activeElement?.blur());
  const tabOrder = [];
  for (let i = 0; i < 14; i += 1) {
    await page.keyboard.press('Tab');
    tabOrder.push(await page.evaluate(() => ({
      id: document.activeElement?.id || '',
      cls: document.activeElement?.className || '',
      text: (document.activeElement?.textContent || '').trim().slice(0, 16),
    })));
  }
  const closedButtons = tabOrder.filter((item) => item.id === 'cap-close' || item.id === 'egg-close');
  assert(closedButtons.length === 0, 'closed caption/egg buttons are skipped by Tab', JSON.stringify(closedButtons));
  assert(tabOrder.some((item) => item.id === 'sound'), 'sound button is reachable by Tab');
  assert(tabOrder.some((item) => item.text.startsWith('打开照片')), 'a11y photo list is reachable by Tab');

  // --- keyboard star shortcut still works with pointer-events none
  await page.evaluate(() => document.getElementById('star-key').focus());
  await page.keyboard.press('Enter');
  assert((await page.evaluate(() => window.__evergreen.mode)) === 'egg', 'keyboard star shortcut opens the egg');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__evergreen.advance(1.5));

  // --- a11y photo button restores focus after closing
  const a11yReturn = await page.evaluate(() => {
    const app = window.__evergreen.app;
    const button = document.querySelector('.a11y-photos button');
    button.focus();
    app.focusPhoto(0);
    return { mode: app.mode, active: document.activeElement?.id };
  });
  assert(a11yReturn.mode === 'focus', 'a11y button opens a photo');
  await page.keyboard.press('Escape');
  const restored = await page.evaluate(() => ({
    cls: document.activeElement?.className || '',
    text: (document.activeElement?.textContent || '').trim().slice(0, 8),
  }));
  assert(restored.text.startsWith('打开照片'), 'focus returns to the a11y photo button after close', JSON.stringify(restored));

  // --- repeated mode changes / resource stability
  const beforeStats = await page.evaluate(() => window.__evergreen.stats());
  for (let i = 0; i < 6; i += 1) {
    await page.evaluate(() => window.__evergreen.focusPhoto(1));
    await page.evaluate(() => window.__evergreen.advance(1.0));
    await page.evaluate(() => window.__evergreen.triggerStar());
    await page.evaluate(() => window.__evergreen.advance(1.0));
    await page.evaluate(() => window.__evergreen.exitEgg());
    await page.evaluate(() => window.__evergreen.advance(1.0));
  }
  const afterStats = await page.evaluate(() => window.__evergreen.stats());
  assert(afterStats.geometries === beforeStats.geometries, 'geometry count stable across 6 focus/egg cycles', `${beforeStats.geometries} -> ${afterStats.geometries}`);
  assert(afterStats.textures === beforeStats.textures, 'texture count stable across 6 focus/egg cycles', `${beforeStats.textures} -> ${afterStats.textures}`);
  assert(afterStats.drawCalls <= beforeStats.drawCalls + 8, 'draw call count does not creep across cycles', `${beforeStats.drawCalls} -> ${afterStats.drawCalls}`);
  const logs = page.__logs.filter((line) => !line.includes('GPU stall due to ReadPixels'));
  assert(logs.length === 0, 'no console errors or failed requests during desktop interaction run', JSON.stringify(logs));
  await desktop.close();

  // --- mobile portrait: touch tap, touch drag, pinch
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const m = await boot(mobile, 'quality=medium&adaptive=0');
  const mPhoto = await m.evaluate(() => window.__evergreen.photoScreenPosition(1));
  await m.touchscreen.tap(mPhoto.x, mPhoto.y);
  assert((await m.evaluate(() => window.__evergreen.mode)) === 'focus', 'touch tap opens a photo on mobile');
  await m.evaluate(() => window.__evergreen.advance(3.0));
  await screenshot(m, 'mobile-touch-focus');
  await m.tap('#cap-close');
  assert((await m.evaluate(() => window.__evergreen.mode)) === 'idle', 'mobile close button exits focus');
  await m.evaluate(() => window.__evergreen.advance(1.5));

  const mStar = await m.evaluate(() => {
    const app = window.__evergreen.app;
    const v = app.star.group.position.clone().project(app.camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  });
  await m.touchscreen.tap(mStar.x, mStar.y);
  assert((await m.evaluate(() => window.__evergreen.mode)) === 'egg', 'touch tap opens the star egg on mobile');
  await m.evaluate(() => window.__evergreen.advance(3.0));
  await screenshot(m, 'mobile-touch-egg');
  await m.tap('#egg-close');
  await m.evaluate(() => window.__evergreen.advance(1.5));

  const thetaM0 = await m.evaluate(() => window.__evergreen.app.cameraRig.thetaGoal);
  await m.evaluate(() => {
    const canvas = document.getElementById('scene');
    const send = (type, id, x, y) => canvas.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true,
    }));
    send('pointerdown', 1, 200, 500);
    send('pointermove', 1, 120, 470);
    send('pointerup', 1, 120, 470);
  });
  const thetaM1 = await m.evaluate(() => window.__evergreen.app.cameraRig.thetaGoal);
  assert(Math.abs(thetaM1 - thetaM0) > 0.2, 'synthetic touch drag orbits on mobile', `${thetaM0} -> ${thetaM1}`);

  const radiusM0 = await m.evaluate(() => window.__evergreen.app.cameraRig.radiusGoal);
  await m.evaluate(() => {
    const canvas = document.getElementById('scene');
    const send = (type, id, x, y) => canvas.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', clientX: x, clientY: y, isPrimary: id === 1,
    }));
    send('pointerdown', 1, 150, 500);
    send('pointerdown', 2, 240, 500);
    send('pointermove', 1, 120, 500);
    send('pointermove', 2, 280, 500);
    send('pointerup', 1, 120, 500);
    send('pointerup', 2, 280, 500);
  });
  const radiusM1 = await m.evaluate(() => window.__evergreen.app.cameraRig.radiusGoal);
  assert(Math.abs(radiusM1 - radiusM0) > 0.1, 'pinch gesture changes camera radius on mobile', `${radiusM0} -> ${radiusM1}`);
  await m.evaluate(() => window.__evergreen.advance(1.5));

  // orientation change and small-screen layout (reset camera after the zoom test)
  await m.evaluate(() => {
    window.__evergreen.resetCamera();
    window.__evergreen.advance(2.0);
  });
  await m.setViewportSize({ width: 844, height: 390 });
  await m.evaluate(() => {
    window.__evergreen.resetCamera();
    window.__evergreen.advance(1.5);
  });
  const landscape = await m.evaluate(() => ({
    canvas: [window.__evergreen.app.renderer.domElement.width, window.__evergreen.app.renderer.domElement.height],
    css: [document.getElementById('stage').clientWidth, document.getElementById('stage').clientHeight],
    baseScale: window.__evergreen.app.ribbon.baseScale,
  }));
  assert(landscape.css[0] === 844 && landscape.css[1] === 390, 'landscape viewport resizes the stage');
  assert(landscape.canvas[0] > 0 && landscape.canvas[1] > 0, 'landscape resize keeps a live drawing buffer');
  const landscapeCamera = await m.evaluate(() => ({
    aspect: window.__evergreen.app.camera.aspect,
    rig: window.__evergreen.app.cameraRig.aspect,
    expected: document.getElementById('stage').clientWidth / document.getElementById('stage').clientHeight,
  }));
  assert(Math.abs(landscapeCamera.aspect - landscapeCamera.expected) < 0.01, 'landscape resize updates the camera aspect', JSON.stringify(landscapeCamera));
  assert(Math.abs(landscapeCamera.rig - landscapeCamera.expected) < 0.01, 'landscape resize updates the camera rig');
  await screenshot(m, 'mobile-landscape');
  await m.evaluate(() => {
    window.__evergreen.focusPhoto(2);
    window.__evergreen.advance(3.0);
  });
  const landscapeFocus = await m.evaluate(() => ({
    mode: window.__evergreen.mode,
    photo: window.__evergreen.photoScreenPosition(2),
    caption: document.getElementById('caption').getBoundingClientRect().toJSON(),
    viewport: [innerWidth, innerHeight],
  }));
  assert(landscapeFocus.mode === 'focus', 'landscape can enter focus mode');
  assert(landscapeFocus.photo.x > 0 && landscapeFocus.photo.x < landscapeFocus.viewport[0], 'focused photo stays horizontally inside landscape viewport');
  assert(landscapeFocus.caption.right <= landscapeFocus.viewport[0] + 1, 'focus caption fits inside landscape viewport');
  assert(landscapeFocus.caption.height <= 110, 'landscape focus caption is a compact bottom bar');
  await screenshot(m, 'mobile-landscape-focus');
  await m.keyboard.press('Escape');
  await m.evaluate(() => {
    window.__evergreen.advance(1.5);
    window.__evergreen.resetCamera();
    window.__evergreen.advance(1.0);
  });
  await m.evaluate(() => {
    window.__evergreen.triggerStar();
    window.__evergreen.advance(3.0);
    document.getAnimations({ subtree: true }).forEach((animation) => {
      if (animation.constructor.name !== 'CSSTransition') return;
      try {
        animation.finish();
      } catch {
        /* ignore transitions that are not active */
      }
    });
  });
  const landscapeEgg = await m.evaluate(() => ({
    mode: window.__evergreen.mode,
    closeVisible: getComputedStyle(document.getElementById('egg-close')).opacity !== '0',
    photos: Array.from({ length: 8 }, (_, index) => window.__evergreen.photoScreenPosition(index)),
    viewport: [innerWidth, innerHeight],
  }));
  assert(landscapeEgg.mode === 'egg', 'landscape can open the star easter egg');
  assert(landscapeEgg.closeVisible, 'landscape egg exposes its close control');
  assert(
    landscapeEgg.photos.every(
      (photo) => photo && photo.x > 0 && photo.x < landscapeEgg.viewport[0] && photo.y > 0 && photo.y < landscapeEgg.viewport[1],
    ),
    'landscape egg keeps all eight photos inside the viewport',
    JSON.stringify(landscapeEgg.photos),
  );
  await screenshot(m, 'mobile-landscape-egg');
  await m.evaluate(() => {
    window.__evergreen.exitEgg();
    window.__evergreen.advance(1.8);
  });
  await m.setViewportSize({ width: 320, height: 568 });
  await m.evaluate(() => window.__evergreen.advance(1.0));
  await screenshot(m, 'mobile-320');
  const small = await m.evaluate(() => {
    const title = document.querySelector('.title').getBoundingClientRect();
    const foot = document.querySelector('.foot').getBoundingClientRect();
    const hint = document.querySelector('.hint').getBoundingClientRect();
    return { title: [title.left, title.right, title.top, title.bottom], foot: [foot.left, foot.right, foot.top, foot.bottom], hint: [hint.left, hint.right, hint.top, hint.bottom], w: innerWidth, h: innerHeight };
  });
  assert(small.title[1] <= small.w, 'title stays inside a 320px viewport');
  assert(small.foot[1] <= small.w && small.foot[0] >= 0, 'footer stays inside a 320px viewport');
  assert(small.hint[1] <= small.w && small.hint[0] >= 0, 'hint stays inside a 320px viewport');
  const mlogs = m.__logs.filter((line) => !line.includes('GPU stall due to ReadPixels'));
  assert(mlogs.length === 0, 'no console errors or failed requests during mobile run', JSON.stringify(mlogs));
  await mobile.close();

  // A long SwiftShader run can exhaust the renderer process. Deployment checks
  // use a fresh browser so they verify the artifact, not the previous session.
  await browser.close();
  browser = await launchBrowser();

  // --- fallback page
  const fallbackCtx = await browser.newContext({ viewport: { width: 1024, height: 720 } });
  const fallback = await fallbackCtx.newPage();
  await fallback.goto(`${server.url}/index.html?fallback=1`, { waitUntil: 'load' });
  await fallback.waitForFunction(() => window.__evergreen && window.__evergreen.mode === 'fallback', { timeout: 20000 });
  const fallbackState = await fallback.evaluate(() => ({
    mode: window.__evergreen.mode,
    fallbackHidden: document.getElementById('fallback').hidden,
    loadingDone: document.getElementById('loading').classList.contains('is-done'),
  }));
  assert(fallbackState.mode === 'fallback', 'forced fallback page enters fallback mode');
  assert(fallbackState.fallbackHidden === false, 'fallback card is visible');
  assert(fallbackState.loadingDone === true, 'fallback removes the loading curtain');
  await screenshot(fallback, 'fallback');
  await fallbackCtx.close();

  // --- sub-path production deployment
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'evergreen-deploy-'));
  fs.cpSync(path.join(ROOT, 'dist'), path.join(temp, 'forest'), { recursive: true });
  const deployServer = await startServer(temp, 4406);
  const subCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const sub = await subCtx.newPage();
  const subFails = [];
  sub.on('requestfailed', (request) => subFails.push(`${request.url()} ${request.failure()?.errorText}`));
  sub.on('pageerror', (error) => subFails.push(error.message));
  await sub.goto(`${deployServer.url}/forest/index.html?quality=low&adaptive=0`, { waitUntil: 'load' });
  await sub.waitForFunction(() => window.__evergreen?.ready === true, { timeout: 45000 });
  await sub.evaluate(() => {
    window.__evergreen.freeze();
    window.__evergreen.app.stopLoop();
    window.__evergreen.advance(3.2);
  });
  assert((await sub.evaluate(() => window.__evergreen.stats().photos)) === 8, 'sub-path deployment loads all assets');
  assert(subFails.length === 0, 'sub-path deployment has no failed requests', JSON.stringify(subFails));
  await screenshot(sub, 'subpath');
  await subCtx.close();
  await deployServer.close();
  fs.rmSync(temp, { recursive: true, force: true });
} catch (error) {
  results.push({ ok: false, message: error.message });
  console.error('AUDIT FAILED:', error);
} finally {
  await browser.close();
  await server.close();
}

const report = {
  at: new Date().toISOString(),
  failures: results.filter((item) => !item.ok).length,
  passes: results.filter((item) => item.ok).length,
  checks: results,
  screenshots,
};
fs.writeFileSync(path.join(SHOTS, 'audit-interactions.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
if (report.failures) process.exitCode = 1;
