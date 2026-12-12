import fs from 'node:fs';
import path from 'node:path';
import opentype from 'opentype.js';

const outDir = 'public/assets/typography';
const fontDir = 'fonts-src';
fs.mkdirSync(outDir, { recursive: true });

const fonts = {
  copperplate: opentype.parse(toArrayBuffer(path.join(fontDir, 'PinyonScript-Regular.ttf'))),
  decorative: opentype.parse(toArrayBuffer(path.join(fontDir, 'GreatVibes-Regular-path.ttf'))),
  modern: opentype.parse(toArrayBuffer(path.join(fontDir, 'CormorantGaramond-Italic-500-path.ttf'))),
};

function toArrayBuffer(file) {
  const buf = fs.readFileSync(file);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

const FOIL = `
  <defs>
    <linearGradient id="foil" x1="0" y1="0" x2="0.34" y2="1">
      <stop offset="0" stop-color="#f8e8c4"/>
      <stop offset="0.26" stop-color="#e6c98f"/>
      <stop offset="0.52" stop-color="#bd9253"/>
      <stop offset="0.72" stop-color="#f0d6a1"/>
      <stop offset="1" stop-color="#a7773d"/>
    </linearGradient>
    <filter id="impression" x="-8%" y="-12%" width="116%" height="128%">
      <feDropShadow dx="0" dy="1.4" stdDeviation="0.75" flood-color="#07120d" flood-opacity="0.34"/>
    </filter>
  </defs>`;

function bboxOf(pathData) {
  const p = new opentype.Path();
  p.fill = null;
  p.stroke = null;
  p.commands = pathData.commands;
  const b = p.getBoundingBox();
  return { x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2 };
}

function oneLine(font, text, size, options = {}) {
  const p = font.getPath(text, 0, 0, size, { kerning: true });
  const b = p.getBoundingBox();
  return { d: p.toPathData(2), bbox: b, width: font.getAdvanceWidth(text, size, { kerning: true }) };
}

function wrapSvg(inner, bbox, pad = 24, extraClass = '') {
  const x = Math.floor(bbox.x1 - pad);
  const y = Math.floor(bbox.y1 - pad);
  const w = Math.ceil(bbox.x2 - bbox.x1 + pad * 2);
  const h = Math.ceil(bbox.y2 - bbox.y1 + pad * 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" role="img" aria-labelledby="title"${extraClass ? ` class="${extraClass}"` : ''}>
  <title id="title">Merry Christmas</title>${FOIL}
  <g filter="url(#impression)" fill="url(#foil)">${inner}</g>
</svg>\n`;
}

function horizontal(font, size, flourish = false) {
  const line = oneLine(font, 'Merry Christmas', size);
  let inner = `<path d="${line.d}"/>`;
  if (flourish) {
    const b = line.bbox;
    const y = b.y2 + 28;
    inner += `<path d="M ${b.x1 + 40} ${y} C ${b.x1 + 150} ${y + 34}, ${b.x1 + 230} ${y - 10}, ${b.x1 + 340} ${y + 8} S ${b.x1 + 520} ${y + 20}, ${b.x2 - 50} ${y - 6}" fill="none" stroke="url(#foil)" stroke-width="4" stroke-linecap="round"/>`;
  }
  return wrapSvg(inner, line.bbox, 26);
}

function stacked(font, size, { flourish = false, gap = 0.82 } = {}) {
  const a = oneLine(font, 'Merry', size);
  const b = oneLine(font, 'Christmas', size * 0.92);
  const lineGap = size * gap;
  const aCenter = (a.bbox.x1 + a.bbox.x2) / 2;
  const bCenter = (b.bbox.x1 + b.bbox.x2) / 2;
  const bShift = aCenter - bCenter;
  const bbox = {
    x1: Math.min(a.bbox.x1, b.bbox.x1 + bShift),
    y1: Math.min(a.bbox.y1, b.bbox.y1 + lineGap),
    x2: Math.max(a.bbox.x2, b.bbox.x2 + bShift),
    y2: Math.max(a.bbox.y2, b.bbox.y2 + lineGap),
  };
  let inner = `<path d="${a.d}"/><path transform="translate(${bShift.toFixed(2)} ${lineGap.toFixed(2)})" d="${b.d}"/>`;
  if (flourish) {
    const y = bbox.y2 + 30;
    inner += `<path d="M ${bbox.x1 + 34} ${y} C ${bbox.x1 + 190} ${y + 52}, ${bbox.x1 + 280} ${y - 16}, ${bbox.x1 + 430} ${y + 10} S ${bbox.x2 - 110} ${y + 20}, ${bbox.x2 - 24} ${y - 10}" fill="none" stroke="url(#foil)" stroke-width="4" stroke-linecap="round"/>`;
  }
  return wrapSvg(inner, bbox, 28);
}

const outputs = {
  'merry-christmas.svg': horizontal(fonts.copperplate, 300),
  'merry-christmas-stacked.svg': stacked(fonts.copperplate, 290, { gap: 0.76 }),
  'merry-christmas-copperplate.svg': horizontal(fonts.copperplate, 300),
  'merry-christmas-copperplate-stacked.svg': stacked(fonts.copperplate, 290, { gap: 0.76 }),
  'merry-christmas-decorative.svg': stacked(fonts.decorative, 310, { flourish: true, gap: 0.78 }),
  'merry-christmas-decorative-horizontal.svg': horizontal(fonts.decorative, 300, true),
  'merry-christmas-modern.svg': horizontal(fonts.modern, 290),
  'merry-christmas-modern-stacked.svg': stacked(fonts.modern, 300, { gap: 0.86 }),
};

for (const [name, svg] of Object.entries(outputs)) {
  fs.writeFileSync(path.join(outDir, name), svg);
  console.log(name, `${(svg.length / 1024).toFixed(1)} KB`);
}
