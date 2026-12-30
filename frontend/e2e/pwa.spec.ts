// PWA contra o Flask real: service worker, casca offline, leitura guardada, bloqueio ao salvar sem rede,
// limpeza ao sair e ao trocar de conta, e o convite de instalação no menu Conta.
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { BASE_URL } from './ambiente';
import { escrever } from './caderno.fixtures';
import { criarConta, enviarSenhaNaEntrada, ipDoTeste } from './seguranca';
import { conferir, vigiar } from './vigia';

const CHAVE_LEITURA = 'caderno-de-bolso:leitura-offline:v1';
/** Caminhos que a leitura offline pode guardar. Qualquer outro no armazenamento é falha. */
const CAMINHOS_GUARDAVEIS = /^(\/auth\/me|\/activities\?|\/notes\?|\/page-stickers\?|\/categories|\/colors|\/weather\/forecast|\/diary(\?|\/\d+$|$))/;
const PASTA_CAPTURAS = process.env.CAPTURAS_PWA;
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

function hojeLocal(): string {
  const agora = new Date();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return `${agora.getFullYear()}-${mes}-${dia}`;
}

async function capturar(page: Page, nome: string) {
  if (!PASTA_CAPTURAS) return;
  fs.mkdirSync(PASTA_CAPTURAS, { recursive: true });
  await page.screenshot({ path: path.join(PASTA_CAPTURAS, nome), animations: 'disabled' });
}

async function entrarNoCaderno(page: Page, email: string, senha: string) {
  await enviarSenhaNaEntrada(page, email, senha);
  // A tela de entrada também tem o título: espera a URL do caderno (a sessão já está aberta).
  await expect(page).toHaveURL(`${BASE_URL}/`);
  await expect(page.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();
}

/** Lê o armazenamento de leitura offline (JSON ou null). */
async function leituraGuardada(page: Page): Promise<{ usuarioId: number; itens: Record<string, { salvoEm: number; dados: unknown }> } | null> {
  return page.evaluate((chave) => {
    const bruto = window.localStorage.getItem(chave);
    return bruto ? JSON.parse(bruto) : null;
  }, CHAVE_LEITURA);
}

/** Espera o service worker controlar a página (depois de um recarregamento). */
async function servicoControlando(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), { timeout: 15_000 })
    .toBe(true);
}

async function criarAtividade(page: Page, titulo: string) {
  await escrever(page, 'POST', '/activities', {
    title: titulo,
    note: '',
    date: hojeLocal(),
    end_date: null,
    start_time: null,
    end_time: null,
    category_id: null,
    color: '#b5d3e0',
    recurrence: null,
  });
}

async function contexto(navegador: import('@playwright/test').Browser, ip: string): Promise<BrowserContext> {
  const ctx = await navegador.newContext({ viewport: { width: 1366, height: 768 }, extraHTTPHeaders: { 'X-Forwarded-For': ip } });
  // Atraso artificial nas respostas da API (só com ATRASO_API_MS): sorteado de 0 a esse valor, em ms.
  const atrasoMaximo = Number(process.env.ATRASO_API_MS ?? 0);
  if (atrasoMaximo > 0) {
    await ctx.route('**/api/**', async (rota) => {
      // Atrasa o pedido (não a resposta): uma navegação que cancela o pedido não quebra o harness.
      await new Promise((r) => setTimeout(r, Math.random() * atrasoMaximo));
      await rota.continue().catch(() => undefined);
    });
  }
  return ctx;
}

test.describe('instalação', () => {
  test('sem oferta do navegador, o menu Conta não mostra Instalar', async ({ browser }) => {
    const ip = ipDoTeste();
    const ctx = await contexto(browser, ip);
    const page = await ctx.newPage();
    const vig = vigiar(page);
    const conta = await criarConta(ip);
    await entrarNoCaderno(page, conta.email, conta.senha);
    await page.getByRole('button', { name: 'Conta', exact: true }).click();
    await expect(page.getByRole('list', { name: 'Conta' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Instalar no aparelho' })).toHaveCount(0);
    conferir(vig);
    await ctx.close();
  });

  test('o navegador oferece a instalação: o convite aparece no menu e abre o prompt', async ({ browser }) => {
    const ip = ipDoTeste();
    const ctx = await contexto(browser, ip);
    const page = await ctx.newPage();
    const vig = vigiar(page);
    const conta = await criarConta(ip);
    await entrarNoCaderno(page, conta.email, conta.senha);

    await page.evaluate(() => {
      const evento = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
        prompt: () => Promise<void>;
        userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
      };
      evento.prompt = async () => {
        (window as unknown as { pediuInstalar?: boolean }).pediuInstalar = true;
      };
      evento.userChoice = Promise.resolve({ outcome: 'accepted' });
      window.dispatchEvent(evento);
    });

    await page.getByRole('button', { name: 'Conta', exact: true }).click();
    const convite = page.getByRole('button', { name: 'Instalar no aparelho' });
    await expect(convite).toBeVisible();
    await capturar(page, 'convite-instalar-computador.png');
    await convite.click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { pediuInstalar?: boolean }).pediuInstalar === true)).toBe(true);
    conferir(vig);
    await ctx.close();
  });

  test.describe('iPhone', () => {
    test('no iPhone, o convite mostra a instrução curta do Compartilhar', async ({ browser }) => {
      const ip = ipDoTeste();
      const ctx = await browser.newContext({
        userAgent: IPHONE,
        viewport: { width: 375, height: 812 },
        hasTouch: true,
        isMobile: true,
        extraHTTPHeaders: { 'X-Forwarded-For': ip },
      });
      const page = await ctx.newPage();
      const vig = vigiar(page);
      const conta = await criarConta(ip);
      await entrarNoCaderno(page, conta.email, conta.senha);
      await page.getByRole('button', { name: 'Conta', exact: true }).click();
      await page.getByRole('button', { name: 'Instalar no aparelho' }).click();
      await expect(page.getByText('Adicionar à Tela de Início', { exact: false })).toBeVisible();
      await capturar(page, 'convite-instalar-iphone.png');
      conferir(vig);
      await ctx.close();
    });
  });
});

test.describe('casca offline e leitura guardada', () => {
  test('abre offline com os dados já lidos, avisa a data e bloqueia salvar sem perder o texto', async ({ browser }) => {
    const ip = ipDoTeste();
    const ctx = await contexto(browser, ip);
    const page = await ctx.newPage();
    const vig = vigiar(page);
    const conta = await criarConta(ip);
    await entrarNoCaderno(page, conta.email, conta.senha);
    await criarAtividade(page, 'Consulta guardada');
    await page.reload();
    await expect(page.getByText('Consulta guardada').first()).toBeVisible();

    // O service worker precisa estar instalado e controlando a página antes de cair a rede.
    await servicoControlando(page);
    const precache = await page.evaluate(async () => (await caches.keys()).filter((nome) => nome.startsWith('workbox-precache')));
    expect(precache.length).toBeGreaterThan(0);

    const guardado = await leituraGuardada(page);
    expect(guardado, 'leitura guardada depois de abrir o caderno').not.toBeNull();
    for (const caminho of Object.keys(guardado!.itens)) expect(caminho).toMatch(CAMINHOS_GUARDAVEIS);

    await ctx.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Sem internet · salvo em' })).toBeVisible();
    await expect(page.getByText('Consulta guardada').first()).toBeVisible();
    await capturar(page, 'aviso-offline-computador.png');

    // Salvar fica bloqueado com explicação; o que foi digitado continua no formulário.
    await page.getByRole('button', { name: 'Nova tarefa' }).click();
    const dialogo = page.getByRole('dialog', { name: 'Nova atividade' });
    await dialogo.getByLabel('Título').fill('Texto que não pode sumir');
    await dialogo.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(dialogo.getByRole('alert')).toContainText('Sem internet: não dá para salvar agora');
    await expect(dialogo.getByLabel('Título')).toHaveValue('Texto que não pode sumir');

    // Ao voltar a conexão, a página não recarrega: o aviso some e o que foi digitado continua.
    await marcarSemRecarregar(page);
    await ctx.setOffline(false);
    await expect(page.locator('.aviso-offline')).toHaveCount(0);
    expect(await semRecarregou(page)).toBe(true);

    conferir(vig);
    await ctx.close();
  });

  test('sair apaga a leitura guardada e os caches de dados; o próximo usuário não vê nada do anterior', async ({ browser }) => {
    // Fluxo longo (duas contas, saída, recarregamentos): com atraso artificial nas respostas precisa de mais tempo.
    test.setTimeout(120_000);
    const ip = ipDoTeste();
    const ctx = await contexto(browser, ip);
    const page = await ctx.newPage();
    const vig = vigiar(page);
    const primeiro = await criarConta(ip);
    const segundo = await criarConta(ipDoTeste());

    await entrarNoCaderno(page, primeiro.email, primeiro.senha);
    await criarAtividade(page, 'Segredo do primeiro');
    await page.reload();
    await expect(page.getByText('Segredo do primeiro').first()).toBeVisible();
    expect(await leituraGuardada(page)).not.toBeNull();

    // A tela de Perfil lê a lista de passkeys ao abrir: espera essa resposta antes de sair (senão ela chegaria
    // depois da saída, com a sessão já encerrada, e o vigia acusaria um 401 de quem já saiu).
    const listaDePasskeys = page.waitForResponse((r) => r.url().endsWith('/api/v1/auth/passkeys') && r.request().method() === 'GET', { timeout: 10_000 }).catch(() => null);
    await page.goto('/perfil');
    await listaDePasskeys;
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Sair', exact: true }).click();
    await expect(page).toHaveURL(`${BASE_URL}/entrar`);
    expect(await page.evaluate((chave) => window.localStorage.getItem(chave), CHAVE_LEITURA)).toBeNull();

    // Nos caches do navegador não pode haver resposta da API.
    const respostasDaApi = await page.evaluate(async () => {
      const achados: string[] = [];
      for (const nome of await caches.keys()) {
        const cache = await caches.open(nome);
        for (const requisicao of await cache.keys()) if (new URL(requisicao.url).pathname.startsWith('/api/')) achados.push(requisicao.url);
      }
      return achados;
    });
    expect(respostasDaApi).toEqual([]);

    await entrarNoCaderno(page, segundo.email, segundo.senha);
    await page.reload();
    // Espera o caderno do segundo aparecer: só então a leitura dele está guardada (a resposta de /auth/me chegou).
    await expect(page.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();
    await expect(page.getByText('Segredo do primeiro')).toHaveCount(0);
    // Precondição: a leitura da segunda conta já foi guardada (ela é gravada depois que os dados chegam).
    await expect.poll(async () => Object.keys((await leituraGuardada(page))?.itens ?? {}).length, { timeout: 15_000 }).toBeGreaterThan(0);
    // A verificação só vale se houver leitura guardada do segundo para conferir.
    const guardadoDoSegundo = await leituraGuardada(page);
    expect(guardadoDoSegundo, 'leitura guardada do segundo antes de cair a rede').not.toBeNull();
    expect(Object.keys(guardadoDoSegundo!.itens)).toContain('/auth/me');
    expect(JSON.stringify(guardadoDoSegundo)).not.toContain('Segredo do primeiro');

    // Precondição: a página já é controlada pelo service worker (senão o recarregamento sem rede não vem da casca).
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 15_000 });
    await ctx.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();
    await expect(page.getByText('Segredo do primeiro')).toHaveCount(0);
    await ctx.setOffline(false);

    conferir(vig);
    await ctx.close();
  });

  test('a leitura guardada não contém login, 2FA, passkeys, convites, CSRF nem códigos', async ({ browser }) => {
    const ip = ipDoTeste();
    const ctx = await contexto(browser, ip);
    const page = await ctx.newPage();
    const conta = await criarConta(ip);
    await page.goto('/entrar');
    await page.request.get('/api/v1/auth/csrf');
    await page.request.get('/api/v1/auth/passkeys');
    await entrarNoCaderno(page, conta.email, conta.senha);
    await page.goto('/perfil');
    await page.reload();
    await page.goto('/convites');
    await page.goto('/');

    const guardado = await leituraGuardada(page);
    expect(guardado).not.toBeNull();
    const caminhos = Object.keys(guardado!.itens);
    expect(caminhos.length).toBeGreaterThan(0);
    for (const caminho of caminhos) expect(caminho).toMatch(CAMINHOS_GUARDAVEIS);
    const bruto = JSON.stringify(guardado);
    expect(bruto).not.toMatch(/csrf|two_factor_secret|recovery|totp|invite_code|passkey_id|credential/i);
    await ctx.close();
  });
});

test('capturas do aviso offline em 375, 768, 1366 e 1920 px', async ({ browser }) => {
  test.skip(!PASTA_CAPTURAS, 'defina CAPTURAS_PWA para salvar as capturas');
  const ip = ipDoTeste();
  const ctx = await contexto(browser, ip);
  const page = await ctx.newPage();
  const conta = await criarConta(ip);
  await entrarNoCaderno(page, conta.email, conta.senha);
  await servicoControlando(page);
  for (const largura of [375, 768, 1366, 1920]) {
    await page.setViewportSize({ width: largura, height: largura === 375 ? 812 : 1000 });
    await ctx.setOffline(true);
    await page.reload();
    await expect(page.getByRole('status').filter({ hasText: 'Sem internet · salvo em' })).toBeVisible();
    await capturar(page, `aviso-offline-${largura}.png`);
    await ctx.setOffline(false);
  }
  await ctx.close();
});

// Correções da revisão: a página não recarrega ao voltar a rede, o servidor fora do ar é avisado,
// e uma versão nova do service worker só ativa pelo botão "Atualizar".
type JanelaTeste = { sentinela?: number };
async function marcarSemRecarregar(page: Page) {
  await page.evaluate(() => {
    (window as unknown as JanelaTeste).sentinela = 1;
  });
}
async function semRecarregou(page: Page): Promise<boolean> {
  return page.evaluate(() => (window as unknown as JanelaTeste).sentinela === 1);
}

test('formulário de atividade: queda da rede, tentativa de guardar, volta da rede e texto intacto', async ({ browser }) => {
  const ip = ipDoTeste();
  const ctx = await contexto(browser, ip);
  const page = await ctx.newPage();
  const vig = vigiar(page);
  const conta = await criarConta(ip);
  await entrarNoCaderno(page, conta.email, conta.senha);
  await servicoControlando(page);

  const titulo = `Rascunho sem perda ${Date.now().toString(36)}`;
  await page.getByRole('button', { name: 'Nova tarefa' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Nova atividade' });
  await dialogo.getByLabel('Título').fill(titulo);
  await marcarSemRecarregar(page);

  await ctx.setOffline(true);
  await dialogo.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(dialogo.getByRole('alert')).toContainText('Sem internet: não dá para salvar agora');
  await expect(dialogo.getByLabel('Título')).toHaveValue(titulo);

  const recarregou = page.waitForEvent('load', { timeout: 1000 }).then(() => true, () => false);
  await ctx.setOffline(false);
  expect(await recarregou, 'a página não deve recarregar ao voltar a rede').toBe(false);
  expect(await semRecarregou(page)).toBe(true);
  await expect(dialogo).toBeVisible();
  await expect(dialogo.getByLabel('Título')).toHaveValue(titulo);

  await dialogo.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(dialogo).toHaveCount(0);
  await expect(page.getByText(titulo).first()).toBeVisible();
  conferir(vig);
  await ctx.close();
});

test('post-it: queda da rede, tentativa de guardar, volta da rede e texto intacto', async ({ browser }) => {
  const ip = ipDoTeste();
  const ctx = await contexto(browser, ip);
  const page = await ctx.newPage();
  const conta = await criarConta(ip);
  await entrarNoCaderno(page, conta.email, conta.senha);
  await servicoControlando(page);

  const texto = `Papel sem perda ${Date.now().toString(36)}`;
  await page.getByRole('button', { name: '+ post-it' }).click();
  const papel = page.getByRole('dialog', { name: 'Novo post-it' });
  await papel.getByLabel('Texto do post-it').fill(texto);
  await marcarSemRecarregar(page);

  await ctx.setOffline(true);
  await papel.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(papel.getByRole('alert')).toContainText('Sem internet: não dá para salvar agora');
  await ctx.setOffline(false);
  expect(await semRecarregou(page)).toBe(true);
  await expect(papel.getByLabel('Texto do post-it')).toHaveValue(texto);

  await papel.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Novo post-it' })).toHaveCount(0);
  await expect(page.getByText(texto).first()).toBeVisible();
  await ctx.close();
});

test('servidor fora do ar com rede: avisa a data mais antiga em uso e some quando volta', async ({ browser }) => {
  const ip = ipDoTeste();
  // Sem service worker: o bloqueio de /api aqui é feito pelo próprio teste (page.route).
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1366, height: 768 }, extraHTTPHeaders: { 'X-Forwarded-For': ip } });
  const page = await ctx.newPage();
  const vig = vigiar(page);
  const conta = await criarConta(ip);
  await entrarNoCaderno(page, conta.email, conta.senha);
  await criarAtividade(page, 'Consulta do servidor');
  await page.reload();
  await expect(page.getByText('Consulta do servidor').first()).toBeVisible();

  await page.route('**/api/v1/**', (rota) => rota.abort());
  await page.reload();
  await expect(page.getByText('Consulta do servidor').first()).toBeVisible();
  const aviso = page.getByRole('status').filter({ hasText: 'Sem resposta do servidor · salvo em' });
  await expect(aviso).toBeVisible();
  await expect(page.getByText('Sem internet')).toHaveCount(0);

  await page.unroute('**/api/v1/**');
  // A tela voltou a ficar visível: tenta de novo sozinha (sem esperar o intervalo).
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(aviso).toHaveCount(0, { timeout: 10_000 });
  conferir(vig, ['401 /api/v1/auth/me']);
  await ctx.close();
});

test('proxy do Synology com o container parado (502/503/504 em HTML): usa a cópia e avisa sem resposta do servidor', async ({ browser }) => {
  const ip = ipDoTeste();
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1366, height: 768 }, extraHTTPHeaders: { 'X-Forwarded-For': ip } });
  const page = await ctx.newPage();
  const vig = vigiar(page);
  const conta = await criarConta(ip);
  await entrarNoCaderno(page, conta.email, conta.senha);
  await criarAtividade(page, 'Consulta pelo proxy');
  await page.reload();
  await expect(page.getByText('Consulta pelo proxy').first()).toBeVisible();

  await page.route('**/api/v1/**', (rota) =>
    rota.fulfill({ status: 503, contentType: 'text/html', body: '<html><body>Serviço indisponível</body></html>' }),
  );
  await page.reload();
  await expect(page.getByText('Consulta pelo proxy').first()).toBeVisible();
  const aviso = page.getByRole('status').filter({ hasText: 'Sem resposta do servidor · salvo em' });
  await expect(aviso).toBeVisible();

  await page.unroute('**/api/v1/**');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(aviso).toHaveCount(0, { timeout: 10_000 });
  // Respostas de erro esperadas aqui: o proxy com 503 em cada leitura, o 401 de /auth/me do início (sem sessão no reload),
  // e o contador do sino, que falha em silêncio com o servidor fora (o contador só não atualiza).
  conferir(vig, ['401 /api/v1/auth/me', '503 /api/v1/auth/me', '503 /api/v1/activities', '503 /api/v1/notes', '503 /api/v1/page-stickers', '503 /api/v1/categories', '503 /api/v1/colors', '503 /api/v1/weather/forecast', '503 /api/v1/diary', '503 /api/v1/notificacoes/contagem']);
  await ctx.close();
});

