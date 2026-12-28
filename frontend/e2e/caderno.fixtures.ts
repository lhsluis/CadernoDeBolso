// Fixtures do caderno: um usuário por worker (criado pela API, com o IP do worker) e páginas com a sessão dele.
import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import path from 'node:path';
import { PASTA_CAPTURAS } from './ambiente';
import { arquivoDaConta, emailDaConta, ipDaConta } from './contas';


export interface Conta {
  email: string;
  ip: string;
  estado: string;
}

/** Conta já criada no global-setup, pelo índice (o do worker, ou 3 para o isolamento). */
export function contaPorIndice(indice: number): Conta {
  const pasta = process.env.E2E_CONTAS_DIR ?? '';
  return { email: emailDaConta(indice), ip: ipDaConta(indice), estado: arquivoDaConta(pasta, indice) };
}

/** Escrita pela API com CSRF (preparação de dados; a tela só entra no que o teste verifica). */
export async function escrever(page: Page, metodo: 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, dados?: unknown) {
  const csrf = (await (await page.request.get('/api/v1/auth/csrf')).json()) as { csrf_token: string };
  const resposta = await page.request.fetch(`/api/v1${url}`, {
    method: metodo,
    data: dados,
    headers: { 'X-CSRFToken': csrf.csrf_token },
  });
  if (!resposta.ok()) throw new Error(`${metodo} ${url} falhou: ${resposta.status()} ${await resposta.text()}`);
  return resposta.status() === 204 ? null : resposta.json();
}

export async function noServidor(page: Page, from: string, to: string): Promise<Array<Record<string, unknown>>> {
  const resposta = await page.request.get(`/api/v1/activities?from=${from}&to=${to}`);
  expect(resposta.ok()).toBeTruthy();
  return (await resposta.json()) as Array<Record<string, unknown>>;
}

export async function capturar(page: Page, nome: string) {
  if (!PASTA_CAPTURAS) return;
  await page.screenshot({ path: path.join(PASTA_CAPTURAS, nome), animations: 'disabled' });
}

type Fixtures = { pagina: Page; contexto: BrowserContext };
type WorkerFixtures = { conta: Conta };

export const test = base.extend<Fixtures, WorkerFixtures>({
  conta: [
    async ({}, use, workerInfo) => {
      await use(contaPorIndice(workerInfo.parallelIndex));
    },
    { scope: 'worker' },
  ],

  contexto: async ({ browser, conta }, use) => {
    const contexto = await browser.newContext({
      storageState: conta.estado,
      // Sem service worker: as respostas mockadas (page.route) chegam à página, inclusive a previsão das capturas.
      serviceWorkers: 'block',
      viewport: { width: 1366, height: 768 },
      extraHTTPHeaders: { 'X-Forwarded-For': conta.ip },
    });
    await use(contexto);
    await contexto.close();
  },

  pagina: async ({ contexto }, use) => {
    const pagina = await contexto.newPage();
    await use(pagina);
  },
});

export { expect };

