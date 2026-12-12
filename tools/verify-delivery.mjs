import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { findBrowser } from './browser-path.mjs';

const root = process.cwd();
const stamp = new Date().toISOString().slice(0, 10).replaceAll('-', '');
const packageName = `Evergreen-Nocturne-V9-Source-${stamp}`;
const zipPath = join(root, `${packageName}.zip`);
const stageRoot = join(tmpdir(), `evergreen-v9-delivery-${Date.now()}`);
const stage = join(stageRoot, packageName);
const clean = join(stageRoot, `${packageName}-clean`);
mkdirSync(stageRoot, { recursive: true });
mkdirSync(stage, { recursive: true });

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const logs = [];
const steps = [];

function run(label, command, args, cwd, timeout = 600000) {
  const started = Date.now();
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    timeout,
    env: { ...process.env, CHROME_PATH: process.env.CHROME_PATH || findBrowser() },
    shell: process.platform === 'win32' && command.endsWith('.cmd'),
  });
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.trim();
  logs.push(`\n$ ${command} ${args.join(' ')} (${cwd})\n${output}`);
  steps.push({ label, command: `${command} ${args.join(' ')}`, code: result.status, ms: Date.now() - started });
  if (result.status !== 0) {
    throw new Error(`${label} failed (${result.status})\n${output.slice(-2400)}`);
  }
  return output;
}

try {
  // 1. Stage source, excluding generated and private/working artifacts.
  const systemRoot = process.env.SystemRoot || 'C:\\Windows';
  const copy = spawnSync(join(systemRoot, 'System32', 'robocopy.exe'), [
    root, stage, '/E', '/NFL', '/NDL', '/NJH', '/NJS', '/NP',
    '/XD', 'node_modules', 'dist', 'dist-standalone', '.git', 'delivery', 'gh-pages-v7', 'tmp', 'shots', 'reports', 'docs\\design-references',
    '/XF', '*.zip',
  ], { stdio: 'ignore' });
  // Robocopy uses 0–7 for successful copies (1 means "files copied").
  if (copy.status === null || copy.status >= 8) throw new Error(`robocopy failed with ${copy.status}`);

  for (const required of ['package.json', 'package-lock.json', 'tests/unit', 'tools/run-unit-tests.mjs', 'src/App.js', 'lite.html', 'public/diag.html', 'vite.config.js']) {
    if (!existsSync(join(stage, required))) throw new Error(`delivery is missing ${required}`);
  }
  const pkg = JSON.parse(readFileSync(join(stage, 'package.json'), 'utf8'));
  const lock = JSON.parse(readFileSync(join(stage, 'package-lock.json'), 'utf8'));
  if (pkg.version !== '9.0.0') throw new Error(`unexpected package version ${pkg.version}`);
  if (lock.version !== pkg.version || lock.packages?.['']?.version !== pkg.version) {
    throw new Error(`package-lock version ${lock.version}/${lock.packages?.['']?.version} does not match ${pkg.version}`);
  }

  // 2. Zip via bsdtar (Windows ships it; keeps paths and binary assets intact).
  if (existsSync(zipPath)) rmSync(zipPath, { force: true });
  execFileSync(join(systemRoot, 'System32', 'tar.exe'), ['-a', '-c', '-f', zipPath, '-C', stageRoot, packageName], { stdio: 'ignore' });

  // 3. Clean extraction, install, build and test without the working node_modules.
  mkdirSync(clean, { recursive: true });
  execFileSync(join(systemRoot, 'System32', 'tar.exe'), ['-xf', zipPath, '-C', clean], { stdio: 'ignore' });
  const cleanProject = join(clean, packageName);
  run('clean npm ci', npm, ['ci', '--no-audit', '--no-fund'], cleanProject, 600000);
  run('clean npm test', npm, ['test'], cleanProject, 300000);
  run('clean npm run build', npm, ['run', 'build'], cleanProject, 300000);
  run('clean npm run build:standalone', npm, ['run', 'build:standalone'], cleanProject, 300000);

  const distFile = join(cleanProject, 'dist', 'index.html');
  const liteFile = join(cleanProject, 'dist', 'lite.html');
  const standaloneFile = join(cleanProject, 'dist', 'standalone.html');
  if (!existsSync(distFile) || !existsSync(liteFile) || !existsSync(standaloneFile)) {
    throw new Error('clean build did not produce index.html / lite.html / standalone.html');
  }

  const result = {
    generatedAt: new Date().toISOString(),
    package: `${packageName}.zip`,
    zipBytes: statSync(zipPath).size,
    cleanProject,
    steps,
    artifacts: {
      index: statSync(distFile).size,
      lite: statSync(liteFile).size,
      standalone: statSync(standaloneFile).size,
    },
    logs: logs.join('\n').split('\n').slice(-220),
  };
  mkdirSync(join(root, 'reports'), { recursive: true });
  writeFileSync(join(root, 'reports', 'v9-clean-rebuild.json'), JSON.stringify(result, null, 2));
  writeFileSync(join(root, `${packageName}-clean-rebuild.log`), logs.join('\n'));
  console.log(`CLEAN DELIVERY PASS: ${result.package}`);
  console.log(`zip=${(result.zipBytes / 1024 / 1024).toFixed(2)} MB, index=${(result.artifacts.index / 1024).toFixed(1)} KB, lite=${(result.artifacts.lite / 1024).toFixed(1)} KB, standalone=${(result.artifacts.standalone / 1024 / 1024).toFixed(2)} MB`);
} finally {
  // Keep the clean project for inspection on failure; remove only if explicitly requested.
  if (process.env.KEEP_V9_CLEAN !== '1' && steps.every((step) => step.code === 0)) {
    rmSync(stageRoot, { recursive: true, force: true });
  }
}
