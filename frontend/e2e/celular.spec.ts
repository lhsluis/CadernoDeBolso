// Telas em 375x812 (celular) contra o Flask real. Conta e convite novos a cada execução, com IP próprio do teste.
import { expect, test } from '@playwright/test';
import path from 'node:path';
import { PASTA_CAPTURAS, cli } from './ambiente';
import { conferir, semRolagemHorizontal, vigiar } from './vigia';
import { conviteNovo, ipDoTeste } from './seguranca';

const SENHA = 'Caderno#Mara2026';
const PADRAO_CODIGO = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const ALTURA_TELA = 812;

async function capturar(page: import('@playwright/test').Page, nome: string) {
  if (!PASTA_CAPTURAS) return;
  await page.screenshot({ path: path.join(PASTA_CAPTURAS, nome), fullPage: true, animations: 'disabled' });
}

test('telas principais em 375 px, sem rolagem horizontal', async ({ page }) => {
  test.setTimeout(180_000);
  const EMAIL = `mara.${Date.now()}.${Math.floor(Math.random() * 1_000_000)}@example.com`;
  await page.context().setExtraHTTPHeaders({ 'X-Forwarded-For': ipDoTeste() });
  const codigo = conviteNovo();
  expect(codigo).toMatch(PADRAO_CODIGO);
  const vig = vigiar(page);

  await test.step('entrar: botão Entrar aparece na primeira tela', async () => {
    await page.goto('/entrar');
    const botao = page.getByRole('button', { name: 'Entrar', exact: true });
    await expect(botao).toBeVisible();
    const caixa = await botao.boundingBox();
    expect(caixa, 'caixa do botão Entrar').not.toBeNull();
    expect((caixa?.y ?? 0) + (caixa?.height ?? 0)).toBeLessThanOrEqual(ALTURA_TELA);
    await semRolagemHorizontal(page);
    await capturar(page, 'celular-entrar.png');
  });

  await test.step('cadastro com convite e sem rolagem horizontal', async () => {
    await page.goto('/cadastro');
    await capturar(page, 'celular-cadastro.png');
    await semRolagemHorizontal(page);
    await page.getByLabel('Nome', { exact: true }).fill('Mara');
    await page.getByLabel('E-mail', { exact: true }).fill(EMAIL);
    await page.getByLabel('Senha', { exact: true }).fill(SENHA);
    await page.getByLabel('Código de convite').fill(codigo);
    await page.getByRole('button', { name: 'Criar meu caderno' }).click();
    await expect(page.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();
    await semRolagemHorizontal(page);
    await capturar(page, 'celular-inicio.png');
  });

  await test.step('promover a admin e gerar um convite em /convites', async () => {
    cli(['user', 'promote', EMAIL]);
    await page.goto('/convites');
    await page.getByRole('button', { name: 'Gerar convite' }).click();
    await expect(page.locator('.convite-novo__codigo')).toBeVisible();
    await semRolagemHorizontal(page);
    await capturar(page, 'celular-convites.png');
  });

  await test.step('diálogo de revogação cabe na tela e Esc fecha', async () => {
    const linha = page.locator('.lista-convites__item').filter({ hasText: 'Pendente' }).first();
    await linha.getByRole('button', { name: 'Revogar' }).click();
    const dialogo = page.getByRole('dialog');
    await expect(dialogo).toBeVisible();
    const caixa = await dialogo.boundingBox();
    expect((caixa?.x ?? -1) >= 0).toBeTruthy();
    expect((caixa?.x ?? 0) + (caixa?.width ?? 0)).toBeLessThanOrEqual(375);
    await capturar(page, 'celular-dialogo-revogar.png');
    await page.keyboard.press('Escape');
    await expect(dialogo).toBeHidden();
  });

  await test.step('perfil sem rolagem horizontal', async () => {
    await page.goto('/perfil');
    await expect(page.getByRole('heading', { name: 'Seu perfil' })).toBeVisible();
    await semRolagemHorizontal(page);
    await capturar(page, 'celular-perfil.png');
  });

  await test.step('sem erros inesperados, CSP ou respostas de erro fora do roteiro', async () => {
    conferir(vig);
  });
});

