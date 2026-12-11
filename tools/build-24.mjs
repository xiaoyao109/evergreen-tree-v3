import { spawnSync } from 'node:child_process';

/**
 * 构建 24 张照片压力场景：把虚拟照片 glob 指向 tests/fixtures/photos24。
 * 产物在 dist24/，用 npm run preview:24 打开。
 */
const command = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const result = spawnSync(command, ['vite', 'build', '--outDir', 'dist24'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    PHOTO_GLOB: '/tests/fixtures/photos24/**/*.{jpg,jpeg,png,webp}',
  },
});
process.exit(result.status ?? 1);
