import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  base: './',
  publicDir: 'public',
  build: {
    sourcemap: false,
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
        owner: resolve(root, 'owner.html'),
      },
    },
  },
  server: { host: true },
  preview: { host: true },
});
