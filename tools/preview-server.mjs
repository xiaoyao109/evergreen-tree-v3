import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * The tests need a built production preview, not a dev-only tree. If the
 * requested port is already serving something, reuse it; otherwise start
 * `vite preview` for the duration of the test.
 */
export async function ensurePreview(port = 4173) {
  const url = `http://127.0.0.1:${port}/`;
  try {
    const response = await fetch(url, { method: 'HEAD' });
    if (response.ok) return { url, stop: async () => {} };
  } catch { /* start below */ }

  const vite = resolve(process.cwd(), 'node_modules/vite/bin/vite.js');
  if (!existsSync(vite)) throw new Error(`vite not installed at ${vite}; run npm ci first`);
  const child = spawn(process.execPath, [vite, 'preview', '--host', '127.0.0.1', '--port', String(port)], {
    cwd: process.cwd(),
    stdio: 'ignore',
    windowsHide: true,
  });
  for (let i = 0; i < 50; i += 1) {
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 200));
    try {
      const response = await fetch(url, { method: 'HEAD' });
      if (response.ok) {
        return {
          url,
          stop: async () => {
            child.kill();
            await new Promise((resolvePromise) => setTimeout(resolvePromise, 200));
          },
        };
      }
    } catch { /* retry */ }
  }
  child.kill();
  throw new Error(`preview did not become ready at ${url}`);
}
