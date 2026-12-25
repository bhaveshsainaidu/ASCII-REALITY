import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';

/**
 * Generates an offline-first Service Worker (`sw.js`) with the exact list of
 * bundled build assets so the app works reliably with zero internet access
 * after its initial load — with no external CDN or Workbox runtime dependency.
 */
function offlineServiceWorkerPlugin(): Plugin {
  return {
    name: 'ascii-reality-offline-sw',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = new Set<string>(['./', './index.html', './manifest.webmanifest', './icon.svg']);
      const hash = createHash('sha256');

      for (const fileName of Object.keys(bundle)) {
        if (fileName.endsWith('.map')) continue;
        assets.add(`./${fileName}`);
        hash.update(fileName);
        const item = bundle[fileName];
        if (item && 'code' in item && typeof item.code === 'string') {
          hash.update(item.code.slice(0, 2048));
        } else if (item && 'source' in item) {
          hash.update(typeof item.source === 'string' ? item.source.slice(0, 2048) : item.source);
        }
      }

      const version = hash.digest('hex').slice(0, 12);
      const assetList = Array.from(assets).sort();

      const swSource = `/* ASCII REALITY — Offline-first Service Worker (build ${version}) */
const CACHE_NAME = 'ascii-reality-${version}';
const PRECACHE_URLS = ${JSON.stringify(assetList, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('ascii-reality-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Privacy invariant: never intercept or proxy external origins, blob:, or data: URLs.
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html').then((cached) =>
        cached || fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        }).catch(() => cached || new Response('Offline', { status: 503 }))
      )
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
`;

      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: swSource,
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), offlineServiceWorkerPlugin()],
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    assetsInlineLimit: 4096,
  },
});
