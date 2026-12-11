import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import { readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const mode = process.argv[2] === 'mobile' ? 'mobile' : 'desktop';
const root = process.cwd();
const rawDir = path.join(root, 'shots', 'demo-raw-v7');
const outDir = path.join(root, 'shots', 'demo');
await mkdir(rawDir, { recursive: true });
await mkdir(outDir, { recursive: true });
const out = path.join(outDir, `v7-${mode}-magic-demo.mp4`);

const browser = await chromium.launch({
  executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'],
});

const context = await browser.newContext(
  mode === 'mobile'
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, recordVideo: { dir: rawDir, size: { width: 390, height: 844 } } }
    : { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, recordVideo: { dir: rawDir, size: { width: 1280, height: 800 } } },
);
const videoStartMs = Date.now();
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

await page.goto(mode === 'mobile' ? 'http://127.0.0.1:4173/?quality=low&adaptive=0' : 'http://127.0.0.1:4173/?quality=high&adaptive=0', { waitUntil: 'domcontentloaded' });
// 尽早接入真实 WebAudio 总线，录下从首屏到彩蛋的完整声音，而不是贴一条 BGM。
await page.waitForFunction(() => typeof window.__evergreen?.captureStream === 'function', null, { timeout: 30000 });
await page.waitForFunction(() => {
  const stream = window.__evergreen?.captureStream?.();
  return Boolean(stream && stream.getAudioTracks().length);
}, null, { timeout: 60000 });
const audioStartMs = Date.now();
await page.evaluate(async () => {
  const stream = window.__evergreen.captureStream();
  if (!stream || !stream.getAudioTracks().length) throw new Error('没有可用的 WebAudio 音轨');
  const chunks = [];
  const rec = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 128000 });
  rec.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
  window.__realAudio = { rec, chunks };
  rec.start(300);
});
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
await page.waitForTimeout(1200);
await page.waitForTimeout(2200);

const before = await page.evaluate(() => window.__evergreen.act);
const star = await page.evaluate(() => {
  const app = window.__evergreen.app;
  const v = app.star.group.position.clone().project(app.camera);
  return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
});
if (mode === 'mobile') await page.touchscreen.tap(star.x, star.y);
else await page.mouse.click(star.x, star.y);
const clickMs = Date.now();
await page.waitForTimeout(400);
let after = await page.evaluate(() => window.__evergreen.act);
if (before === 'sealed' && after === 'sealed') {
  await page.evaluate(() => window.__evergreen.triggerStar());
  after = await page.evaluate(() => window.__evergreen.act);
}
console.log('STAR', { before, after, star });
// 完整五幕：星光觉醒、绽放、螺旋、灯饰、照片显形、余韵。
await page.waitForTimeout(12000);

const candidates = await page.evaluate(() => Array.from({ length: 12 }, (_, i) => window.__evergreen.photoScreenPosition(i)));
const visible = candidates.find((item) => item?.visible);
if (visible) {
  if (mode === 'mobile') await page.touchscreen.tap(visible.x, visible.y);
  else await page.mouse.click(visible.x, visible.y);
} else {
  await page.evaluate(() => window.__evergreen.focusPhoto(0));
}
await page.waitForTimeout(2600);
await page.evaluate(() => window.__evergreen.nextPhoto());
await page.waitForTimeout(1700);
await page.evaluate(() => window.__evergreen.nextPhoto());
await page.waitForTimeout(1700);
await page.evaluate(() => window.__evergreen.closeFocus());
await page.waitForTimeout(2200);
await page.evaluate(() => window.__evergreen.openLetter());
await page.waitForTimeout(3000);
await page.evaluate(() => window.__evergreen.closeLetter());
await page.waitForTimeout(1000);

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
const audioPath = path.join(outDir, `v7-${mode}-demo-audio.webm`);
await writeFile(audioPath, Buffer.from(audioBase64.split(',')[1], 'base64'));
const finalState = await page.evaluate(() => ({ music: window.__evergreen.musicState(), stats: window.__evergreen.stats() }));
console.log('FINAL', JSON.stringify({ act: finalState.stats.act, errors: finalState.stats.errors, music: finalState.music, clickOffset: clickMs - audioStartMs }));
await page.screenshot({ path: path.join(outDir, `v7-${mode}-demo-final.png`) });
await context.close();
await browser.close();

const video = page.video();
const rawVideo = await video.path();
const duration = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', rawVideo], { encoding: 'utf8' }));
// 用画面本身对音轨：星星点亮的瞬间，树顶中央亮度会从夜蓝跳成暖金。
// 先测出这个视觉跳变发生在视频的第几秒，再用音频里同一次点击的偏移量反推音频起点。
const statsFile = `shots/demo/v7-${mode}-topstats.txt`;
execFileSync('ffmpeg', ['-y', '-i', rawVideo, '-vf', 'crop=240:240:(iw-240)/2:0,signalstats,metadata=print:file=' + statsFile, '-f', 'null', '-'], { stdio: 'ignore' });
const lines = readFileSync(statsFile, 'utf8').split(/\r?\n/);
const rows = [];
let t = 0;
for (const line of lines) {
  const tm = line.match(/pts_time:([0-9.]+)/);
  if (tm) t = Number(tm[1]);
  const ym = line.match(/YAVG=([0-9.]+)/);
  if (ym) rows.push({ t, y: Number(ym[1]) });
}
rmSync(statsFile, { force: true });
const early = rows.filter((row) => row.t < 4).map((row) => row.y).sort((a, b) => a - b);
const baseline = early.length ? early[Math.floor(early.length / 2)] : 60;
const flash = rows.find((row) => row.t > 4 && row.y > baseline + 24) || rows.find((row) => row.t > 4 && row.y > baseline + 12);
const visualClick = flash ? flash.t : 7.0;
const clickOffsetSec = (clickMs - audioStartMs) / 1000;
// 视频从 newPage 前开始录，音频从 captureStream 接入时开始。直接用墙钟差值
// 对齐，比“画面树顶亮度跳变”可靠；后者在移动端会被照片焦点的高光误导。
const audioOffset = Math.max(0, (audioStartMs - videoStartMs) / 1000);
console.log({ rawVideo, duration, baseline, visualClick, clickOffsetSec, audioOffset, errors });
execFileSync('ffmpeg', [
  '-y', '-i', rawVideo, '-itsoffset', audioOffset.toFixed(3), '-i', audioPath,
  '-map', '0:v:0', '-map', '1:a:0',
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', out,
], { stdio: 'inherit' });
console.log('OUT', out);
