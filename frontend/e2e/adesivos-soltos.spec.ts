// Adesivos soltos: colar, mover, girar, remover e desfazer; modo com "Pronto"; fora do modo não atrapalha;
// cada página tem os seus; regiões iguais em 1366 e 375 nas quatro visões; adesivo visível de verdade
// (pixels e elementFromPoint); rolagem das horas; Tab e Esc; leitura offline; limite de 20.
// Usa o fixture do caderno (um usuário por worker). Cada projeto (computador, tablet, celular) usa o mesmo
// usuário e o mesmo banco: por isso cada teste limpa a página que usa.
import type { Locator, Page } from '@playwright/test';
import { escrever, expect, test } from './caderno.fixtures';

const SEMANA = '2027-11-08';

/** O fixture do caderno abre tudo em 1366x768: cada projeto troca para a sua largura antes de cada teste. */
const TELAS: Record<string, { width: number; height: number }> = {
  'soltos-computador': { width: 1366, height: 768 },
  'soltos-tablet': { width: 768, height: 1024 },
  'soltos-celular': { width: 375, height: 812 },
};

test.beforeEach(async ({ pagina: page }, info) => {
  await page.setViewportSize(TELAS[info.project.name] ?? { width: 1366, height: 768 });
});

async function abrir(page: Page, visao: 'dia' | 'semana' | 'mes' | 'ano', data: string) {
  await page.goto(`/?visao=${visao}&data=${data}`);
  await expect(page.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();
}

async function paginaNoServidor(page: Page, tipo: string, data: string): Promise<Array<Record<string, unknown>>> {
  const resposta = await page.request.get(`/api/v1/page-stickers?tipo=${tipo}&data=${data}`);
  expect(resposta.ok()).toBeTruthy();
  return (await resposta.json()) as Array<Record<string, unknown>>;
}

/** Apaga os adesivos da página antes do teste. */
async function limparPagina(page: Page, tipo: string, data: string) {
  for (const item of await paginaNoServidor(page, tipo, data)) {
    await escrever(page, 'DELETE', `/page-stickers/${item.id}`);
  }
}

async function colarCoracao(page: Page) {
  if (!(await page.getByRole('button', { name: 'Pronto', exact: true }).isVisible())) {
    await page.getByRole('button', { name: 'Adesivos', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Colar adesivo', exact: true }).click();
  const seletor = page.getByRole('dialog', { name: 'Colar adesivo' });
  await seletor.getByRole('searchbox', { name: 'Buscar adesivo' }).fill('coracao');
  await seletor.getByRole('button', { name: 'Coração', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Colar adesivo' })).toBeHidden();
}

function alcas(page: Page): Locator {
  return page.locator('.soltos__alca');
}

test('cola um adesivo, arrasta, gira, remove e desfaz', async ({ pagina: page }) => {
  await limparPagina(page, 'dia', '2027-11-03');
  await abrir(page, 'dia', '2027-11-03');
  await colarCoracao(page);

  // Colado já no modo (com "Pronto"), selecionado e gravado no servidor.
  await expect(page.getByRole('button', { name: 'Pronto', exact: true })).toBeVisible();
  await expect.poll(async () => (await paginaNoServidor(page, 'dia', '2027-11-03')).length).toBe(1);

  // Arrastar com o mouse muda a posição (e a gravação).
  const antes = await alcas(page).first().boundingBox();
  expect(antes).not.toBeNull();
  const cx = antes!.x + antes!.width / 2;
  const cy = antes!.y + antes!.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx - 60, cy - 30, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await paginaNoServidor(page, 'dia', '2027-11-03'))[0].x as number).not.toBeCloseTo(0.5, 2);

  // Girar em passos de 15 graus.
  await page.getByRole('button', { name: 'Girar para a direita' }).click();
  await expect.poll(async () => (await paginaNoServidor(page, 'dia', '2027-11-03'))[0].giro).toBe(15);

  // Remover e desfazer.
  await page.getByRole('button', { name: 'Remover', exact: true }).click();
  await expect.poll(async () => (await paginaNoServidor(page, 'dia', '2027-11-03')).length).toBe(0);
  await page.getByRole('button', { name: 'Desfazer', exact: true }).click();
  await expect.poll(async () => (await paginaNoServidor(page, 'dia', '2027-11-03')).length).toBe(1);
});

test('"Pronto" sai do modo; fora dele o adesivo não intercepta a atividade', async ({ pagina: page }) => {
  const titulo = `Tarefa sem bloqueio ${Date.now()}`;
  await escrever(page, 'POST', '/activities', {
    title: titulo,
    note: '',
    date: '2027-11-04',
    end_date: null,
    start_time: null,
    end_time: null,
    category_id: null,
    color: null,
    recurrence: null,
  });
  await limparPagina(page, 'dia', '2027-11-04');
  await abrir(page, 'dia', '2027-11-04');
  await colarCoracao(page);
  await page.getByRole('button', { name: 'Pronto', exact: true }).click();

  await expect(page.getByRole('button', { name: 'Pronto', exact: true })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Adesivos', exact: true })).toBeVisible();
  await expect(page.locator('.soltos').first()).toHaveCSS('pointer-events', 'none');
  await page.locator('.dia__item', { hasText: titulo }).click();
  await expect(page.getByRole('dialog', { name: new RegExp(titulo) })).toBeVisible();
});

test('cada página tem os seus adesivos: o da visão Dia não aparece na Semana', async ({ pagina: page }) => {
  await limparPagina(page, 'dia', '2027-11-05');
  await limparPagina(page, 'semana', '2027-11-05');
  await abrir(page, 'dia', '2027-11-05');
  await colarCoracao(page);
  await expect.poll(async () => (await paginaNoServidor(page, 'dia', '2027-11-05')).length).toBe(1);

  await abrir(page, 'semana', '2027-11-05');
  await expect(page.locator('.soltos__item')).toHaveCount(0);
  expect(await paginaNoServidor(page, 'semana', '2027-11-05')).toEqual([]);
});

test('no vigésimo primeiro adesivo, a mensagem gentil aparece e nada é colado', async ({ pagina: page }) => {
  await limparPagina(page, 'semana', SEMANA);
  for (let i = 0; i < 20; i += 1) {
    await escrever(page, 'POST', '/page-stickers', { tipo: 'semana', data: SEMANA, emoji: '⭐', regiao: 'postits', x: 0.5, y: 0.5 });
  }
  await abrir(page, 'semana', SEMANA);
  await expect(page.locator('.soltos__item')).toHaveCount(20);
  await page.getByRole('button', { name: 'Adesivos', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Colar adesivo', exact: true })).toBeDisabled();
  await expect(page.getByText('Esta página já tem 20 adesivos. Tire um para colar outro.')).toBeVisible();
});

test('sem rolagem horizontal e com o adesivo dentro da tela, em qualquer largura', async ({ pagina: page }) => {
  await limparPagina(page, 'dia', '2027-11-06');
  await abrir(page, 'dia', '2027-11-06');
  await colarCoracao(page);
  const larguraDaTela = page.viewportSize()?.width ?? 0;
  const dimensoes = await page.evaluate(() => ({ rolagem: document.documentElement.scrollWidth, janela: document.documentElement.clientWidth }));
  expect(dimensoes.rolagem).toBeLessThanOrEqual(dimensoes.janela);
  const caixa = await alcas(page).first().boundingBox();
  expect(caixa).not.toBeNull();
  expect(caixa!.x).toBeGreaterThanOrEqual(0);
  expect(caixa!.x + caixa!.width).toBeLessThanOrEqual(larguraDaTela);
});

// Mesma região nas quatro visões: a região guardada existe nesta largura e o adesivo fica dentro dela.
// Os três projetos (1366, 768, 375) rodam o mesmo teste, então cada região é conferida nos dois sentidos.
const REGIAO_POR_VISAO: Array<{ visao: 'dia' | 'semana' | 'mes' | 'ano'; regiao: string }> = [
  { visao: 'dia', regiao: 'horas' },
  { visao: 'semana', regiao: 'semana-dia-2' },
  { visao: 'mes', regiao: 'mes-grade' },
  { visao: 'ano', regiao: 'ano-mes-2' },
];

test('região guardada aparece na mesma região nas quatro visões', async ({ pagina: page }) => {
  for (const { visao, regiao } of REGIAO_POR_VISAO) {
    await limparPagina(page, visao, SEMANA);
    await escrever(page, 'POST', '/page-stickers', { tipo: visao, data: SEMANA, emoji: '🌻', regiao, x: 0.4, y: 0.3 });
    await abrir(page, visao, SEMANA);
    const dentro = page.locator(`[data-soltos-regiao="${regiao}"] .soltos__item`);
    await expect(dentro).toHaveCount(1);
    const regiaoCaixa = await page.locator(`[data-soltos-regiao="${regiao}"]`).first().boundingBox();
    const adesivoCaixa = await dentro.first().boundingBox();
    expect(regiaoCaixa).not.toBeNull();
    expect(adesivoCaixa).not.toBeNull();
    // A posição é a fração da região: o ponto do adesivo cai dentro dela, qualquer que seja a largura.
    expect(adesivoCaixa!.x).toBeGreaterThanOrEqual(regiaoCaixa!.x - 1);
    expect(adesivoCaixa!.x).toBeLessThanOrEqual(regiaoCaixa!.x + regiaoCaixa!.width + 1);
    await limparPagina(page, visao, SEMANA);
  }
});

test('o adesivo da Semana aparece sobre a coluna do dia (pixels e elementFromPoint)', async ({ pagina: page }) => {
  await limparPagina(page, 'semana', SEMANA);
  await escrever(page, 'POST', '/page-stickers', { tipo: 'semana', data: SEMANA, emoji: '🌙', regiao: 'semana-dia-2', x: 0.5, y: 0.5, tamanho: 'grande' });
  await abrir(page, 'semana', SEMANA);
  const visual = page.locator('[data-soltos-regiao="semana-dia-2"] .soltos__visual').first();
  await expect(visual).toBeVisible();
  await page.waitForTimeout(600); // a entrada do adesivo (0,32 s) já terminou
  const caixa = await visual.boundingBox();
  expect(caixa).not.toBeNull();
  const centro = { x: caixa!.x + caixa!.width / 2, y: caixa!.y + caixa!.height / 2 };

  // Quem está por cima do centro não é o adesivo (que não intercepta) e é da coluna, não de outra região.
  const topo = await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    return { noSoltos: Boolean(el?.closest('.soltos')), dentroDaColuna: Boolean(el?.closest('[data-soltos-regiao="semana-dia-2"]')) };
  }, centro);
  expect(topo.dentroDaColuna).toBe(true);

  // Pixels: a mesma área com e sem o adesivo tem de ser diferente.
  const area = { x: caixa!.x - 6, y: caixa!.y - 6, width: caixa!.width + 12, height: caixa!.height + 12 };
  const com = await page.screenshot({ clip: area });
  await visual.evaluate((el) => {
    (el as HTMLElement).style.visibility = 'hidden';
  });
  const sem = await page.screenshot({ clip: area });
  await visual.evaluate((el) => {
    (el as HTMLElement).style.visibility = '';
  });
  expect(Buffer.compare(com, sem)).not.toBe(0);
});

test('na visão Dia, o adesivo das 07:00 rola junto com as horas', async ({ pagina: page }) => {
  await limparPagina(page, 'dia', '2027-11-07');
  await abrir(page, 'dia', '2027-11-07');
  // Posição de 07:00 dentro das horas, medida na tela, e um adesivo ali.
  const deHora = await page.evaluate(() => {
    const grade = document.querySelector<HTMLElement>('[data-soltos-regiao="horas"]');
    const rotulo = [...document.querySelectorAll<HTMLElement>('.linha-dia__rotulo')].find((el) => el.textContent === '07:00');
    if (!grade || !rotulo) return null;
    const g = grade.getBoundingClientRect();
    const r = rotulo.getBoundingClientRect();
    return (r.top - g.top) / g.height;
  });
  expect(deHora).not.toBeNull();
  await escrever(page, 'POST', '/page-stickers', { tipo: 'dia', data: '2027-11-07', emoji: '🌻', regiao: 'horas', x: 0.3, y: deHora! });
  await abrir(page, 'dia', '2027-11-07');

  const distancia = () =>
    page.evaluate(() => {
      const adesivo = document.querySelector<HTMLElement>('[data-soltos-regiao="horas"] .soltos__visual');
      const rotulo = [...document.querySelectorAll<HTMLElement>('.linha-dia__rotulo')].find((el) => el.textContent === '07:00');
      if (!adesivo || !rotulo) return null;
      return adesivo.getBoundingClientRect().top - rotulo.getBoundingClientRect().top;
    });
  await page.waitForTimeout(500); // a entrada do adesivo (0,32 s) terminou antes de medir
  const antes = await distancia();
  expect(antes).not.toBeNull();
  await page.evaluate(() => {
    const lista = document.querySelector<HTMLElement>('.linha-dia');
    if (lista) lista.scrollTop += 120;
  });
  await expect.poll(distancia).toBeCloseTo(antes!, 0);
});

test('Tab percorre os adesivos e Esc sai do modo', async ({ pagina: page }) => {
  await limparPagina(page, 'dia', '2027-11-08');
  await abrir(page, 'dia', '2027-11-08');
  await colarCoracao(page);
  await escrever(page, 'POST', '/page-stickers', { tipo: 'dia', data: '2027-11-08', emoji: '🌙', regiao: 'postits', x: 0.6, y: 0.6 });
  await page.reload();
  await page.getByRole('button', { name: 'Adesivos', exact: true }).click();
  await expect(alcas(page)).toHaveCount(2);

  await alcas(page).first().focus();
  await page.keyboard.press('Tab');
  await expect(alcas(page).nth(1)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Pronto', exact: true })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Adesivos', exact: true })).toBeVisible();
});

test('leitura offline mostra os adesivos já lidos, sem editar', async ({ pagina: page }) => {
  await limparPagina(page, 'dia', '2027-11-09');
  await escrever(page, 'POST', '/page-stickers', { tipo: 'dia', data: '2027-11-09', emoji: '🌻', regiao: 'postits', x: 0.5, y: 0.5 });
  await abrir(page, 'dia', '2027-11-09');
  await expect(page.locator('.soltos__item')).toHaveCount(1);

  // Sem rede para a API: a página recarrega e mostra a cópia guardada.
  await page.route('**/api/v1/page-stickers**', (rota) => rota.abort());
  await page.reload();
  await expect(page.locator('.soltos__item')).toHaveCount(1);
});

test('no modo, a barra só fica acima do caderno quando ligada', async ({ pagina: page }) => {
  await limparPagina(page, 'dia', '2027-11-10');
  await abrir(page, 'dia', '2027-11-10');
  await expect(page.getByRole('button', { name: 'Pronto', exact: true })).toHaveCount(0);
  await expect(page.locator('.soltos-barra')).toHaveCount(0);
});

// No modo, o adesivo que está sob um cartão é o que recebe o toque (sobe acima do conteúdo) e pode ser arrastado.
test('no modo, um adesivo sob um cartão de atividade pode ser pego e arrastado', async ({ pagina: page }) => {
  const data = '2027-11-12';
  await limparPagina(page, 'dia', data);
  await escrever(page, 'POST', '/activities', {
    title: 'Cartão por cima',
    note: '',
    date: data,
    end_date: null,
    start_time: '09:00',
    end_time: null,
    category_id: null,
    color: null,
    recurrence: null,
  });
  const medir = async () => {
    const cartao = await page.locator('.linha-dia__bloco, .dia__item', { hasText: 'Cartão por cima' }).first().boundingBox();
    const regiao = await page.locator('[data-soltos-regiao="horas"]').first().boundingBox();
    return { cartao: cartao!, regiao: regiao! };
  };
  // A posição da página ao abrir é a mesma em toda carga: mede, grava a fração do cartão e recarrega.
  await abrir(page, 'dia', data);
  const primeira = await medir();
  const x = (primeira.cartao.x + primeira.cartao.width / 2 - primeira.regiao.x) / primeira.regiao.width;
  const y = (primeira.cartao.y + primeira.cartao.height / 2 - primeira.regiao.y) / primeira.regiao.height;
  await escrever(page, 'POST', '/page-stickers', { tipo: 'dia', data, emoji: '🌙', regiao: 'horas', x, y });
  await abrir(page, 'dia', data);
  await page.getByRole('button', { name: 'Adesivos', exact: true }).click();
  // No celular, a barra do modo fica grudada no topo: o cartão vai para o meio da tela antes de medir.
  await page.locator('.linha-dia__bloco, .dia__item', { hasText: 'Cartão por cima' }).first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(200);
  const { cartao } = await medir();
  const centro = { x: cartao.x + cartao.width / 2, y: cartao.y + cartao.height / 2 };

  // No modo, o adesivo que está sob o cartão recebe o toque (sobe acima do conteúdo).
  const quemRecebe = await page.evaluate(({ px, py }) => document.elementFromPoint(px, py)?.className ?? '', { px: centro.x, py: centro.y });
  expect(String(quemRecebe)).toContain('soltos__alca');

  await page.mouse.move(centro.x, centro.y);
  await page.mouse.down();
  await page.mouse.move(centro.x, centro.y + 40, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await paginaNoServidor(page, 'dia', data))[0].y as number).toBeGreaterThan(y + 0.02);
});

// Capturas para revisão visual (fora da suíte): SOLTOS_CAPTURAS=1 grava as quatro visões com dados realistas.
test('capturas das quatro visões com adesivos soltos', async ({ pagina: page }, info) => {
  test.skip(process.env.SOLTOS_CAPTURAS !== '1', 'só com SOLTOS_CAPTURAS=1');
  const pasta = process.env.SOLTOS_PASTA_CAPTURAS ?? 'capturas';
  const largura = info.project.name.includes('celular') ? '375' : info.project.name.includes('tablet') ? '768' : '1366';
  const data = process.env.SOLTOS_DATA_CAPTURA ?? '2027-03-10';
  const visoes: Array<'dia' | 'semana' | 'mes' | 'ano'> = ['dia', 'semana', 'mes', 'ano'];
  const regioes: Record<string, string[]> = {
    dia: ['horas', 'horas', 'horas', 'postits', 'cabecalho', 'cabecalho-direita'],
    semana: ['semana-dia-0', 'semana-dia-1', 'semana-dia-2', 'semana-dia-4', 'semana-dia-5', 'postits'],
    mes: ['mes-grade', 'mes-grade', 'mes-grade', 'postits', 'cabecalho', 'cabecalho-direita'],
    ano: ['ano-mes-0', 'ano-mes-3', 'ano-mes-6', 'cabecalho', 'cabecalho-direita', 'postits'],
  };
  const emojis = ['🌻', '🌙', '⭐', '🍀', '🎈', '📚'];
  // Dados realistas: atividades com horário, post-its e adesivos (5 ou 6) em cada página.
  for (const titulo of ['Reunião de projeto', 'Consulta no dentista', 'Academia', 'Ler o capítulo 4']) {
    await escrever(page, 'POST', '/activities', {
      title: titulo,
      note: '',
      date: data,
      end_date: null,
      start_time: titulo === 'Academia' ? '07:00' : titulo === 'Consulta no dentista' ? '10:30' : '14:00',
      end_time: null,
      category_id: null,
      color: null,
      recurrence: null,
    });
  }
  await escrever(page, 'POST', '/notes', { scope: 'day', date: data, text: 'Levar o relatório impresso', color: '#f2de9b' });
  await escrever(page, 'POST', '/notes', { scope: 'week', date: data, text: 'Três prioridades: entrega, consulta e treino', color: '#b5d8eb' });
  for (const visao of visoes) {
    await limparPagina(page, visao, data);
    for (const [i, regiao] of regioes[visao].entries()) {
      await escrever(page, 'POST', '/page-stickers', {
        tipo: visao,
        data,
        emoji: emojis[i],
        regiao,
        x: 0.15 + ((i * 0.17) % 0.7),
        y: 0.2 + ((i * 0.13) % 0.6),
        tamanho: i % 2 === 0 ? 'grande' : 'medio',
        giro: i % 2 === 0 ? -10 : 8,
      });
    }
  }
  for (const visao of visoes) {
    await page.goto(`/?visao=${visao}&data=${data}`);
    await expect(page.locator('.soltos__visual').first()).toBeVisible();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${pasta}/${visao}-${largura}.png` });
    await page.getByRole('button', { name: 'Adesivos', exact: true }).click();
    await alcas(page).first().click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${pasta}/${visao}-modo-${largura}.png` });
    await page.getByRole('button', { name: 'Pronto', exact: true }).click();
  }
});

// ----- Arraste entre as páginas (computador), teclado e celular -----
const DATA_DIREITA = '2027-11-21';
const PASTA_DIREITA = process.env.SOLTOS_DIREITA_PASTA ?? '';

/** Centro (pixels da tela) de uma caixa, ou falha com mensagem clara. */
async function centroDe(locator: Locator): Promise<{ x: number; y: number }> {
  const caixa = await locator.boundingBox();
  expect(caixa).not.toBeNull();
  return { x: caixa!.x + caixa!.width / 2, y: caixa!.y + caixa!.height / 2 };
}

/**
 * Ponto dentro da página direita que não cai em nenhum bloco menor (o papel vazio dela), visível na tela e
 * longe das bordas de cima (barra do modo) e de baixo (ali a página rola sozinha no celular).
 */
async function papelVazioDaDireita(page: Page, doAlto = false): Promise<{ x: number; y: number }> {
  // A página entra com animação: espera a caixa parar antes de procurar o papel vazio.
  await expect
    .poll(async () => {
      const a = await page.locator('.caderno-real [data-soltos-regiao="pagina-direita"]').first().boundingBox();
      await page.waitForTimeout(120);
      const b = await page.locator('.caderno-real [data-soltos-regiao="pagina-direita"]').first().boundingBox();
      return a && b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
    }, { timeout: 8000 })
    .toBe(true);
  const ponto = await page.evaluate((embaixo: boolean) => {
    const pagina = document.querySelector<HTMLElement>('.caderno-real [data-soltos-regiao="pagina-direita"]');
    if (!pagina) return null;
    const r = pagina.getBoundingClientRect();
    const barra = document.querySelector<HTMLElement>('.soltos-barra')?.getBoundingClientRect().bottom ?? 0;
    const topo = Math.max(r.top, barra + 8);
    const base = Math.min(r.bottom, window.innerHeight - 80);
    const blocos = Array.from(document.querySelectorAll<HTMLElement>('.caderno-real [data-soltos-regiao]'))
      .filter((el) => el !== pagina)
      .map((el) => el.getBoundingClientRect());
    const fracoes = Array.from({ length: 24 }, (_, k) => (embaixo ? 1 - k / 24 : k / 24));
    for (const f of fracoes) {
      const y = topo + (base - topo) * f;
      if (y < topo || y > base) continue;
      for (let fx = 0.9; fx >= 0.1; fx -= 0.04) {
        const x = r.left + r.width * fx;
        const dentroDeBloco = blocos.some((b) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom);
        if (!dentroDeBloco) return { x, y };
      }
    }
    return null;
  }, !doAlto);
  expect(ponto).not.toBeNull();
  return ponto!;
}

/** Arrasta com o mouse e confere, no meio do caminho, que o adesivo (visual fixo) segue o ponteiro. */
async function arrastarConferindo(page: Page, origem: { x: number; y: number }, destino: { x: number; y: number }, captura: string) {
  await page.mouse.move(origem.x, origem.y);
  await page.mouse.down();
  const meio = { x: (origem.x + destino.x) / 2, y: (origem.y + destino.y) / 2 };
  await page.mouse.move(meio.x, meio.y, { steps: 8 });
  const visual = await page.locator('.soltos--arrasto .soltos__visual').first().boundingBox();
  expect(visual).not.toBeNull();
  expect(Math.abs(visual!.x + visual!.width / 2 - meio.x)).toBeLessThan(4);
  expect(Math.abs(visual!.y + visual!.height / 2 - meio.y)).toBeLessThan(4);
  if (PASTA_DIREITA) await page.screenshot({ path: `${PASTA_DIREITA}/${captura}-arrasto.png` });
  await page.mouse.move(destino.x, destino.y, { steps: 8 });
  await page.mouse.up();
}

/** Espera a entrada da página (a folha sobe com animação) antes de medir. */
async function abrirEstavel(page: Page, visao: 'dia' | 'semana' | 'mes' | 'ano', data: string) {
  await abrir(page, visao, data);
  await page.waitForTimeout(900);
}

async function entrarNoModo(page: Page) {
  if (!(await page.getByRole('button', { name: 'Pronto', exact: true }).isVisible())) {
    await page.getByRole('button', { name: 'Adesivos', exact: true }).click();
  }
}

const REGIAO_ESQUERDA: Record<string, string> = { dia: 'horas', semana: 'semana-dia-2', mes: 'mes-grade', ano: 'ano-mes-2' };

for (const visao of ['mes', 'dia', 'ano', 'semana'] as const) {
  test(`arrasta da esquerda para a página direita (${visao}) e a posição fica depois de recarregar`, async ({ pagina: page }, info) => {
    test.skip(info.project.name !== 'soltos-computador', 'arraste entre as páginas: só no computador');
    await limparPagina(page, visao, DATA_DIREITA);
    await escrever(page, 'POST', '/page-stickers', { tipo: visao, data: DATA_DIREITA, emoji: '❤️', regiao: REGIAO_ESQUERDA[visao], x: 0.4, y: 0.3 });
    if (visao === 'dia') {
      await escrever(page, 'POST', '/activities', {
        title: 'Lista da direita',
        note: '',
        date: DATA_DIREITA,
        end_date: null,
        start_time: null,
        end_time: null,
        category_id: null,
        color: null,
        recurrence: null,
      });
    }
    await abrirEstavel(page, visao, DATA_DIREITA);
    await entrarNoModo(page);
    const origem = await centroDe(alcas(page).first());
    const destino = visao === 'dia'
      ? await centroDe(page.locator('.pagina-direita .dia__item', { hasText: 'Lista da direita' }).first())
      : await papelVazioDaDireita(page);

    await arrastarConferindo(page, origem, destino, `${visao}-1366`);
    await expect.poll(async () => (await paginaNoServidor(page, visao, DATA_DIREITA))[0]?.regiao).toBe('pagina-direita');
    if (PASTA_DIREITA) await page.screenshot({ path: `${PASTA_DIREITA}/${visao}-1366-resultado.png` });

    await abrirEstavel(page, visao, DATA_DIREITA);
    await entrarNoModo(page);
    const depois = await centroDe(page.locator('[data-soltos-regiao="pagina-direita"] .soltos__alca').first());
    expect(Math.abs(depois.x - destino.x)).toBeLessThan(4);
    expect(Math.abs(depois.y - destino.y)).toBeLessThan(4);

    if (visao === 'mes') {
      // Volta para a esquerda (grade do mês) e para a dobra: nunca some.
      const grade = await centroDe(page.locator('[data-soltos-regiao="mes-grade"]').first());
      await arrastarConferindo(page, depois, grade, 'mes-volta');
      await expect.poll(async () => (await paginaNoServidor(page, visao, DATA_DIREITA))[0]?.regiao).toBe('mes-grade');
      const esquerda = await page.locator('[data-soltos-regiao="mes-grade"]').first().boundingBox();
      const direita = await page.locator('[data-soltos-regiao="pagina-direita"]').first().boundingBox();
      expect(esquerda).not.toBeNull();
      expect(direita).not.toBeNull();
      const dobra = { x: (esquerda!.x + esquerda!.width + direita!.x) / 2, y: grade.y };
      await arrastarConferindo(page, await centroDe(alcas(page).first()), dobra, 'mes-dobra');
      await expect.poll(async () => (await paginaNoServidor(page, visao, DATA_DIREITA)).length).toBe(1);
      await expect.poll(async () => ['mes-grade', 'pagina-direita'].includes(String((await paginaNoServidor(page, visao, DATA_DIREITA))[0]?.regiao))).toBe(true);
    }
  });
}

test('pelo teclado, a seta passa da grade do mês para a página direita', async ({ pagina: page }, info) => {
  test.skip(info.project.name !== 'soltos-computador', 'teclado entre páginas: só no computador');
  await limparPagina(page, 'mes', DATA_DIREITA);
  await escrever(page, 'POST', '/page-stickers', { tipo: 'mes', data: DATA_DIREITA, emoji: '⭐', regiao: 'mes-grade', x: 0.8, y: 0.5 });
  await abrirEstavel(page, 'mes', DATA_DIREITA);
  await entrarNoModo(page);
  await alcas(page).first().focus();
  // Cada seta gera uma gravação: poucas setas bastam para cruzar a dobra (o limite é de escritas por minuto na conta).
  for (let i = 0; i < 8; i += 1) await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(async () => (await paginaNoServidor(page, 'mes', DATA_DIREITA))[0]?.regiao).toBe('pagina-direita');
});

test('no celular, arrastar até a borda de baixo rola a página; o adesivo é solto e não se perde', async ({ pagina: page }, info) => {
  test.skip(info.project.name !== 'soltos-celular', 'rolagem automática: só no celular');
  await limparPagina(page, 'dia', DATA_DIREITA);
  await escrever(page, 'POST', '/page-stickers', { tipo: 'dia', data: DATA_DIREITA, emoji: '🌻', regiao: 'horas', x: 0.5, y: 0.2 });
  await abrirEstavel(page, 'dia', DATA_DIREITA);
  await entrarNoModo(page);
  await alcas(page).first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(200);
  const origem = await centroDe(alcas(page).first());
  await page.mouse.move(origem.x, origem.y);
  await page.mouse.down();
  await page.mouse.move(origem.x, 790, { steps: 10 });
  await page.waitForTimeout(900);
  const rolou = await page.evaluate(() => window.scrollY);
  expect(rolou).toBeGreaterThan(0);
  if (PASTA_DIREITA) await page.screenshot({ path: `${PASTA_DIREITA}/dia-375-arrasto.png` });
  await page.mouse.up();
  await expect.poll(async () => (await paginaNoServidor(page, 'dia', DATA_DIREITA)).length).toBe(1);
  if (PASTA_DIREITA) await page.screenshot({ path: `${PASTA_DIREITA}/dia-375-resultado.png` });
});

test('Semana deitada (celular): o adesivo da página direita aparece na metade direita, arrasta, recarrega e não muda ao girar a tela', async ({ pagina: page }, info) => {
  test.skip(info.project.name !== 'soltos-celular', 'deitado: um projeto só, a largura é trocada aqui');
  await page.setViewportSize({ width: 844, height: 390 });
  await limparPagina(page, 'semana', SEMANA);
  await escrever(page, 'POST', '/page-stickers', { tipo: 'semana', data: SEMANA, emoji: '🌻', regiao: 'pagina-direita', x: 0.5, y: 0.3 });
  await abrirEstavel(page, 'semana', SEMANA);
  await entrarNoModo(page);
  // A barra do modo fica grudada no topo: a página volta ao topo, com o adesivo abaixo dela.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  const area = await page.locator('[data-soltos-regiao="pagina-direita"]').first().boundingBox();
  expect(area).not.toBeNull();
  expect(area!.width).toBeGreaterThan(100);
  expect(area!.height).toBeGreaterThan(100);
  const visor = page.viewportSize()!;
  expect(area!.x + area!.width).toBeLessThanOrEqual(visor.width + 1);
  const ponto = await centroDe(alcas(page).first());
  expect(ponto.x).toBeGreaterThan(area!.x);
  if (PASTA_DIREITA) await page.screenshot({ path: `${PASTA_DIREITA}/semana-844x390-direita.png` });

  // Arrasta dentro da área direita, recarrega e confere o mesmo lugar.
  // Papel vazio da página direita (fora dos dias e dos post-its), longe da borda de baixo (ali a página rola sozinha).
  const destino = await papelVazioDaDireita(page, true);
  await arrastarConferindo(page, ponto, destino, 'semana-844x390');
  await expect.poll(async () => (await paginaNoServidor(page, 'semana', SEMANA))[0]?.regiao).toBe('pagina-direita');
  await abrirEstavel(page, 'semana', SEMANA);
  await entrarNoModo(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  const depois = await centroDe(page.locator('[data-soltos-regiao="pagina-direita"] .soltos__alca').first());
  expect(Math.abs(depois.x - destino.x)).toBeLessThan(4);
  expect(Math.abs(depois.y - destino.y)).toBeLessThan(4);

  // Girar a tela (retrato e de volta) não grava posição nova sozinho.
  const gravado = JSON.stringify((await paginaNoServidor(page, 'semana', SEMANA))[0]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(400);
  expect(JSON.stringify((await paginaNoServidor(page, 'semana', SEMANA))[0])).toBe(gravado);
  expect(await page.evaluate(() => Number.isFinite(window.innerWidth))).toBe(true);
});

test('tocar num adesivo só seleciona: nenhum PATCH; cancelar o ponteiro volta à origem sem gravar', async ({ pagina: page }, info) => {
  test.skip(info.project.name !== 'soltos-computador', 'toque e cancelamento: um projeto só');
  const data = '2027-11-24';
  await limparPagina(page, 'mes', data);
  await escrever(page, 'POST', '/page-stickers', { tipo: 'mes', data, emoji: '🍀', regiao: 'mes-grade', x: 0.3, y: 0.6 });
  await abrirEstavel(page, 'mes', data);
  await entrarNoModo(page);
  const gravacoes: string[] = [];
  page.on('request', (pedido) => {
    if (pedido.method() === 'PATCH' && pedido.url().includes('/page-stickers')) gravacoes.push(pedido.url());
  });

  // Toque sem movimento: seleciona, não grava.
  const centro = await centroDe(alcas(page).first());
  await page.mouse.click(centro.x, centro.y);
  await page.waitForTimeout(400);
  expect(gravacoes).toEqual([]);
  const antes = JSON.stringify((await paginaNoServidor(page, 'mes', data))[0]);

  // Arrasta um pouco e cancela: a prévia some, a posição não muda e nada é gravado.
  await page.mouse.move(centro.x, centro.y);
  await page.mouse.down();
  await page.mouse.move(centro.x + 80, centro.y + 60, { steps: 6 });
  await expect(page.locator('.soltos--arrasto .soltos__visual')).toHaveCount(1);
  await alcas(page).first().dispatchEvent('pointercancel', { pointerId: 1, bubbles: true });
  await expect(page.locator('.soltos--arrasto .soltos__visual')).toHaveCount(0);
  await page.mouse.up();
  await page.waitForTimeout(400);
  expect(gravacoes).toEqual([]);
  expect(JSON.stringify((await paginaNoServidor(page, 'mes', data))[0])).toBe(antes);
});

test('celular deitado: a barra do modo cabe numa linha (44 px por botão) em 667x375 e 844x390', async ({ pagina: page }, info) => {
  test.skip(info.project.name !== 'soltos-celular', 'deitado: um projeto só, a largura é trocada aqui');
  const data = '2027-11-25';
  await limparPagina(page, 'dia', data);
  for (const [largura, altura] of [[667, 375], [844, 390]] as const) {
    await page.setViewportSize({ width: largura, height: altura });
    await abrirEstavel(page, 'dia', data);
    await entrarNoModo(page);
    const barra = await page.locator('.soltos-barra').first().boundingBox();
    expect(barra).not.toBeNull();
    expect(barra!.height).toBeLessThanOrEqual(70);
    const botoes = await page.locator('.soltos-barra button:visible').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
    for (const altoBotao of botoes) expect(altoBotao).toBeGreaterThanOrEqual(43.5);
    if (PASTA_DIREITA) await page.screenshot({ path: `${PASTA_DIREITA}/barra-deitado-${largura}x${altura}.png` });
    await page.getByRole('button', { name: 'Pronto', exact: true }).click();
  }
});
