import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { findBrowser } from './browser-path.mjs';
import { ensurePreview } from './preview-server.mjs';

// 独立 Lite 的分享封面：真实渲染 lite.html 的封口态（不依赖 3D），
// 输出 1200x630 的 webp 到 public/lite-share.webp，供 og:image 使用。
const server = await ensurePreview(4173);
const browser = await chromium.launch({
  executablePath: findBrowser(),
  headless: true,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'],
});
try {
  mkdirSync('shots/v9.3/share', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.goto(`${server.url}lite.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__evergreenLite?.ready === true, null, { timeout: 30000 });
  await page.waitForTimeout(1400);
  // 分享封面只保留场景、标题与树顶星光，不把交互提示和页脚链接截进封面。
  await page.addStyleTag({ content: '.lite-hint, .lite-foot, .lite-star-label { opacity: 0 !important; }' });
  await page.waitForTimeout(200);
  const png = await page.screenshot({ type: 'png' });
  await sharp(png).webp({ quality: 88 }).toFile('public/lite-share.webp');
  await sharp(png).png().toFile('shots/v9.3/share/lite-share-1200x630.png');
  const meta = await sharp('public/lite-share.webp').metadata();
  console.log(JSON.stringify({ file: 'public/lite-share.webp', width: meta.width, height: meta.height, bytes: meta.size }));
} finally {
  await browser.close();
  await server.stop();
}