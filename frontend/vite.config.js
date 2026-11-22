import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * Stamp dist/service-worker.js with this build's ID and asset list.
 * The ID is a hash of the emitted file names (which are content-hashed), so an unchanged build
 * gives a byte-identical worker and a changed one gives a new worker that replaces the old cache.
 */
function stampServiceWorker() {
  let outDir = 'dist';
  let assets = [];
  return {
    name: 'birdy-stamp-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    generateBundle(_options, bundle) {
      // Precache code, styles and the Latin font files. Other font subsets (Cyrillic, Greek,
      // Vietnamese…) are only fetched if a page needs those characters, then cached on use.
      assets = Object.keys(bundle)
        .filter((name) => name.startsWith('assets/'))
        .filter((name) => !name.endsWith('.woff2') || /-latin-wght-/.test(name))
        .sort()
        .map((name) => `/${name}`);
    },
    closeBundle() {
      const swPath = join(outDir, 'service-worker.js');
      if (!existsSync(swPath)) return;
      const buildId = createHash('sha256').update(assets.join('\n')).digest('hex').slice(0, 12);
      const source = readFileSync(swPath, 'utf-8')
        .replace('__BUILD_ID__', buildId)
        .replace('/* __PRECACHE_ASSETS__ */', assets.map((a) => JSON.stringify(a)).join(', '));
      writeFileSync(swPath, source);
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), stampServiceWorker()],
  server: {
    port: 3000,
    // Proxy API requests to the backend during development.
    // 3001 is the LIVE backend; for branch work run a dev backend on another port and set
    // API_PROXY_TARGET, e.g. API_PROXY_TARGET=http://127.0.0.1:3003 npm run dev
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET || 'http://localhost:3001',
        changeOrigin: true,
      }
    }
  },
  build: {
    // Copy public folder files to dist root
    copyPublicDir: true,
    rollupOptions: {
      // Ensure service worker is not bundled
      input: {
        main: './index.html'
      }
    }
  }
});
