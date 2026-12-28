// E2E do modo de desenvolvimento: o Vite (npm run dev, com React StrictMode) e um Flask de teste sobem em
// portas livres escolhidas pelo globalSetup (e2e-dev/preparar.ts), com banco temporário. Cobre o que o build
// não mostra e o acesso pelo IP da rede. Roda com: npm run e2e:dev. Não toca em 5010/5183 nem em app.db.
import { defineConfig } from '@playwright/test';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pythonDoBackend } from './e2e/ambiente';

const RAIZ_FRONT = path.dirname(fileURLToPath(import.meta.url));

// Só variáveis comuns aqui. Portas, URL e banco são definidos no globalSetup, antes dos workers.
Object.assign(process.env, {
  APP_ENV: 'development',
  SECRET_KEY: crypto.randomBytes(32).toString('hex'),
  FRONTEND_DIST: path.join(RAIZ_FRONT, 'dist-inexistente-dev'),
  TRUST_PROXY: 'false',
  PYTHONIOENCODING: 'utf-8',
  E2E_PYTHON: pythonDoBackend(),
});

export default defineConfig({
  testDir: './e2e-dev',
  globalSetup: './e2e-dev/preparar.ts',
  globalTeardown: './e2e-dev/desligar.ts',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  // Um login por teste costuma bastar: o limite de 5 logins por minuto é por IP, e o Vite encaminha tudo como 127.0.0.1.
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    // Definida pelo globalSetup (DEV_BASE_URL), que roda antes dos workers.
    baseURL: process.env.DEV_BASE_URL,
    channel: 'chrome',
    viewport: { width: 1366, height: 768 },
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'dev', testMatch: /desenvolvimento\.spec\.ts/ }],
});
