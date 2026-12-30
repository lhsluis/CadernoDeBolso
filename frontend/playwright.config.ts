import { defineConfig } from '@playwright/test';

// Porta do Flask de teste. Padrão 5055; E2E_PORT permite trocar se estiver ocupada.
const PORTA = Number(process.env.E2E_PORT ?? 5055);
// Lembretes por push (sino e Lembrar) rodam por padrão: E2E_PUSH=0 desliga a inscrição simulada.
if (process.env.E2E_PUSH === undefined) process.env.E2E_PUSH = '1';

// Os testes rodam contra o Flask real (backend/) servindo frontend/dist. Ver e2e/global-setup.ts.
// Dois projetos, cada um com um IP de cliente próprio (X-Forwarded-For, só no ambiente de teste com
// TRUST_PROXY=true), para o limite de 3 cadastros e 5 logins por minuto não se misturar entre eles.
export default defineConfig({
  testDir: './e2e',
  // Capturas ficam fora da suíte padrão: só rodam com --project=capturas.
  // Capturas ficam fora de qualquer execução normal (npm run e2e): só rodam quando o comando pede o projeto "capturas".
  testIgnore: process.argv.some((a) => a.includes('capturas')) ? [] : /capturas\.spec\.ts/,
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  workers: 3,
  fullyParallel: true,
  retries: 0,
  // Testes curtos: a suíte do caderno roda em paralelo (um usuário por worker). Roteiros longos sobem o limite no próprio teste.
  timeout: 30_000,
  expect: { timeout: 5_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORTA}`,
    channel: 'chrome',
    actionTimeout: 5_000,
    navigationTimeout: 10_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      // Página de Ajuda: 1366x768 e 375x812.
      name: 'ajuda',
      testMatch: /ajuda\.spec\.ts/,
      use: { viewport: { width: 1366, height: 768 }, extraHTTPHeaders: { 'X-Forwarded-For': '203.0.113.40' } },
    },
    {
      name: 'ajuda-celular',
      testMatch: /ajuda\.spec\.ts/,
      use: { viewport: { width: 375, height: 812 }, extraHTTPHeaders: { 'X-Forwarded-For': '203.0.113.41' } },
    },
    {
      name: 'computador',
      testMatch: /roteiro\.spec\.ts/,
      use: {
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'caderno',
      testMatch: /(caderno|adesivos|cenas)\.spec\.ts/,
      use: {
        viewport: { width: 1366, height: 768 },
        extraHTTPHeaders: { 'X-Forwarded-For': '203.0.113.30' },
      },
    },
    {
      // Notas do diário no caderno real: computador, celular e tablet em pé (810 x 1080), cada um com IP próprio.
      name: 'diario',
      testMatch: /diario\.spec\.ts/,
      use: { viewport: { width: 1366, height: 768 }, extraHTTPHeaders: { 'X-Forwarded-For': '203.0.113.90' } },
    },
    {
      name: 'diario-celular',
      testMatch: /diario\.spec\.ts/,
      use: { viewport: { width: 390, height: 844 }, extraHTTPHeaders: { 'X-Forwarded-For': '203.0.113.91' } },
    },
    {
      name: 'diario-tablet',
      testMatch: /diario\.spec\.ts/,
      use: { viewport: { width: 810, height: 1080 }, extraHTTPHeaders: { 'X-Forwarded-For': '203.0.113.92' } },
    },
    {
      name: 'impressao',
      testMatch: /impressao\.spec\.ts/,
      use: { viewport: { width: 1366, height: 768 }, extraHTTPHeaders: { 'X-Forwarded-For': '203.0.113.60' } },
    },
    {
      name: 'visoes-320',
      testMatch: /visoes-320\.spec\.ts/,
      use: { viewport: { width: 320, height: 640 }, extraHTTPHeaders: { 'X-Forwarded-For': '203.0.113.70' } },
    },
    {
      name: 'feriados',
      testMatch: /feriados\.spec\.ts/,
      use: { viewport: { width: 1366, height: 768 }, extraHTTPHeaders: { 'X-Forwarded-For': '203.0.113.50' } },
    },
    {
      name: 'feriados-celular',
      testMatch: /feriados\.spec\.ts/,
      use: { viewport: { width: 375, height: 812 }, extraHTTPHeaders: { 'X-Forwarded-For': '203.0.113.51' } },
    },
    {
      // Capturas das quatro larguras: fora da suíte padrão (npm run capturas).
      name: 'capturas',
      testMatch: /capturas\.spec\.ts/,
      use: { viewport: { width: 1366, height: 768 } },
    },
    {
      // Segurança da conta (2FA e passkeys): IP por teste, sem cabeçalho fixo. Dois tamanhos para as capturas.
      name: 'seguranca',
      testMatch: /(seguranca|redefinicao)\.spec\.ts/,
      use: { viewport: { width: 1366, height: 768 } },
    },
    {
      name: 'seguranca-celular',
      testMatch: /(seguranca|redefinicao)\.spec\.ts/,
      use: { viewport: { width: 375, height: 812 } },
    },
    {
      // Sino de notificações sem push: contador, abrir e centralizar, dois avisos num item, apagar, marcar e limpar.
      name: 'sino',
      testMatch: /sino\.spec\.ts/,
      use: { viewport: { width: 1366, height: 768 } },
    },
    {
      name: 'sino-celular',
      testMatch: /sino\.spec\.ts/,
      use: { viewport: { width: 375, height: 812 } },
    },
    {
      // Lembretes por push (E2E_PUSH=1): inscrição simulada, aviso pelo CDP e clique no service worker.
      name: 'lembretes',
      testMatch: /lembretes\.spec\.ts/,
      use: { viewport: { width: 1366, height: 768 }, extraHTTPHeaders: { 'X-Forwarded-For': '203.0.113.59' } },
    },
    {
      name: 'lembretes-celular',
      testMatch: /lembretes\.spec\.ts/,
      use: { viewport: { width: 375, height: 812 }, extraHTTPHeaders: { 'X-Forwarded-For': '203.0.113.159' } },
    },
    {
      // PWA: instalação, casca offline, leitura guardada, bloqueio ao salvar sem rede e limpeza ao sair.
      name: 'pwa',
      testMatch: /pwa\.spec\.ts/,
      use: { viewport: { width: 1366, height: 768 } },
    },
    {
      // Troca o sw.js do build: roda sozinho, depois dos outros projetos.
      name: 'pwa-atualizacao',
      testMatch: /pwa-atualizacao\.spec\.ts/,
      dependencies: ['computador', 'caderno', 'celular', 'pwa', 'seguranca', 'seguranca-celular'],
      use: { viewport: { width: 1366, height: 768 } },
    },
    {
      // Adesivos soltos: 1366x768, 768x1024 (tablet) e 375x812 (celular); um IP de cliente por largura.
      name: 'soltos-computador',
      testMatch: /adesivos-soltos\.spec\.ts/,
      use: { viewport: { width: 1366, height: 768 }, extraHTTPHeaders: { 'X-Forwarded-For': '203.0.113.70' } },
    },
    {
      name: 'soltos-tablet',
      testMatch: /adesivos-soltos\.spec\.ts/,
      use: { viewport: { width: 768, height: 1024 }, extraHTTPHeaders: { 'X-Forwarded-For': '203.0.113.71' } },
    },
    {
      name: 'soltos-celular',
      testMatch: /adesivos-soltos\.spec\.ts/,
      use: { viewport: { width: 375, height: 812 }, extraHTTPHeaders: { 'X-Forwarded-For': '203.0.113.72' } },
    },
    {
      name: 'celular',
      testMatch: /celular\.spec\.ts/,
      use: { viewport: { width: 375, height: 812 } },
    },
    {
      // Celular e tablet deitados (568x320 a 932x430) e espelho em 375, 768 e 1366: roda por padrão.
      name: 'deitado',
      testMatch: /deitado\.spec\.ts/,
      use: { viewport: { width: 844, height: 390 }, extraHTTPHeaders: { 'X-Forwarded-For': '203.0.113.80' } },
    },
  ],
});
