import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(process.argv[2] || 'delivery/Evergreen-Nocturne-V9.1-2026-12-12');
const required = [
  'README.md',
  'RELEASE_CHECKLIST.md',
  'dist/index.html',
  'dist/lite.html',
  'dist/stationery.html',
  'dist/standalone.html',
  'offline-standalone.html',
  'docs/stationery-design-system.md',
  'docs/stationery-reference-analysis.md',
  'screenshots/mobile-evergreen-envelope.png',
  'screenshots/mobile-evergreen-paper.png',
  'screenshots/open-sequence-contact-sheet.png',
  'reports/v9.1-stationery-audit.json',
  'reports/v9.1-standalone-audit.json',
];

const files = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) walk(full);
    else files.push(full);
  }
}
walk(root);

const missing = required.filter((name) => !files.includes(join(root, name)));
if (missing.length) {
  console.error('missing:', missing);
  process.exit(1);
}

const forbidden = files.filter((name) => /stationery-refs|ref-(green|copper|blind)/i.test(name));
if (forbidden.length) {
  console.error('reference assets leaked:', forbidden);
  process.exit(1);
}

const lines = [];
for (const file of files.sort()) {
  if (file.endsWith('MANIFEST.sha256')) continue;
  const hash = createHash('sha256').update(readFileSync(file)).digest('hex');
  lines.push(`${hash}  ${relative(root, file).replaceAll('\\', '/')}`);
}
writeFileSync(join(root, 'MANIFEST.sha256'), `${lines.join('\n')}\n`);

const distBytes = files.filter((f) => f.includes(`${join(root, 'dist')}`)).reduce((sum, f) => sum + statSync(f).size, 0);
const standaloneBytes = statSync(join(root, 'offline-standalone.html')).size;
const totalBytes = files.reduce((sum, f) => sum + statSync(f).size, 0);
console.log(JSON.stringify({ files: files.length, distMB: +(distBytes / 1048576).toFixed(2), standaloneMB: +(standaloneBytes / 1048576).toFixed(2), totalMB: +(totalBytes / 1048576).toFixed(2) }, null, 2));
