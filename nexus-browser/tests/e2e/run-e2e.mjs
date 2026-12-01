// Ejecuta las pruebas E2E; usa Xvfb automáticamente si no hay pantalla (Linux/CI).
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const dir = path.dirname(new URL(import.meta.url).pathname);
const files = ['browser.test.mjs', 'persistence.test.mjs'].map((f) => path.join(dir, f));
const args = ['--test', '--test-concurrency=1', '--test-timeout=600000', ...files];
let cmd = process.execPath;
let full = args;
if (process.platform === 'linux' && !process.env.DISPLAY) {
  cmd = 'xvfb-run';
  full = ['-a', '-s', '-screen 0 1440x900x24', process.execPath, ...args];
}
const r = spawnSync(cmd, full, { stdio: 'inherit', env: process.env });
process.exit(r.status ?? 1);
