import { readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const testDir = resolve(root, 'tests/unit');

function walk(dir) {
  if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) return [];
  const files = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) files.push(...walk(full));
    else if (/\.test\.js$/.test(name)) files.push(full);
  }
  return files.sort();
}

const files = walk(testDir);
if (!files.length) {
  console.error(`[tests] no *.test.js found under ${testDir}. Refusing to report a green run.`);
  process.exit(1);
}

const result = spawnSync(process.execPath, [
  '--test',
  '--test-reporter=tap',
  ...files,
], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 16 * 1024 * 1024,
});

if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);

const stdout = result.stdout || '';
const passCount = (stdout.match(/^ok \d+/gm) || []).length;
const failCount = (stdout.match(/^not ok \d+/gm) || []).length;
const summary = stdout.match(/^# (pass|fail) (\d+)/gm) || [];

if (result.status !== 0 || failCount > 0) {
  console.error(`[tests] failed: exit=${result.status}, pass=${passCount}, fail=${failCount}`);
  process.exit(result.status || 1);
}
if (passCount === 0) {
  console.error('[tests] zero test cases executed. Refusing to report success.');
  process.exit(1);
}

console.log(`[tests] ${passCount} test case(s) passed across ${files.length} file(s).`);
