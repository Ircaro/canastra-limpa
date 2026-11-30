import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const version = readFileSync(new URL('./version.txt', import.meta.url), 'utf8').trim();

export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(version),
  },
  server: {
    proxy: {
      '/ws': { target: 'ws://localhost:8090', ws: true },
      '/api': 'http://localhost:8090',
    },
  },
});
