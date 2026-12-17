import { chromium } from 'playwright-core';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { findBrowser } from './browser-path.mjs';
import { ensurePreview } from './preview-server.mjs';

/**
 * V9.4 私密照片包端到端回归
 * ---------------------------------------------------------------------------
 * 用独立生成的测试素材走完整流程：
 *   pack-private -> vite build（自动启用私密解锁门）-> verify-private
 *   -> Lite / 主站真实浏览器解锁、错误暗号、照片查看与信件阅读
 * 完成后删除测试用 public/private 并重建普通公开 dist，避免污染公开构建。
 * 注意：如果 public/private 已存在（真实私密包），本脚本会拒绝运行，避免误覆盖。
 */

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'shots/v9.4/private-vault');
const fixtureDir = resolve(root, 'tmp/private-vault-audit');
const publicPackDir = resolve(root, 'public', 'private');
const reportPath = resolve(root, 'reports/v9.4-private-vault.json');
const PASSPHRASE = 'CANARY-PASSPHRASE-2026 雪夜';
const WRONG_PASSPHRASE = 'CANARY-WRONG-PASSPHRASE-2026';

if (existsSync(publicPackDir)) {
  console.error('检测到 public/private 已存在（可能是你的真实私密包）。为避免覆盖真实素材，测试已中止；请先备份并移走 public/private 再运行。');
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
mkdirSync(fixtureDir, { recursive: true });

const report = { generatedAt: new Date().toISOString(), checks: [], shots: [], requests: {} };
const check = (name, pass, detail) => {
  report.checks.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${JSON.stringify(detail).slice(0, 700)}` : ''}`);
};
let browser;
let server;

function runNode(args, extraEnv = {}) {
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, ...extraEnv },
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.status !== 0) {
    console.error(result.stdout || '');
    console.error(result.stderr || '');
    throw new Error(`命令失败：node ${args.join(' ')}`);
  }
  return result;
}

async function makeFixture() {
  const photosDir = resolve(fixtureDir, 'photos');
  rmSync(fixtureDir, { recursive: true, force: true });
  mkdirSync(photosDir, { recursive: true });
  const specs = [
    { file: 'secret-photo-alpha.jpg', width: 1200, height: 800, color: { r: 126, g: 42, b: 64 } },
    { file: 'secret-photo-beta.jpg', width: 800, height: 1100, color: { r: 32, g: 96, b: 112 } },
    { file: 'secret-photo-gamma.jpg', width: 1100, height: 900, color: { r: 170, g: 120, b: 40 } },
  ];
  for (const [index, spec] of specs.entries()) {
    const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${spec.width}" height="${spec.height}"><rect width="100%" height="100%" fill="rgb(${spec.color.r},${spec.color.g},${spec.color.b})"/><circle cx="${spec.width * 0.5}" cy="${spec.height * 0.5}" r="${100 + index * 30}" fill="#f4e8d4" opacity="0.72"/><text x="50%" y="90%" text-anchor="middle" font-size="42" fill="#ffffff">SECRET ${index + 1}</text></svg>`);
    await sharp(svg).jpeg({ quality: 88 }).toFile(resolve(photosDir, spec.file));
  }
  const gift = {
    photos: [
      {
        file: 'photos/secret-photo-alpha.jpg', id: 'canary-alpha', month: 2, order: 2,
        title: 'CANARY_TITLE_二月雪', date: '2026 · 02 · 14', place: 'CANARY_PLACE_老地方', note: 'CANARY_NOTE_只属于我们的二月夜晚。',
      },
      {
        file: 'photos/secret-photo-beta.jpg', id: 'canary-beta', month: 1, order: 1,
        title: 'CANARY_TITLE_一月灯', date: '2026 · 01 · 05', place: 'CANARY_PLACE_小屋', note: 'CANARY_NOTE_一月的灯只为你亮。',
      },
      {
        file: 'photos/secret-photo-gamma.jpg', id: 'canary-gamma', month: 3, order: 3,
        title: 'CANARY_TITLE_三月风', date: '2026 · 03 · 09', place: 'CANARY_PLACE_河边', note: 'CANARY_NOTE_三月的风记得那天。',
      },
    ],
    letter: {
      enabled: true,
      title: 'CANARY_LETTER_TITLE_给特别的你',
      recipientName: 'CANARY_RECIPIENT_小名',
      envelopeNote: 'CANARY_ENVELOPE_NOTE_信封上的那句话',
      salutation: 'CANARY_SALUTATION_亲爱的：',
      paragraphs: ['CANARY_PARAGRAPH_第一段只给你看的信。', 'CANARY_PARAGRAPH_第二段只有输入暗号才会显示。'],
      closing: 'CANARY_CLOSING_圣诞快乐。',
      signature: 'CANARY_SIGNATURE_署名',
      date: 'CANARY_DATE_2026 圣诞夜',
    },
  };
  writeFileSync(resolve(fixtureDir, 'gift.json'), JSON.stringify(gift, null, 2));
}

function screenshotPath(page, name) {
  const file = resolve(outDir, `${name}.png`);
  report.shots.push(file);
  return page.screenshot({ path: file });
}

try {
  await makeFixture();

  // 1) 打包 + 构建 + 明文泄露检查
  runNode(['tools/pack-private.mjs', '--config', resolve(fixtureDir, 'gift.json'), '--out', publicPackDir, '--passphrase', PASSPHRASE]);
  check('打包：生成 vault.json / manifest.enc / 随机密文照片', existsSync(resolve(publicPackDir, 'vault.json')) && existsSync(resolve(publicPackDir, 'manifest.enc')) && existsSync(resolve(publicPackDir, 'photos')), true);
  runNode(['node_modules/vite/bin/vite.js', 'build']);
  runNode(['tools/verify-private.mjs', '--config', resolve(fixtureDir, 'gift.json')]);
  check('泄露检查：verify:private 通过，无原图/标题/配文/信件明文', true);

  // 2) 浏览器验证
  server = await ensurePreview(4173);
  browser = await chromium.launch({
    executablePath: findBrowser(),
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'],
  });

  // ---- Lite：门禁、错误暗号、解锁、照片、信件 ----
  {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      userAgent: 'Mozilla/5.0 (Linux; Android 13; PGK110) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    });
    const page = await context.newPage();
    const errors = [];
    const requests = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => requests.push(request.url()));
    report.requests.lite = requests;

    await page.goto(`${server.url}lite.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#vault-gate', { timeout: 15000 });
    await page.waitForTimeout(180);
    const locked = await page.evaluate(() => ({
      lite: Boolean(window.__evergreenLite),
      main: Boolean(window.__evergreen),
      text: document.body.innerText,
      inputType: document.getElementById('vault-gate-input')?.type,
      activeId: document.activeElement?.id,
      bodyClass: document.body.className,
    }));
    check('Lite 门禁：解锁前不创建礼物实例，页面不出现任何私密文字', !locked.lite && !locked.main && locked.text.includes('长夜常青') && !locked.text.includes('CANARY_') && locked.inputType === 'password' && locked.activeId === 'vault-gate-input', { lite: locked.lite, main: locked.main, inputType: locked.inputType, activeId: locked.activeId, bodyClass: locked.bodyClass });
    await screenshotPath(page, '01-lite-locked');

    const focusTrace = [];
    for (let i = 0; i < 3; i += 1) {
      await page.keyboard.press('Tab');
      focusTrace.push(await page.evaluate(() => Boolean(document.activeElement?.closest?.('#vault-gate'))));
    }
    check('Lite 门禁：Tab 焦点留在解锁门内', focusTrace.every(Boolean), focusTrace);

    await page.locator('#vault-gate-input').fill(WRONG_PASSPHRASE);
    await page.locator('#vault-gate-submit').click();
    await page.waitForFunction(() => /暗号不对/.test(document.getElementById('vault-gate-error')?.textContent || ''), null, { timeout: 15000 });
    const wrong = await page.evaluate(() => ({
      error: document.getElementById('vault-gate-error')?.textContent || '',
      lite: Boolean(window.__evergreenLite),
      inputValue: document.getElementById('vault-gate-input')?.value,
      disabled: document.getElementById('vault-gate-submit')?.disabled,
    }));
    const beforeCorrectPrivatePhotoRequests = requests.filter((url) => /\/private\/photos\//.test(url)).length;
    check('Lite 错误暗号：给出提示、清空输入、保持锁定且未请求任何照片', wrong.error.includes('暗号不对') && !wrong.lite && wrong.inputValue === '' && wrong.disabled === false && beforeCorrectPrivatePhotoRequests === 0, { wrong, beforeCorrectPrivatePhotoRequests });
    await screenshotPath(page, '02-lite-wrong-passphrase');

    await page.locator('#vault-gate-input').fill(PASSPHRASE);
    await page.locator('#vault-gate-submit').click();
    await page.waitForFunction(() => window.__evergreenLite?.ready === true, null, { timeout: 30000 });
    await page.waitForSelector('#vault-gate', { state: 'detached', timeout: 5000 });
    const unlocked = await page.evaluate(() => {
      const app = window.__evergreenLite.app;
      return {
        count: app.photos.length,
        titles: app.photos.map((photo) => photo.title),
        months: app.photos.map((photo) => photo.monthLabel),
        thumbs: app.photos.map((photo) => String(photo.thumb).slice(0, 5)),
        srcs: app.photos.map((photo) => photo.src),
        aria: document.getElementById('lite-ribbon').getAttribute('aria-label'),
        bodyInert: document.body.className,
      };
    });
    check('Lite 解锁：按月份排序加载 3 张私密照片，缩略图为本地 Blob 且原图尚未下载', unlocked.count === 3 && unlocked.titles.join('|') === 'CANARY_TITLE_一月灯|CANARY_TITLE_二月雪|CANARY_TITLE_三月风' && unlocked.months.join('|') === '一月|二月|三月' && unlocked.thumbs.every((prefix) => prefix === 'blob:') && unlocked.srcs.every((src) => src === null) && unlocked.aria === '3 张回忆照片', unlocked);
    await screenshotPath(page, '03-lite-unlocked');

    await page.locator('#lite-star').click();
    await page.locator('#lite-ribbon [data-photo-index="0"]').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('#lite-ribbon [data-photo-index="0"]').click();
    await page.waitForSelector('#photo-viewer.is-open', { timeout: 5000 });
    await page.waitForFunction(() => {
      const image = document.getElementById('viewer-image');
      const photo = window.__evergreenLite?.app?.photos?.[0];
      return image && image.naturalWidth === 800 && document.getElementById('viewer-error')?.hidden === true && /^blob:/.test(image.src) && /^blob:/.test(String(photo?.src || ''));
    }, null, { timeout: 10000 });
    const photoView = await page.evaluate(() => ({
      title: document.getElementById('viewer-title')?.textContent,
      note: document.getElementById('viewer-note')?.textContent,
      index: document.getElementById('viewer-index')?.textContent,
      imageSrc: document.getElementById('viewer-image')?.src.slice(0, 5),
      naturalWidth: document.getElementById('viewer-image')?.naturalWidth,
      errorHidden: document.getElementById('viewer-error')?.hidden,
      fullUrl: String(window.__evergreenLite.app.photos[0].src || '').slice(0, 5),
    }));
    check('Lite 照片查看器：打开时才解密原图，标题配文正确且无错误提示', photoView.title === 'CANARY_TITLE_一月灯' && photoView.note === 'CANARY_NOTE_一月的灯只为你亮。' && photoView.index === '01' && photoView.imageSrc === 'blob:' && photoView.naturalWidth > 0 && photoView.errorHidden === true && photoView.fullUrl === 'blob:', photoView);
    await screenshotPath(page, '04-lite-private-photo');

    await page.locator('#viewer-next').click();
    await page.waitForFunction(() => document.getElementById('viewer-index')?.textContent === '02' && document.getElementById('viewer-title')?.textContent === 'CANARY_TITLE_二月雪', null, { timeout: 5000 });
    await page.waitForFunction(() => document.getElementById('viewer-image')?.naturalWidth > 0 && document.getElementById('viewer-error')?.hidden === true, null, { timeout: 10000 });
    check('Lite 照片查看器：切到第二张可继续解密显示', true);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('photo-viewer').classList.contains('is-open'));

    const privateRequests = requests.filter((url) => /\/private\//.test(url));
    const privatePhotoRequests = privateRequests.filter((url) => /\/private\/photos\//.test(url));
    check('Lite 网络：私密目录只请求 vault.json 与 .enc 密文', privateRequests.every((url) => /\/private\/vault\.json$|\/private\/manifest\.enc$|\/private\/photos\/[pt]-[a-f0-9]{16}\.enc$/.test(url)) && privatePhotoRequests.length >= 2 && requests.every((url) => !url.includes('secret-photo')), { privateRequests, privatePhotoRequests });

    await page.locator('#lite-letter-open').click();
    await page.waitForSelector('#letter.is-open', { timeout: 5000 });
    const letterEnvelope = await page.evaluate(() => ({
      peekTitle: document.querySelector('.env-peek-title')?.textContent,
      envName: document.getElementById('letter-env-name')?.textContent,
      envNote: document.getElementById('letter-env-note')?.textContent,
      excerpt: document.getElementById('letter-env-excerpt')?.textContent || '',
    }));
    await page.locator('#letter-seal').click();
    await page.waitForFunction(() => document.getElementById('letter').dataset.stage === 'reading', null, { timeout: 6000 });
    const letterReading = await page.evaluate(() => ({
      title: document.getElementById('letter-title')?.textContent,
      salutation: document.getElementById('letter-salutation')?.textContent,
      body: document.getElementById('letter-body')?.textContent || '',
      closing: document.getElementById('letter-closing')?.textContent,
      signature: document.getElementById('letter-signature')?.textContent,
      date: document.getElementById('letter-date')?.textContent,
    }));
    check('Lite 信件：信封与阅读页均显示私密信件内容', letterEnvelope.peekTitle === 'CANARY_LETTER_TITLE_给特别的你' && letterEnvelope.envName === 'CANARY_RECIPIENT_小名' && letterEnvelope.envNote === 'CANARY_ENVELOPE_NOTE_信封上的那句话' && letterEnvelope.excerpt.includes('CANARY_PARAGRAPH_第一段') && letterReading.title === 'CANARY_LETTER_TITLE_给特别的你' && letterReading.salutation === 'CANARY_SALUTATION_亲爱的：' && letterReading.body.includes('CANARY_PARAGRAPH_第一段只给你看的信。') && letterReading.body.includes('CANARY_PARAGRAPH_第二段只有输入暗号才会显示。') && letterReading.closing === 'CANARY_CLOSING_圣诞快乐。' && letterReading.signature === 'CANARY_SIGNATURE_署名', { letterEnvelope, letterReading });
    await screenshotPath(page, '05-lite-private-letter');
    await page.keyboard.press('Escape');
    check('Lite 解锁流程：无页面脚本错误', errors.length === 0, errors);
    await context.close();
  }


  // ---- 主站：解锁门 + 3D 场景加载私密内容 ----
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errors = [];
    const requests = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => requests.push(request.url()));
    report.requests.main = requests;

    await page.goto(`${server.url}?quality=low&adaptive=0`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#vault-gate', { timeout: 15000 });
    const mainLocked = await page.evaluate(() => ({ main: Boolean(window.__evergreen), text: document.body.innerText }));
    check('主站门禁：解锁前不创建 App，页面无私密文字', !mainLocked.main && !mainLocked.text.includes('CANARY_'), { main: mainLocked.main });
    await page.locator('#vault-gate-input').fill(PASSPHRASE);
    await page.locator('#vault-gate-submit').click();
    await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
    await page.waitForTimeout(120);
    await page.waitForTimeout(200);
    const mainState = await page.evaluate(() => ({
      gateGone: !document.getElementById('vault-gate') && !document.body.classList.contains('has-vault-gate'),
      count: window.__evergreen.app.photos.length,
      titles: window.__evergreen.app.photos.map((photo) => photo.title),
      thumbs: window.__evergreen.app.photos.map((photo) => String(photo.thumb).slice(0, 5)),
    }));
    check('主站解锁：解锁门关闭，App 使用 3 张私密照片并正常就绪', mainState.gateGone && mainState.count === 3 && mainState.titles[0] === 'CANARY_TITLE_一月灯' && mainState.thumbs.every((value) => value === 'blob:'), mainState);

    await page.evaluate(() => { window.__evergreen.triggerStar(); window.__evergreen.advance(6.0); });
    await page.waitForTimeout(450);
    await page.evaluate(() => window.__evergreen.focusPhoto(0));
    await page.waitForSelector('#photo-viewer.is-open', { timeout: 5000 });
    await page.waitForFunction(() => {
      const image = document.getElementById('viewer-image');
      return image && image.naturalWidth === 800 && document.getElementById('viewer-error')?.hidden === true && /^blob:/.test(image.src) && /^blob:/.test(String(window.__evergreen?.app?.photos?.[0]?.src || ''));
    }, null, { timeout: 10000 });
    const mainPhoto = await page.evaluate(() => ({
      title: document.getElementById('viewer-title')?.textContent,
      imageSrc: document.getElementById('viewer-image')?.src.slice(0, 5),
      fullUrl: String(window.__evergreen.app.photos[0].src || '').slice(0, 5),
      loadedTexture: Boolean(window.__evergreen.app.photos[0]._fullUrl),
    }));
    check('主站照片查看器：私密照片按需解密并显示', mainPhoto.title === 'CANARY_TITLE_一月灯' && mainPhoto.imageSrc === 'blob:' && mainPhoto.fullUrl === 'blob:' && mainPhoto.loadedTexture === true, mainPhoto);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('photo-viewer').classList.contains('is-open'));
    await page.evaluate(() => window.__evergreen.openLetter());
    await page.waitForSelector('#letter.is-open', { timeout: 5000 });
    await page.waitForTimeout(180);
    // 主站 3D 软件渲染下整页截图/稳定性等待很慢；这里直接触发火漆点击并核对阅读页内容。
    await page.evaluate(() => document.getElementById('letter-seal').click());
    await page.waitForSelector('#letter[data-stage="reading"]', { timeout: 6000 });
    const mainLetter = await page.evaluate(() => ({
      title: document.getElementById('letter-title')?.textContent,
      body: document.getElementById('letter-body')?.textContent || '',
    }));
    check('主站信件：显示解密后的私密信件', mainLetter.title === 'CANARY_LETTER_TITLE_给特别的你' && mainLetter.body.includes('CANARY_PARAGRAPH_第二段只有输入暗号才会显示。'), mainLetter);
    check('主站解锁流程：无页面脚本错误', errors.length === 0, errors);
    await context.close();
  }
} finally {
  if (browser) await browser.close();
  if (server) await server.stop();
  // 清理测试私密包与夹具，并重建普通公开 dist，确保公开构建仍是占位演示版。
  rmSync(publicPackDir, { recursive: true, force: true });
  rmSync(fixtureDir, { recursive: true, force: true });
  runNode(['node_modules/vite/bin/vite.js', 'build']);
}

const passed = report.checks.filter((item) => item.pass).length;
const failed = report.checks.length - passed;
report.summary = { total: report.checks.length, passed, failed };
writeFileSync(reportPath, JSON.stringify(report, null, 2));
console.log(`\nV9.4 private vault: ${passed}/${report.checks.length} passed, ${failed} failed`);
if (failed) process.exitCode = 1;