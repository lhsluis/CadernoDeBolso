import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Tipo mínimo de process (o tsconfig.node não traz @types/node).
declare const process: { env: Record<string, string | undefined> };

// Porta própria (5183) para não colidir com outros projetos locais. API_PORT troca a porta da API.
const apiPort = process.env.API_PORT ?? '5010';

// Grafo estático da entrada (index-*.js e tudo que ela importa sem lazy). Preenchido no build do cliente
// e lido pelo filtro de precache do service worker. Chunks de rotas lazy ficam de fora.
const shellAssets = new Set<string>();

const shellGraphPlugin = {
  name: 'caderno-shell-graph',
  generateBundle(_options: unknown, bundle: Record<string, { type: string; isEntry?: boolean; fileName: string; imports?: string[] }>) {
    const walk = (fileName: string) => {
      if (shellAssets.has(fileName)) return;
      shellAssets.add(fileName);
      const chunk = bundle[fileName];
      for (const dep of chunk?.imports ?? []) walk(dep);
    };
    for (const chunk of Object.values(bundle)) {
      if (chunk.type === 'chunk' && chunk.isEntry) walk(chunk.fileName);
    }
  },
};

// Precache: só o app shell (HTML, entrada, CSS, fontes latinas, ícones e manifest). Dados nunca entram aqui.
// O resto (chunks lazy, fontes não latinas) vai para o cache de runtime em src/sw.ts.
const LATIN_FONT = /^assets\/[^/]+-latin-(\d{3}|wght)-normal-[^/]+\.woff2$/;
function isShellEntry(url: string): boolean {
  if (!url.startsWith('assets/')) return true; // index.html, manifest, ícones
  if (shellAssets.has(url)) return true; // entrada, CSS e imports estáticos
  if (/^assets\/index-[^/]+\.css$/.test(url)) return true;
  // Página de Ajuda (JS e CSS do próprio chunk): pequena, e precisa abrir sem internet depois de instalada.
  if (/^assets\/AjudaPage-[^/]+\.(js|css)$/.test(url)) return true;
  return LATIN_FONT.test(url);
}

// Rede local: o servidor de dev escuta em todas as interfaces (celular e outro PC da rede).
// Hosts aceitos por nome: o nome do computador (com e sem .local) e os de WEB_HOSTS (separados por vírgula).
// IPs e localhost o Vite já aceita. Nunca allowedHosts: true (desliga a proteção contra DNS rebinding).
const nomeDoComputador = (process.env.COMPUTERNAME ?? process.env.HOSTNAME ?? '').trim().toLowerCase();
const hostsExtras = (process.env.WEB_HOSTS ?? '').split(',').map((host) => host.trim().toLowerCase());
const hostsPermitidos = [nomeDoComputador, nomeDoComputador ? `${nomeDoComputador}.local` : '', ...hostsExtras].filter(
  (host, indice, lista) => host !== '' && lista.indexOf(host) === indice,
);

// Em dev, /api vai para o Flask local (só 127.0.0.1, nunca exposto na rede). Em produção o Nginx faz o mesmo proxy.
export default defineConfig(() => ({
  // Fontes pequenas (latin-ext) viram arquivo próprio, não data: URI, para caber no CSP 'self'.
  plugins: [
    react(),
    shellGraphPlugin,
    VitePWA({
      // Atualização só ativa quando o usuário toca em "Atualizar" (nunca recarrega no meio de um formulário).
      registerType: 'prompt',
      // Service worker próprio (src/sw.ts) com workbox: precache do app shell e /api sempre pela rede.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      // O registro é feito pelo hook do React (virtual:pwa-register/react), não por script no HTML.
      injectRegister: false,
      devOptions: { enabled: false },
      manifest: {
        id: '/',
        name: 'Caderno de Bolso',
        short_name: 'Caderno',
        description: 'Seu planner anual com cara de caderno: atividades, post-its, cores e previsão do tempo.',
        lang: 'pt-BR',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#fbf6ea',
        theme_color: '#fbf6ea',
        categories: ['productivity', 'lifestyle'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,woff,woff2,png,ico,svg,webmanifest}'],
        manifestTransforms: [
          async (entries) => ({
            manifest: entries.filter((entry) => isShellEntry(entry.url)),
            warnings: [],
          }),
        ],
      },
    }),
  ],
  build: {
    assetsInlineLimit: 0,
  },
  server: {
    host: true,
    port: 5183,
    strictPort: true,
    allowedHosts: hostsPermitidos,
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${apiPort}`,
      },
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
    exclude: ['e2e/**', 'node_modules/**'],
  },
}));
