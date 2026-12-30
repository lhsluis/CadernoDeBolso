// Sino de notificações no navegador real, SEM push (nenhum VAPID configurado). O relógio avança pelo comando
// `flask lembretes processar --agora <instante>`; a atividade e os avisos entram pela API (preparação de dados).
import { expect, test, type Page } from '@playwright/test';
import { cli } from './ambiente';
import { capturar, contaPorIndice, escrever } from './caderno.fixtures';
import { CONTA } from './contas';
import { adquirirTravaDoProcessar, liberarTravaDoProcessar } from './trava';

const DIAS = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** Abre o painel do sino e devolve o próprio painel (as buscas ficam dentro dele). */
async function abrirSino(pagina: Page) {
  await pagina.getByRole('button', { name: /^Notificações/ }).click();
  const painel = pagina.getByRole('dialog', { name: 'Notificações' });
  await expect(painel).toBeVisible();
  return painel;
}

async function atividadeComAviso(pagina: Page, titulo: string, dia: string, leads: string[]) {
  const ativ = await escrever(pagina, 'POST', '/activities', {
    title: titulo, note: '', date: dia, start_time: '14:00', end_time: null, end_date: null,
    category_id: null, color: null, sticker: null, recurrence: null,
  });
  await escrever(pagina, 'PUT', `/push/activities/${(ativ as { id: number }).id}/reminders`, {
    leads, timezone: 'America/Sao_Paulo',
  });
  return (ativ as { id: number }).id;
}

function avancar(dia: string, horaUtc = '16:00:20') {
  cli(['lembretes', 'processar', '--agora', `${dia}T${horaUtc}+00:00`]);
}

test.describe.configure({ mode: 'serial' });

// O `lembretes processar` é global no servidor: um teste que avança o relógio muda os avisos de todos.
// Cada teste roda com a trava (e2e/trava.ts), então criar, processar e verificar não se intercalam.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(async ({}, info) => {
  info.setTimeout(info.timeout + 600_000);
  await adquirirTravaDoProcessar();
});
test.afterEach(() => liberarTravaDoProcessar());

/** Cada projeto (1366 e 375) tem a sua conta: os avisos de um não aparecem no sino do outro. */
async function contexto(browser: import('@playwright/test').Browser, ip: string, projeto: string) {
  const indice = projeto.endsWith('celular') ? CONTA.SINO_CELULAR : CONTA.SINO;
  return browser.newContext({ storageState: contaPorIndice(indice).estado, extraHTTPHeaders: { 'X-Forwarded-For': ip } });
}

test('sem push: o aviso entra no sino com o contador e o nome acessível', async ({ browser }, info) => {
  const ctx = await contexto(browser, `203.0.113.${130 + info.parallelIndex}`, info.project.name);
  const pagina = await ctx.newPage();
  await pagina.goto('/?visao=dia&data=' + DIAS(10));
  await expect(pagina.getByRole('button', { name: /^Notificações/ })).toHaveAttribute('aria-label', /^Notificações/);
  const dia = DIAS(10);
  await atividadeComAviso(pagina, 'Sino sem push', dia, ['1h']);
  avancar(dia);
  await pagina.reload();
  await expect(pagina.getByRole('button', { name: /Notificações, [1-9]\d* não lida/ })).toBeVisible();
  const painel = await abrirSino(pagina);
  await expect(painel.getByText('Sino sem push')).toBeVisible();
  await ctx.close();
});

test('tocar no item abre o dia, centraliza a atividade e marca como lida', async ({ browser }, info) => {
  const ctx = await contexto(browser, `203.0.113.${140 + info.parallelIndex}`, info.project.name);
  const pagina = await ctx.newPage();
  const dia = DIAS(11);
  await pagina.goto('/?visao=mes');
  await atividadeComAviso(pagina, 'Centralizar E2E', dia, ['1h']);
  avancar(dia);
  await pagina.reload();
  const antes = await pagina.getByRole('button', { name: /Notificações, \d+ não lida/ }).getAttribute('aria-label');
  const painel = await abrirSino(pagina);
  await painel.getByRole('button', { name: /^Centralizar E2E/ }).click();
  await expect(pagina).toHaveURL(new RegExp(`visao=dia&data=${dia}`));
  // na visão do dia o botão começa pelo horário; o painel já fechou, então a busca é só pelo título
  await expect(pagina.getByRole('button', { name: /Centralizar E2E/ }).first()).toBeVisible();
  await expect(pagina).not.toHaveURL(/lembrete=/);
  const depois = await pagina.getByRole('button', { name: /^Notificações/ }).getAttribute('aria-label');
  expect(depois).not.toBe(antes);
  await ctx.close();
});

test('dois avisos da mesma ocorrência aparecem num item só', async ({ browser }, info) => {
  const ctx = await contexto(browser, `203.0.113.${150 + info.parallelIndex}`, info.project.name);
  const pagina = await ctx.newPage();
  const dia = DIAS(12);
  await pagina.goto('/?visao=mes');
  await atividadeComAviso(pagina, 'Dois avisos E2E', dia, ['1h', '10m']);
  avancar(dia, '16:00:20');
  avancar(dia, '16:50:20');
  await pagina.reload();
  const painel = await abrirSino(pagina);
  await expect(painel.getByRole('button', { name: /^Dois avisos E2E/ })).toHaveCount(1);
  await ctx.close();
});

test('atividade apagada some do sino; Esc fecha e devolve o foco ao botão', async ({ browser }, info) => {
  const ctx = await contexto(browser, `203.0.113.${160 + info.parallelIndex}`, info.project.name);
  const pagina = await ctx.newPage();
  const dia = DIAS(13);
  await pagina.goto('/?visao=mes');
  const id = await atividadeComAviso(pagina, 'Apagada E2E', dia, ['1h']);
  avancar(dia);
  await pagina.reload();
  let painel = await abrirSino(pagina);
  await expect(painel.getByRole('button', { name: /^Apagada E2E/ })).toBeVisible();
  await pagina.keyboard.press('Escape');
  await expect(pagina.getByRole('dialog', { name: 'Notificações' })).toHaveCount(0);
  await expect(pagina.getByRole('button', { name: /^Notificações/ })).toBeFocused();
  await escrever(pagina, 'DELETE', `/activities/${id}`);
  await pagina.reload();
  painel = await abrirSino(pagina);
  await expect(painel.getByRole('button', { name: /^Apagada E2E/ })).toHaveCount(0);
  await ctx.close();
});

test('marcar todas como lidas e limpar', async ({ browser }, info) => {
  const ctx = await contexto(browser, `203.0.113.${170 + info.parallelIndex}`, info.project.name);
  const pagina = await ctx.newPage();
  await pagina.goto('/?visao=mes');
  const painel = await abrirSino(pagina);
  const todas = painel.getByRole('button', { name: 'Marcar todas como lidas' });
  if (await todas.isEnabled()) await todas.click();
  await expect(pagina.getByRole('button', { name: /^Notificações$/ })).toBeVisible();
  await painel.getByRole('button', { name: 'Limpar' }).click();
  await painel.getByRole('button', { name: 'Confirmar limpeza' }).click();
  await expect(painel.getByText('Nenhum lembrete ainda.')).toBeVisible();
  await ctx.close();
});

test('isolamento: o aviso de uma conta não aparece no sino de outra', async ({ browser }, info) => {
  const dona = await contexto(browser, `203.0.113.${180 + info.parallelIndex}`, info.project.name);
  const pagina = await dona.newPage();
  const dia = DIAS(14);
  await pagina.goto('/?visao=mes');
  const titulo = `Privado ${info.project.name}`;
  await atividadeComAviso(pagina, titulo, dia, ['1h']);
  avancar(dia);
  await pagina.reload();
  await abrirSino(pagina);
  await expect(pagina.getByRole('button', { name: new RegExp(`^${titulo}`) })).toBeVisible();
  await dona.close();

  const outra = await browser.newContext({
    storageState: contaPorIndice(CONTA.SINO_OUTRA).estado,
    extraHTTPHeaders: { 'X-Forwarded-For': `203.0.113.${190 + info.parallelIndex}` },
  });
  const pag2 = await outra.newPage();
  await pag2.goto('/?visao=mes');
  const painel = await abrirSino(pag2);
  // A conta da outra pessoa pode ter avisos de outros testes: o que importa é que o título desta conta não aparece.
  await expect(painel.getByText(titulo)).toHaveCount(0);
  await outra.close();
});

test('capturas do sino: cabeçalho, painel cheio e painel vazio', async ({ browser }, info) => {
  const projeto = info.project.name;
  const cheia = await contexto(browser, `203.0.113.${200 + info.parallelIndex}`, projeto);
  const pagina = await cheia.newPage();
  await pagina.goto('/?visao=mes');
  const dia = DIAS(16);
  await atividadeComAviso(pagina, 'Consulta da manhã', dia, ['1h']);
  await atividadeComAviso(pagina, 'Reunião de equipe', dia, ['30m']);
  await atividadeComAviso(pagina, 'Academia', dia, ['10m']);
  avancar(dia, '11:00:20'); // 1 h antes de 14:00 SP (Consulta), 30 min antes (Reunião) e 10 min antes (Academia)
  avancar(dia, '16:20:20');
  avancar(dia, '16:50:20');
  await pagina.reload();
  await capturar(pagina, `sino-cabecalho-${projeto}.png`);
  await pagina.setViewportSize({ width: 320, height: 740 });
  await capturar(pagina, `sino-cabecalho-320-${projeto}.png`);
  await pagina.setViewportSize({ width: projeto.endsWith('celular') ? 375 : 1366, height: projeto.endsWith('celular') ? 812 : 768 });
  await abrirSino(pagina);
  await capturar(pagina, `sino-painel-cheio-${projeto}.png`);
  await cheia.close();

  const vazia = await browser.newContext({
    storageState: contaPorIndice(CONTA.SINO_VAZIA).estado,
    extraHTTPHeaders: { 'X-Forwarded-For': `203.0.113.${210 + info.parallelIndex}` },
  });
  const pag2 = await vazia.newPage();
  await pag2.goto('/?visao=mes');
  await abrirSino(pag2);
  await capturar(pag2, `sino-painel-vazio-${projeto}.png`);
  await vazia.close();
});

test('cabeçalho em uma linha, com alvos de 44 px, em 320, 360, 375 e 768', async ({ browser }, info) => {
  const ctx = await contexto(browser, `203.0.113.${220 + info.parallelIndex}`, info.project.name);
  const pagina = await ctx.newPage();
  for (const largura of [320, 360, 375, 768]) {
    await pagina.setViewportSize({ width: largura, height: 740 });
    await pagina.goto('/?visao=mes');
    await expect(pagina.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toHaveCount(1); // h1 para leitor de tela
    const pecas = [
      pagina.locator('.caderno-topo__marca'),
      pagina.getByRole('button', { name: /^Hoje|Hoje/ }).first(),
      pagina.locator('.caderno-topo__lupa'),
      pagina.getByRole('button', { name: /^Notificações/ }),
      pagina.getByRole('button', { name: 'Conta', exact: true }),
    ];
    const caixas = await Promise.all(pecas.map((p) => p.boundingBox()));
    const topos = caixas.map((c) => Math.round(c?.y ?? -1));
    expect(new Set(topos).size, `uma linha só em ${largura} px: topos ${topos}`).toBe(1);
    for (const caixa of caixas) {
      expect(caixa).not.toBeNull();
      expect((caixa?.x ?? 0) + (caixa?.width ?? 0), `dentro da tela em ${largura} px`).toBeLessThanOrEqual(largura);
    }
    for (const alvo of [pecas[1], pecas[2], pecas[3], pecas[4]]) {
      const caixa = await alvo.boundingBox();
      expect(caixa?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect(caixa?.width ?? 0).toBeGreaterThanOrEqual(44);
    }
  }
  await ctx.close();
});

test('teclado: Tab percorre o painel do sino e Esc devolve o foco', async ({ browser }, info) => {
  const ctx = await contexto(browser, `203.0.113.${230 + info.parallelIndex}`, info.project.name);
  const pagina = await ctx.newPage();
  const dia = DIAS(18);
  await pagina.goto('/?visao=mes');
  await atividadeComAviso(pagina, 'Teclado E2E', dia, ['1h']);
  avancar(dia);
  await pagina.reload();
  const painel = await abrirSino(pagina);
  await expect(painel).toBeFocused();
  await expect(painel.getByRole('button', { name: /^Teclado E2E/ })).toBeVisible(); // a lista carregou: há o que percorrer
  await pagina.keyboard.press('Tab');
  await expect(painel.getByRole('button', { name: /Marcar todas como lidas/ })).toBeFocused();
  await pagina.keyboard.press('Tab');
  await expect(painel.getByRole('button', { name: 'Limpar' })).toBeFocused();
  await pagina.keyboard.press('Tab');
  await expect(painel.getByRole('button', { name: /^Teclado E2E/ })).toBeFocused();
  await pagina.keyboard.press('Escape');
  await expect(pagina.getByRole('button', { name: /^Notificações/ })).toBeFocused();
  await ctx.close();
});

test('ocorrência cancelada: o item do sino abre o dia sem quebrar', async ({ browser }, info) => {
  const ctx = await contexto(browser, `203.0.113.${240 + info.parallelIndex}`, info.project.name);
  const pagina = await ctx.newPage();
  const dia = DIAS(19);
  await pagina.goto('/?visao=mes');
  const ativ = await escrever(pagina, 'POST', '/activities', {
    title: 'Cancelada E2E', note: '', date: dia, start_time: '14:00', end_time: null, end_date: null,
    // Série que termina no próprio dia: o relógio simulado é compartilhado pelos testes, e uma ocorrência futura
    // desta série poderia ser avisada por outro teste que avança o relógio.
    category_id: null, color: null, sticker: null, recurrence: { freq: 'daily', interval: 1, weekdays: [], until: dia },
  });
  const id = (ativ as { id: number }).id;
  await escrever(pagina, 'PUT', `/push/activities/${id}/reminders`, { leads: ['1h'], timezone: 'America/Sao_Paulo' });
  avancar(dia);
  await escrever(pagina, 'DELETE', `/activities/${id}/occurrences/${dia}`);
  await pagina.reload();
  const painel = await abrirSino(pagina);
  await painel.getByRole('button', { name: /^Cancelada E2E/ }).click();
  await expect(pagina).toHaveURL(new RegExp(`visao=dia&data=${dia}`));
  await expect(pagina.getByRole('alert')).toHaveCount(0);
  await expect(pagina.getByRole('heading', { name: /Caderno de Bolso/ })).toHaveCount(1);
  await ctx.close();
});

test('sem conexão: o sino mostra a última lista guardada, só leitura, e a marca do ícone aparece', async ({ browser }, info) => {
  const ctx = await contexto(browser, `203.0.113.${250 + info.parallelIndex}`, info.project.name);
  await ctx.addInitScript(() => {
    const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    nav.setAppBadge = async (n: number) => void ((window as unknown as { __badge: number }).__badge = n);
    nav.clearAppBadge = async () => void ((window as unknown as { __badge: number }).__badge = 0);
  });
  const pagina = await ctx.newPage();
  const dia = DIAS(20);
  await pagina.goto('/?visao=mes');
  await atividadeComAviso(pagina, 'Offline E2E', dia, ['1h']);
  avancar(dia);
  await pagina.reload();
  let painel = await abrirSino(pagina);
  await expect(painel.getByRole('button', { name: /^Offline E2E/ })).toBeVisible();
  await pagina.keyboard.press('Escape');
  expect(await pagina.evaluate(() => (window as unknown as { __badge: number }).__badge)).toBeGreaterThan(0);

  await ctx.setOffline(true);
  await pagina.reload({ waitUntil: 'domcontentloaded' }).catch(() => undefined);
  await pagina.getByRole('button', { name: /^Notificações/ }).click().catch(() => undefined);
  painel = pagina.getByRole('dialog', { name: 'Notificações' });
  await expect(painel.getByText(/Sem conexão: esta é a última lista guardada/)).toBeVisible();
  await expect(painel.getByRole('button', { name: /^Offline E2E/ })).toBeVisible();
  await expect(painel.getByRole('button', { name: /Remover o aviso de Offline E2E/ })).toBeDisabled();
  await ctx.setOffline(false);
  await ctx.close();
});
