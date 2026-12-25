import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const here = import.meta.dirname;

/** The concept for the night sky: the example home on a few real nights. */
export default defineConfig({
  root: here, base: './', mode: 'preview',
  plugins: [react()],
  resolve: { alias: [{ find: /^\.\/source\.ts$/, replacement: join(here, 'source.ts') }, { find: /^\.\/DemoBar\.tsx$/, replacement: join(here, 'Bar.tsx') }, { find: /^node:(fs|path)$/, replacement: join(here, '../node.ts') }] },
  build: { outDir: '../../dist-preview', emptyOutDir: true }
});
