// Aviso de versão nova do service worker. Roda sozinho (projeto pwa-atualizacao, depois dos outros):
// o teste troca o public sw.js do build por uma versão com outros bytes, então não pode competir com as outras telas.
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { RAIZ_FRONT, BASE_URL } from './ambiente';
import { criarConta, enviarSenhaNaEntrada, ipDoTeste } from './seguranca';
import { conferir, vigiar } from './vigia';

const DIST = process.env.E2E_DIST ?? path.join(RAIZ_FRONT, 'dist');

type JanelaTeste = { sentinela?: number };

test('versão nova do service worker: avisa, não recarrega sozinha e "Atualizar" ativa', async ({ browser }) => {
  test.setTimeout(90_000);
  const ip = ipDoTeste();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, extraHTTPHeaders: { 'X-Forwarded-For': ip } });
  const page = await ctx.newPage();
  const vig = vigiar(page);
  const conta = await criarConta(ip);
  await enviarSenhaNaEntrada(page, conta.email, conta.senha);
  await expect(page).toHaveURL(`${BASE_URL}/`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), { timeout: 15_000 }).toBe(true);

  const arquivo = path.join(DIST, 'sw.js');
  const original = fs.readFileSync(arquivo);
  try {
    // Versão nova: a revisão do favicon no precache muda (um caractere), com o mesmo tamanho do arquivo.
    // O servidor (WhiteNoise) guarda o tamanho no início: um arquivo de tamanho diferente não serve.
    const novo = original.toString('utf8').replace(/"revision":"([0-9a-f]{32})"(,"url":"favicon\.ico")/, (_, hash: string, resto: string) => {
      const primeiro = hash[0] === '0' ? '1' : '0';
      return `"revision":"${primeiro}${hash.slice(1)}"${resto}`;
    });
    if (novo === original.toString('utf8')) throw new Error('não achei a revisão do favicon no sw.js');
    fs.writeFileSync(arquivo, novo);
    await page.evaluate(() => {
      (window as unknown as JanelaTeste).sentinela = 1;
    });
    // O servidor responde 304 com o ETag do início (WhiteNoise): sem limpar o cache HTTP, o navegador
    // reaproveitaria o sw.js antigo. Limpa e desliga o cache só para este teste.
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.clearBrowserCache');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    // Pede a verificação de atualização até o navegador achar a versão nova (ele pode demorar um pouco).
    const aviso = page.getByRole('status').filter({ hasText: 'Há uma versão nova.' });
    const estado = () =>
      page.evaluate(async () => {
        const r = await navigator.serviceWorker.getRegistration();
        return { instalando: !!r?.installing, esperando: !!r?.waiting, ativo: !!r?.active, controlando: navigator.serviceWorker.controller !== null, scriptAtivo: r?.active?.scriptURL ?? null };
      });
    await expect
      .poll(
        async () => {
          await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
          return aviso.count();
        },
        { timeout: 30_000, intervals: [500, 1000, 2000] },
      )
      .toBeGreaterThan(0)
      .catch(async (falha) => {
        throw new Error(`versão nova não apareceu: ${JSON.stringify(await estado())}\n${String(falha)}`);
      });
    await expect(aviso).toBeVisible();
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => (window as unknown as JanelaTeste).sentinela === 1), 'a página não recarrega sozinha').toBe(true);

    const recarregou = page.waitForEvent('load');
    await aviso.getByRole('button', { name: 'Atualizar', exact: true }).click();
    await recarregou;
    await expect(page.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();
    await expect(page.getByText('Há uma versão nova.')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  } finally {
    fs.writeFileSync(arquivo, original);
  }
  conferir(vig);
  await ctx.close();
});
