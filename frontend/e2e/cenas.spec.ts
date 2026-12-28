// Paisagens do cabeçalho: a cena muda no próximo login, fica igual ao trocar de visão, a continuação da Semana
// usa a mesma cena, e a caixa mantém a proporção (13:2, 4:1 no celular) sem rolagem horizontal.
// Capturas do topo nas quatro estações (1366 e 375) e da Semana em 1920 vão para PASTA_CENAS_REV, se definida.
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { SENHA_CADERNO } from './contas';
import { expect, test } from './caderno.fixtures';

const PASTA_REV = process.env.PASTA_CENAS_REV ?? '';

/** Datas de meio de mês nas quatro estações do hemisfério sul (verão, outono, inverno, primavera). */
const ESTACOES: Array<{ nome: string; data: string }> = [
  { nome: 'verao', data: '2027-01-15' },
  { nome: 'outono', data: '2027-04-15' },
  { nome: 'inverno', data: '2027-07-15' },
  { nome: 'primavera', data: '2027-10-15' },
];

const VIEWPORTS = [
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
];

async function abrirCaderno(page: Page, visao: string, data: string) {
  await page.goto(`/?visao=${visao}&data=${data}`);
  await expect(page.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();
  await expect
    .poll(() => page.locator('.ilustracao__imagem').first().evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
    .toBe(true);
}

/** Número da cena (1 ou 2) que aparece na imagem do cabeçalho. */
async function cenaNaTela(page: Page): Promise<number> {
  const src = await page.locator('.ilustracao__imagem').first().getAttribute('src');
  const achou = /-(\d)-v\d+\.webp/.exec(src ?? '');
  if (!achou) throw new Error(`Imagem do cabeçalho sem cena reconhecível: ${src}`);
  return Number(achou[1]);
}

async function cenasNaTela(page: Page): Promise<number[]> {
  const srcs = await page.locator('.ilustracao__imagem').evaluateAll((imgs) => imgs.map((img) => img.getAttribute('src') ?? ''));
  return srcs.map((src) => {
    const achou = /-(\d)-v\d+\.webp/.exec(src);
    if (!achou) throw new Error(`Imagem sem cena reconhecível: ${src}`);
    return Number(achou[1]);
  });
}

function cenaDoStorage(page: Page): Promise<number> {
  return page.evaluate(() => {
    const bruto = window.localStorage.getItem('caderno.cena');
    return bruto ? (JSON.parse(bruto) as { indice: number }).indice : -1;
  });
}

test('a cena muda no próximo login', async ({ browser, conta }) => {
  // Contexto novo, sem sessão: o login de verdade (o da sessão do fixture não abre a tela de entrada).
  const contexto = await browser.newContext({
    serviceWorkers: 'block',
    viewport: { width: 1366, height: 768 },
    extraHTTPHeaders: { 'X-Forwarded-For': conta.ip },
  });
  const page = await contexto.newPage();
  await page.goto('/entrar');
  // Estado inicial conhecido: a cena 1 deste dia (a próxima é a 2).
  await page.evaluate(() => window.localStorage.setItem('caderno.cena', JSON.stringify({ indice: 0, dia: '2000-01-01' })));
  await page.getByLabel('E-mail', { exact: true }).fill(conta.email);
  await page.getByLabel('Senha', { exact: true }).fill(SENHA_CADERNO);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  // A tela de entrada também mostra o nome do caderno: espera a página inicial, onde a cena é gravada.
  await page.waitForURL((url) => url.pathname === '/');
  await expect(page.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();

  await expect.poll(() => cenaDoStorage(page)).toBe(1);
  await abrirCaderno(page, 'mes', '2027-01-15');
  expect(await cenaNaTela(page)).toBe(2);
  await contexto.close();
});

test('trocar de visão mantém a mesma cena e a continuação da Semana usa a mesma', async ({ pagina: page }) => {
  await abrirCaderno(page, 'mes', '2027-04-15');
  const cenaMes = await cenaNaTela(page);

  const barra = page.getByRole('navigation', { name: 'Visões do planner' });
  await barra.getByRole('button', { name: 'Semana', exact: true }).click();
  await expect(barra.getByRole('button', { name: 'Semana', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.ilustracao__imagem').first()).toBeVisible();
  const cenasSemana = await cenasNaTela(page);
  expect(cenasSemana.length).toBeGreaterThanOrEqual(1);
  for (const cena of cenasSemana) expect(cena).toBe(cenaMes);

  await barra.getByRole('button', { name: 'Dia', exact: true }).click();
  await expect(barra.getByRole('button', { name: 'Dia', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(await cenaNaTela(page)).toBe(cenaMes);
});

test('as quatro estações usam a cena da sessão, e cada uma tem o seu arquivo', async ({ pagina: page }) => {
  for (const estacao of ESTACOES) {
    await abrirCaderno(page, 'mes', estacao.data);
    const src = await page.locator('.ilustracao__imagem').first().getAttribute('src');
    expect(src).toContain(`/assets/cenas/${estacao.nome}-`);
  }
});

for (const viewport of VIEWPORTS) {
  test(`caixa da cena com proporção certa e sem rolagem horizontal em ${viewport.width}x${viewport.height}`, async ({ pagina: page }) => {
    await page.setViewportSize(viewport);
    await abrirCaderno(page, 'semana', '2027-07-15');
    const caixa = page.locator('.ilustracao:not(.ilustracao--continuacao)').first();
    await expect(caixa).toBeVisible();
    // Celular (abaixo de 640 px): 4:1. Demais larguras: 13:2 (6,5:1). Espera o layout assentar antes de medir.
    const esperada = viewport.width < 640 ? 4 : 6.5;
    await expect
      .poll(async () => {
        const medida = await caixa.boundingBox();
        return medida ? medida.width / medida.height : 0;
      })
      .toBeCloseTo(esperada, 1);

    const rolagem = await page.evaluate(() => ({ larguraPagina: document.documentElement.scrollWidth, janela: window.innerWidth }));
    expect(rolagem.larguraPagina).toBeLessThanOrEqual(rolagem.janela);
  });
}

test('capturas do topo nas quatro estações (1366 e 375) e da Semana em 1920', async ({ pagina: page }) => {
  test.skip(!PASTA_REV, 'Defina PASTA_CENAS_REV para gravar as capturas.');
  fs.mkdirSync(PASTA_REV, { recursive: true });
  for (const largura of [1366, 375]) {
    await page.setViewportSize({ width: largura, height: largura === 375 ? 812 : 768 });
    for (const estacao of ESTACOES) {
      await abrirCaderno(page, 'mes', estacao.data);
      await page.screenshot({ path: path.join(PASTA_REV, `topo-${estacao.nome}-${largura}.png`), animations: 'disabled' });
    }
  }
  await page.setViewportSize({ width: 1920, height: 1080 });
  await abrirCaderno(page, 'semana', '2027-10-15');
  await page.screenshot({ path: path.join(PASTA_REV, 'semana-primavera-1920.png'), animations: 'disabled' });
});
