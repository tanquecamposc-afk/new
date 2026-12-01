import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// La interfaz (chrome del navegador y páginas internas nexus://) se sirve desde dist/renderer.
export default defineConfig({
  root: 'src/renderer',
  base: './',
  plugins: [react()],
  build: {
    outDir: '../../dist/renderer',
    emptyOutDir: true,
    target: 'chrome130',
    chunkSizeWarningLimit: 1500,
  },
});
