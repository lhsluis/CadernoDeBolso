// Modo de desenvolvimento (Vite + React StrictMode) contra o Flask de teste. Os dados são criados pela tela ou pela API.
import { expect, test, type Page } from '@playwright/test';
import http from 'node:http';
import os from 'node:os';
import { EMAIL_DEV, SENHA_DEV } from './preparar';

const PORTA_VITE = Number(process.env.DEV_PORTA_VITE);
const PORTA_FLASK = Number(process.env.DEV_PORTA_FLASK);

/** IPv4 da rede local desta máquina (prefere 192.168.x e 10.x). Nulo se não houver. */
function ipDaRede(): string | null {
  const candidatos: string[] = [];
  for (const lista of Object.values(os.networkInterfaces())) {
    for (const info of lista ?? []) {
      if (info.family === 'IPv4' && !info.internal && !info.address.startsWith('169.254.')) candidatos.push(info.address);
    }
  }
  return candidatos.find((ip) => ip.startsWith('192.168.') || ip.startsWith('10.')) ?? candidatos[0] ?? null;
}

async function entrar(page: Page) {
  await page.goto('/entrar');
  await page.getByLabel('E-mail', { exact: true }).fill(EMAIL_DEV);
  await page.getByLabel('Senha', { exact: true }).fill(SENHA_DEV);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  // Espera sair da tela de entrada: o título do caderno também aparece nela.
  await page.waitForURL((url) => url.pathname === '/');
  await expect(page.getByRole('button', { name: 'Nova tarefa' })).toBeVisible();
}

test('"+" abre, cria e salva uma atividade', async ({ page }) => {
  await entrar(page);
  await page.goto('/?visao=dia&data=2027-01-04');
  await page.getByRole('button', { name: 'Nova tarefa' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Nova atividade' });
  await expect(dialogo).toBeVisible();
  // Regressão do StrictMode: o diálogo não pode fechar sozinho logo depois de abrir.
  await page.waitForTimeout(500);
  await expect(dialogo).toBeVisible();
  await dialogo.getByLabel('Título').fill('Consulta dev');
  await dialogo.getByLabel('Hora de início').fill('09:00');
  await dialogo.getByLabel('Hora de fim').fill('10:00');
  await dialogo.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Nova atividade' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: /Consulta dev/ }).first()).toBeVisible();
});

test('"+ post-it" abre e salva', async ({ page }) => {
  await entrar(page);
  await page.goto('/?visao=dia&data=2027-01-06');
  await page.getByRole('button', { name: '+ post-it' }).click();
  const papel = page.getByRole('dialog', { name: 'Novo post-it' });
  await expect(papel).toBeVisible();
  await page.waitForTimeout(500);
  await expect(papel).toBeVisible();
  await papel.getByLabel('Texto do post-it').fill('Lembrete dev');
  await papel.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Novo post-it' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Lembrete dev')).toBeVisible();
});

test('login e gravação pelo IP da rede', async ({ browser }) => {
  const ip = ipDaRede();
  test.skip(!ip, 'Sem IPv4 de rede local nesta máquina.');
  const contexto = await browser.newContext({ baseURL: `http://${ip}:${PORTA_VITE}`, viewport: { width: 1366, height: 768 }, serviceWorkers: 'block' });
  const page = await contexto.newPage();
  const erros: string[] = [];
  page.on('pageerror', (erro) => erros.push(erro.message));
  await entrar(page);
  await page.goto('/?visao=dia&data=2027-01-07');
  await page.getByRole('button', { name: '+ post-it' }).click();
  const papel = page.getByRole('dialog', { name: 'Novo post-it' });
  await papel.getByLabel('Texto do post-it').fill('Pelo IP da rede');
  await papel.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Novo post-it' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Pelo IP da rede')).toBeVisible();
  expect(erros).toEqual([]);
  await contexto.close();
});

test('a API não responde pelo IP da rede; o Vite encaminha /api', async () => {
  const ip = ipDaRede();
  test.skip(!ip, 'Sem IPv4 de rede local nesta máquina.');
  await expect(fetch(`http://${ip}:${PORTA_FLASK}/api/v1/health`)).rejects.toThrow();
  const pelaRede = await fetch(`http://${ip}:${PORTA_VITE}/api/v1/health`);
  expect(pelaRede.status).toBe(200);
});

test('host desconhecido no cabeçalho Host é recusado', async () => {
  const status = await new Promise<number>((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port: PORTA_VITE, path: '/', headers: { Host: 'evil.exemplo.net' } }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on('error', reject);
  });
  expect(status).toBe(403);
});

