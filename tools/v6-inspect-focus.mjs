import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--ignore-gpu-blocklist','--enable-gpu-rasterization','--use-angle=d3d11','--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
await page.goto('http://127.0.0.1:5173/?quality=high&adaptive=0', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__evergreen?.ready === true, null, { timeout: 120000 });
await page.evaluate(() => { window.__evergreen.advance(1.5); window.__evergreen.triggerStar(); window.__evergreen.advance(6.0); window.__evergreen.focusPhoto(0); });
await page.waitForTimeout(2600);
const info = await page.evaluate(() => {
  const stage = document.getElementById('stage');
  const viewer = document.getElementById('photo-viewer');
  const image = document.getElementById('viewer-image');
  const mast = document.getElementById('masthead');
  const cs = (el) => { const s = getComputedStyle(el); return { opacity:s.opacity, z:s.zIndex, display:s.display, visibility:s.visibility, position:s.position, transform:s.transform, background:s.backgroundColor, mix:s.mixBlendMode, filter:s.filter }; };
  const rect = image.getBoundingClientRect();
  const points = [[100,100],[300,300],[450,400],[800,300]].map(([x,y]) => {
    const e = document.elementFromPoint(x,y);
    return { x,y, tag:e?.tagName, id:e?.id, cls:e?.className };
  });
  return {
    stageClass: stage.className,
    viewerClass: viewer.className,
    viewerStyle: cs(viewer),
    imageStyle: cs(image),
    mastStyle: cs(mast),
    mastInline: mast.getAttribute('style'),
    frameStyle: cs(document.getElementById('viewer-figure')),
    backdropStyle: cs(viewer.querySelector('.viewer-backdrop')),
    viewerRect: viewer.getBoundingClientRect().toJSON(),
    imageRect: rect.toJSON(),
    points,
    imageComplete: image.complete,
    imageNatural: [image.naturalWidth, image.naturalHeight],
  };
});
console.log(JSON.stringify(info, null, 2));
await page.screenshot({ path: 'shots/v6-focus-inspect.png' });
await browser.close();
