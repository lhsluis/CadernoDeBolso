/// <reference lib="webworker" />
import { cleanupOutdatedCaches, precacheAndRoute, createHandlerBoundToURL } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { CacheFirst, NetworkOnly } from 'workbox-strategies';

// Service worker do Caderno de Bolso (vite-plugin-pwa, estratégia injectManifest).
// Regras: o precache é só a casca do app (ver manifestTransforms em vite.config.ts). /api/* NUNCA é cacheado
// pelo service worker: a leitura offline é feita pelo app (src/lib/leituraOffline.ts), com regras próprias.

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<string | { url: string; revision: string | null }>;
};

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Dados e sessão: sempre rede. Sem rede, a requisição falha como sem service worker.
registerRoute(({ url }) => url.pathname.startsWith('/api/'), new NetworkOnly());

// Assets com hash fora do precache (chunks lazy, fontes não latinas): o nome muda a cada build, então CacheFirst é seguro.
registerRoute(
  ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/assets/'),
  new CacheFirst({
    cacheName: 'caderno-assets',
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({ maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 60, purgeOnQuotaError: true }),
    ],
  }),
);

// Navegação de SPA: qualquer tela devolve o index.html da casca, exceto /api.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/api\//] }));

// Com registerType "prompt", a nova versão só ativa quando o usuário toca em "Atualizar".
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') void self.skipWaiting();
});
