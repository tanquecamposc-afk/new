// Compila el proceso principal y los preloads con esbuild (CommonJS para Electron).
import { build } from 'esbuild';
import { rmSync } from 'node:fs';

const prod = process.env.NODE_ENV === 'production';
rmSync('dist/main', { recursive: true, force: true });
rmSync('dist/preload', { recursive: true, force: true });

const common = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  sourcemap: !prod,
  minify: prod,
  logLevel: 'info',
  // pdfjs-dist es ESM puro: se carga dinámicamente en tiempo de ejecución.
  external: ['electron', 'pdfjs-dist', 'electron-updater'],
};

await build({ ...common, entryPoints: { main: 'src/main/main.ts' }, outdir: 'dist/main' });
await build({
  ...common,
  entryPoints: { ui: 'src/preload/ui.ts', web: 'src/preload/web.ts' },
  outdir: 'dist/preload',
  // Los preloads con sandbox solo pueden requerir un subconjunto de módulos.
  external: ['electron'],
});
