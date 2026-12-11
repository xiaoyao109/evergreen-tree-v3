import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

/**
 * 真实页面 + 真实 WebAudio 的彩蛋实录。
 * - 视频：Playwright 对真实 Chrome 页面连续录屏（不是截图合成）。
 * - 声音：从 MusicManager 的 WebAudio 总线取出真实音轨，用 MediaRecorder 录制。
 * - 合成：按音频开始时刻对齐视频，再封装为 mp4。
 */
const root = process.cwd();
const rawDir = path.join(root, 'shots', 'demo-raw');
const outDir = path.join(root, 'shots', 'demo');
await mkdir(rawDir, { recursive: true });
await mkdir(outDir, { recursive: true });
const out = path.join(outDir, 'v6-egg-real-demo.mp4');

const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: [
    '--ignore-gpu-blocklist',
    '--enable-gpu-rasterization',
    '--use-angle=d3d11',
    '--autoplay-policy=no-user-gesture-required',
    '--force-device-scale-factor=1',
  ],
});

const context = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
  recordVideo: { dir: rawDir, size: { width: 1280, height: 800 } },
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});

const tCreate = Date.now();
await page.goto('http://127.0.0.1:5173/?quality=high&adaptive=0', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
await page.waitForTimeout(1000);

// 在真实音乐已经播放后开始录真实音频，记录音频起点用于对齐。
const tAudioStart = Date.now();
await page.evaluate(async () => {
  const stream = window.__evergreen.captureStream();
  if (!stream || !stream.getAudioTracks().length) throw new Error('没有可用的 WebAudio 音轨');
  const chunks = [];
  const rec = new MediaRecorder(stream, {
    mimeType: 'audio/webm;codecs=opus',
    audioBitsPerSecond: 128000,
  });
  rec.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
  window.__realAudio = { rec, chunks, stopped: false };
  rec.start(400);
});

await page.waitForTimeout(4500);
// 点击画面中的树顶星星；若坐标被相机/装饰遮挡，再走同一状态机的可访问入口。
const before = await page.evaluate(() => window.__evergreen.act);
await page.mouse.click(640, 62);
await page.waitForTimeout(500);
let after = await page.evaluate(() => window.__evergreen.act);
if (before === 'sealed' && after === 'sealed') {
  await page.evaluate(() => window.__evergreen.triggerStar());
  after = await page.evaluate(() => window.__evergreen.act);
}
console.log('STAR', { before, after, music: await page.evaluate(() => window.__evergreen.musicState()) });
await page.waitForTimeout(9000);

// 找一张正面可见的照片并真实点击；若当前镜头角度没有正面照片，再用焦点 API。
const candidates = await page.evaluate(() =>
  Array.from({ length: 12 }, (_, index) => window.__evergreen.photoScreenPosition(index)),
);
const visible = candidates.find((item) => item?.visible);
console.log('PHOTO_CANDIDATES', candidates.map((item) => item && { i: item.index, v: item.visible, x: item.x, y: item.y }));
if (visible) await page.mouse.click(visible.x, visible.y);
else await page.evaluate(() => window.__evergreen.focusPhoto(0));
await page.waitForTimeout(3000);
await page.evaluate(() => window.__evergreen.nextPhoto());
await page.waitForTimeout(1800);
await page.evaluate(() => window.__evergreen.nextPhoto());
await page.waitForTimeout(1800);
await page.evaluate(() => window.__evergreen.closeFocus());
await page.waitForTimeout(2500);
await page.evaluate(() => window.__evergreen.openLetter());
await page.waitForTimeout(3000);
await page.evaluate(() => window.__evergreen.closeLetter());
await page.waitForTimeout(1200);

const audioBase64 = await page.evaluate(async () => {
  const state = window.__realAudio;
  if (!state) throw new Error('录音未启动');
  const result = await new Promise((resolve) => {
    state.rec.onstop = async () => {
      const blob = new Blob(state.chunks, { type: 'audio/webm' });
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(blob);
    };
    state.rec.stop();
  });
  return result;
});
const audioPath = path.join(outDir, 'v6-demo-audio.webm');
await writeFile(audioPath, Buffer.from(audioBase64.split(',')[1], 'base64'));

const state = await page.evaluate(() => window.__evergreen.musicState());
console.log('FINAL_STATE', JSON.stringify(state));
await page.screenshot({ path: path.join(outDir, 'v6-demo-final-frame.png') });
await context.close();
await browser.close();

const video = page.video();
const rawVideo = await video.path();
console.log('RAW_VIDEO', rawVideo);
console.log('ERRORS', errors);

const offset = Math.max(0, (tAudioStart - tCreate) / 1000);
console.log('ALIGN_OFFSET', offset);
execFileSync('ffmpeg', [
  '-y',
  '-ss', offset.toFixed(3),
  '-i', rawVideo,
  '-i', audioPath,
  '-map', '0:v:0',
  '-map', '1:a:0',
  '-c:v', 'libx264',
  '-preset', 'veryfast',
  '-crf', '21',
  '-pix_fmt', 'yuv420p',
  '-c:a', 'aac',
  '-b:a', '160k',
  '-shortest',
  '-movflags', '+faststart',
  out,
], { stdio: 'inherit' });
console.log('OUT', out);
