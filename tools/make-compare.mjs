import sharp from 'sharp';
import fs from 'node:fs';

fs.mkdirSync('docs/images', { recursive: true });

const pairs = [
  ['sealed', 'shots/compare2-v5-sealed.png', 'shots/compare4-v6-sealed.png', 'V5 基线 · 3e682ba', 'V6 · 长夜常青'],
  ['open', 'shots/compare2-v5-open.png', 'shots/compare4-v6-open.png', 'V5 基线 · 照片丝带', 'V6 · 照片丝带'],
  ['focus', 'shots/compare2-v5-focus.png', 'shots/compare4-v6-focus.png', 'V5 · 三维卡片焦点', 'V6 · DOM 照片焦点'],
];

const W = 1000;
const H = 700;
const G = 20;
const TOP = 56;

for (const [key, a, b, la, lb] of pairs) {
  const svg = `<svg width="${W * 2 + G}" height="${H + TOP}" xmlns="http://www.w3.org/2000/svg">
    <style>text{font-family:Microsoft YaHei,Noto Sans CJK SC,sans-serif;font-size:22px;letter-spacing:2px}</style>
    <rect width="100%" height="100%" fill="#071216"/>
    <text x="22" y="36" fill="#f4e8d4">${la}</text>
    <text x="${W + G + 22}" y="36" fill="#f4e8d4">${lb}</text>
  </svg>`;

  await sharp({ create: { width: W * 2 + G, height: H + TOP, channels: 3, background: '#071216' } })
    .composite([
      { input: Buffer.from(svg), top: 0, left: 0 },
      { input: await sharp(a).resize(W, H).png().toBuffer(), top: TOP, left: 0 },
      { input: await sharp(b).resize(W, H).png().toBuffer(), top: TOP, left: W + G },
    ])
    .png()
    .toFile(`docs/images/v5-v6-${key}.png`);

  console.log('wrote', key);
}
