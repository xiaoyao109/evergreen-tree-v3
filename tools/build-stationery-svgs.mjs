import fs from 'node:fs';
import path from 'node:path';

const out = 'public/assets/stationery';
fs.mkdirSync(out, { recursive: true });

const GOLD = '#c9a464';
const GOLD_LIGHT = '#ead2a2';

function star(cx, cy, r, fill = 'currentColor') {
  const pts = [];
  for (let i = 0; i < 10; i += 1) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : r * 0.38;
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(2)},${(cy + Math.sin(a) * rr).toFixed(2)}`);
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}"/>`;
}

function branch(x1, y1, x2, y2, curve, needles = 13, spread = 1) {
  const cx = (x1 + x2) / 2 + curve;
  const cy = (y1 + y2) / 2 - Math.abs(curve) * 0.35;
  const parts = [`<path d="M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}" fill="none"/>`];
  for (let i = 1; i <= needles; i += 1) {
    const t = i / (needles + 1);
    const mt = 1 - t;
    const px = mt * mt * x1 + 2 * mt * t * cx + t * t * x2;
    const py = mt * mt * y1 + 2 * mt * t * cy + t * t * y2;
    const len = (10 + (i % 4) * 3) * spread;
    const angle = -0.95 + (i % 3) * 0.16;
    for (const side of [-1, 1]) {
      const a = angle + side * 0.9;
      const ex = px + Math.cos(a) * len * side;
      const ey = py + Math.sin(a) * len;
      parts.push(`<path d="M ${px.toFixed(1)} ${py.toFixed(1)} Q ${(px + (ex - px) * 0.55).toFixed(1)} ${(py + (ey - py) * 0.4).toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}"/>`);
    }
  }
  return parts.join('');
}

function holly(x, y, scale = 1, flip = 1) {
  return `<g transform="translate(${x} ${y}) scale(${flip * scale} ${scale})">
    <path d="M0 0 C-4 -14 -18 -22 -30 -14 C-24 -8 -20 -2 -18 6 C-12 0 -7 -2 0 0Z"/>
    <path d="M0 0 C4 -15 18 -23 31 -15 C25 -8 20 -2 18 6 C12 0 7 -2 0 0Z"/>
    <circle cx="-20" cy="-12" r="3.2" fill="currentColor" stroke="none"/>
    <circle cx="-10" cy="-7" r="2.8" fill="currentColor" stroke="none"/>
    <circle cx="19" cy="-12" r="3.2" fill="currentColor" stroke="none"/>
  </g>`;
}

function crestMark(scale = 1) {
  return `<g transform="translate(120 120) scale(${scale}) translate(-120 -120)" stroke="currentColor" fill="none" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="120" cy="120" r="94" opacity=".8"/>
    <circle cx="120" cy="120" r="88" opacity=".45"/>
    ${star(120, 55, 16)}
    ${branch(118, 156, 55, 96, -18, 12, 1.0)}
    ${branch(122, 156, 185, 96, 18, 12, 1.0)}
    <path d="M 89 166 Q 120 180 151 166" opacity=".7"/>
    <path d="M 104 172 Q 120 181 136 172" opacity=".45"/>
    ${holly(74, 128, 0.62, -1)}
    ${holly(166, 128, 0.62, 1)}
    <circle cx="120" cy="120" r="2" fill="currentColor" stroke="none"/>
    <circle cx="44" cy="120" r="1.7" fill="currentColor" stroke="none"/>
    <circle cx="196" cy="120" r="1.7" fill="currentColor" stroke="none"/>
  </g>`;
}

function crestSvg(color = GOLD, mask = false) {
  const stroke = mask ? '#fff' : color;
  const fill = mask ? '#fff' : color;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" role="img" aria-labelledby="title">
  <title id="title">Evergreen Nocturne pine and star crest</title>
  <g color="${stroke}" fill="${fill}">${crestMark(1)}</g>
</svg>\n`;
}

fs.writeFileSync(path.join(out, 'crest.svg'), crestSvg(GOLD));
fs.writeFileSync(path.join(out, 'crest-ivory.svg'), crestSvg('#f0ddb3'));
fs.writeFileSync(path.join(out, 'crest-burgundy.svg'), crestSvg('#64242a'));
fs.writeFileSync(path.join(out, 'crest-mask.svg'), crestSvg('#ffffff', true));

const divider = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 54" role="img" aria-labelledby="title">
  <title id="title">Pine and star divider</title>
  <g color="${GOLD}" fill="${GOLD}" stroke="${GOLD}" stroke-width="1.1" stroke-linecap="round" fill="none">
    <path d="M20 27 H184" opacity=".5"/><path d="M336 27 H500" opacity=".5"/>
    <path d="M184 27 C214 27 222 16 242 16" opacity=".8"/>
    <path d="M336 27 C306 27 298 16 278 16" opacity=".8"/>
    <path d="M242 16 C252 8 262 8 270 15" opacity=".7"/>
    ${branch(220, 41, 184, 20, 7, 5, 0.48)}
    ${branch(300, 41, 336, 20, -7, 5, 0.48)}
    ${star(260, 18, 8)}
  </g>
</svg>\n`;
fs.writeFileSync(path.join(out, 'pine-divider.svg'), divider);

const linerMotif = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="480" viewBox="0 0 360 480">
  <g fill="none" stroke="${GOLD}" stroke-width="1.05" stroke-linecap="round" opacity=".78">
    <path d="M180 430 C168 360 168 300 180 240 C192 300 192 360 180 430"/>
    <path d="M180 350 C150 325 132 310 108 302 M180 350 C210 325 228 310 252 302"/>
    <path d="M180 300 C150 278 136 260 118 247 M180 300 C210 278 224 260 242 247"/>
    <path d="M180 250 C158 230 146 215 136 196 M180 250 C202 230 214 215 224 196"/>
    ${branch(180, 420, 136, 342, -18, 15, 1.15)}
    ${branch(180, 420, 224, 342, 18, 15, 1.15)}
    ${branch(180, 320, 132, 232, -22, 13, 1.0)}
    ${branch(180, 320, 228, 232, 22, 13, 1.0)}
    ${branch(180, 218, 148, 152, -12, 10, 0.85)}
    ${branch(180, 218, 212, 152, 12, 10, 0.85)}
    ${holly(108, 296, 0.9, -1)}
    ${holly(252, 296, 0.9, 1)}
    ${star(180, 112, 13)}
    <path d="M123 130 C145 118 158 122 180 136 C202 122 215 118 237 130" opacity=".75"/>
    <path d="M143 150 C160 142 170 144 180 152 C190 144 200 142 217 150" opacity=".55"/>
    <circle cx="180" cy="72" r="1.6" fill="${GOLD}" stroke="none"/>
    <circle cx="98" cy="180" r="1.4" fill="${GOLD}" stroke="none"/>
    <circle cx="262" cy="180" r="1.4" fill="${GOLD}" stroke="none"/>
  </g>
</svg>\n`;
fs.writeFileSync(path.join(out, 'liner-botanical.svg'), linerMotif);

// Deterministic, low-contrast cotton fibre tile. No random runtime noise:
// every line is fixed, so it remains a designed material rather than a filter.
function rng(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}
const rand = rng(20261212);
const fibres = [];
for (let i = 0; i < 120; i += 1) {
  const x = rand() * 512;
  const y = rand() * 512;
  const len = 10 + rand() * 46;
  const bend = (rand() - 0.5) * 12;
  const a = -0.4 + rand() * 0.8;
  const x2 = x + Math.cos(a) * len;
  const y2 = y + Math.sin(a) * len;
  fibres.push(`<path d="M${x.toFixed(1)} ${y.toFixed(1)} Q${(x + (x2 - x) * 0.5 + bend).toFixed(1)} ${(y + (y2 - y) * 0.5 - bend).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}"/>`);
}
const fibreTile = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="none"/>
  <g fill="none" stroke="#8a6642" stroke-width=".55" stroke-linecap="round" opacity=".15">${fibres.join('')}</g>
  <g fill="none" stroke="#fffdf5" stroke-width=".7" stroke-linecap="round" opacity=".2">${fibres.slice(20, 85).map((d) => d.replace('<path ', '<path transform="translate(2 1)" ')).join('')}</g>
</svg>\n`;
fs.writeFileSync(path.join(out, 'paper-fibre.svg'), fibreTile);

const wax = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-labelledby="title">
  <title id="title">Burgundy sealing wax with pine and star crest</title>
  <defs>
    <radialGradient id="wax" cx="38%" cy="28%" r="72%">
      <stop offset="0" stop-color="#a94f54"/><stop offset=".32" stop-color="#7d2832"/><stop offset=".72" stop-color="#58141e"/><stop offset="1" stop-color="#3c0b13"/>
    </radialGradient>
    <radialGradient id="rim" cx="50%" cy="50%" r="50%">
      <stop offset=".78" stop-color="#f3c5a8" stop-opacity="0"/><stop offset=".93" stop-color="#e8ac8d" stop-opacity=".38"/><stop offset="1" stop-color="#7a1d27" stop-opacity="0"/>
    </radialGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="10" stdDeviation="9" flood-color="#120407" flood-opacity=".55"/></filter>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch" result="n"/><feColorMatrix in="n" type="saturate" values="0"/><feComponentTransfer><feFuncA type="table" tableValues="0 .12"/></feComponentTransfer></filter>
    <clipPath id="wax-clip"><path d="M256 34 C304 26 342 52 364 86 C390 122 424 142 442 182 C462 226 450 274 430 312 C412 348 410 392 374 422 C338 452 298 458 256 470 C214 458 174 452 138 422 C102 392 100 348 82 312 C62 274 50 226 70 182 C88 142 122 122 148 86 C170 52 208 26 256 34Z"/></clipPath>
  </defs>
  <g filter="url(#shadow)">
    <path d="M256 34 C304 26 342 52 364 86 C390 122 424 142 442 182 C462 226 450 274 430 312 C412 348 410 392 374 422 C338 452 298 458 256 470 C214 458 174 452 138 422 C102 392 100 348 82 312 C62 274 50 226 70 182 C88 142 122 122 148 86 C170 52 208 26 256 34Z" fill="url(#wax)"/>
    <path d="M256 34 C304 26 342 52 364 86 C390 122 424 142 442 182 C462 226 450 274 430 312 C412 348 410 392 374 422 C338 452 298 458 256 470 C214 458 174 452 138 422 C102 392 100 348 82 312 C62 274 50 226 70 182 C88 142 122 122 148 86 C170 52 208 26 256 34Z" fill="url(#rim)" opacity=".65"/>
    <ellipse cx="256" cy="250" rx="132" ry="138" fill="#4d111a" opacity=".38"/>
    <g transform="translate(256 256) scale(1.42) translate(-120 -120)" color="#d7aa78" fill="#d7aa78" opacity=".9">${crestMark(1)}</g>
  </g>
  <rect width="512" height="512" filter="url(#grain)" opacity=".55" clip-path="url(#wax-clip)"/>
</svg>\n`;
fs.writeFileSync(path.join(out, 'wax-seal.svg'), wax);
const waxGold = wax
  .replace('Burgundy sealing wax', 'Antique gold sealing wax')
  .replace(/#a94f54/g, '#e5c083')
  .replace(/#7d2832/g, '#b8894b')
  .replace(/#58141e/g, '#86572b')
  .replace(/#3c0b13/g, '#55331a')
  .replace(/#f3c5a8/g, '#fff0c9')
  .replace(/#e8ac8d/g, '#d8b47a')
  .replace(/#7a1d27/g, '#8a5a2d')
  .replace(/#4d111a/g, '#70451f')
  .replace(/#d7aa78/g, '#5b3420');
fs.writeFileSync(path.join(out, 'wax-seal-gold.svg'), waxGold);

console.log('stationery SVGs written');
