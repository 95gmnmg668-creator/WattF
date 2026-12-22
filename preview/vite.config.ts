import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const here = import.meta.dirname;

/** Builds the example home as plain files that work without a server. */
export default defineConfig({
  root: here, base: './', mode: 'preview',
  plugins: [react()],
  resolve: { alias: [{ find: /^\.\/source\.ts$/, replacement: join(here, 'source.ts') }, { find: /^node:(fs|path)$/, replacement: join(here, 'node.ts') }] },
  build: { outDir: '../dist-preview', emptyOutDir: true }
});
