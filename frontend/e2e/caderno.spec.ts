// Caderno real na página inicial (1366x768) contra o Flask real. Testes curtos e independentes: os dados
// são preparados pela API, cada worker tem o seu usuário, e as datas de cada teste não se misturam.
import { expect, test, noServidor, escrever, contaPorIndice, capturar } from './caderno.fixtures';
import { conferir, semRolagemHorizontal, vigiar } from './vigia';
import type { Page } from '@playwright/test';

const DIA_SEGUNDA = '2027-03-08';

function atividadeCorpo(parcial: Record<string, unknown>) {
  return {
    title: 'Tarefa',
    note: '',
    date: DIA_SEGUNDA,
    end_date: null,
    start_time: null,
    end_time: null,
    category_id: null,
    color: null,
    recurrence: null,
    ...parcial,
  };
}

const repetida = (diasSemana: number[], ate: string) => ({ freq: 'weekly', interval: 1, weekdays: diasSemana, until: ate });

async function abrir(page: Page, visao: string, data: string) {
  await page.goto(`/?visao=${visao}&data=${data}`);
  await expect(page.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();
}

async function novaAtividade(page: Page) {
  await page.getByRole('button', { name: 'Nova tarefa' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Nova atividade' });
  await expect(dialogo).toBeVisible();
  return dialogo;
}

async function corLivre(page: Page, formulario: ReturnType<Page['getByRole']>, hex: string) {
  await formulario.locator('.cor-popover__gatilho').click();
  const seletor = page.getByRole('dialog', { name: /Escolher a cor/ });
  await seletor.getByLabel('Hex').fill(hex);
  await seletor.getByRole('button', { name: 'Fechar' }).click();
}

async function abrirDetalhe(page: Page, titulo: string) {
  await page.getByRole('button', { name: new RegExp(`^(\\d\\d:\\d\\d )?${titulo}`) }).first().click();
  await expect(page.getByRole('dialog', { name: titulo })).toBeVisible();
}

/** Espera o servidor refletir uma condição (sem recarregar com escrita em voo). */
async function esperarServidor(page: Page, de: string, ate: string, condicao: (itens: Array<Record<string, unknown>>) => boolean) {
  let ultimos: Array<Record<string, unknown>> = [];
  try {
    await expect
      .poll(async () => {
        ultimos = await noServidor(page, de, ate);
        return condicao(ultimos);
      })
      .toBe(true);
  } catch (falha) {
    const resumo = ultimos.map((i) => `${String(i.title)}@${String(i.occurrence_date)}/${String(i.date)}`).join('; ');
    throw new Error(`servidor ${de}..${ate} não refletiu a mudança. Último retorno: [${resumo}]\n${(falha as Error).message}`);
  }
}

test('criar atividade com observação e cor livre; recarregar mantém', async ({ pagina: page }) => {
  const vig = vigiar(page);
  await abrir(page, 'dia', '2027-01-04');
  const formulario = await novaAtividade(page);
  await formulario.getByLabel('Título').fill('Consulta');
  await formulario.getByLabel('Hora de início').fill('09:00');
  await formulario.getByLabel('Hora de fim').fill('10:00');
  await formulario.getByLabel('Observação').fill('Levar os exames');
  await corLivre(page, formulario, 'ff8800');
  await formulario.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Nova atividade' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: /Consulta/ }).first()).toBeVisible();
  await esperarServidor(page, '2027-01-04', '2027-01-04', (itens) => itens.some((i) => i.title === 'Consulta'));
  const item = (await noServidor(page, '2027-01-04', '2027-01-04')).find((i) => i.title === 'Consulta');
  expect(item?.color).toBe('#ff8800');
  expect(item?.note).toBe('Levar os exames');
  conferir(vig);
});

test('concluir com dois cliques (concluir e desfazer) e depois de fato; persiste', async ({ pagina: page }) => {
  // Título único por execução: a conta é compartilhada entre as repetições do teste.
  const titulo = `Caminhada ${Date.now().toString(36)}`;
  await escrever(page, 'POST', '/activities', atividadeCorpo({ title: titulo, date: '2027-02-01', start_time: '07:00', end_time: '07:30' }));
  const feita = async () => (await noServidor(page, '2027-02-01', '2027-02-01')).find((i) => i.title === titulo)?.done;
  await abrir(page, 'dia', '2027-02-01');
  const caixa = page.getByRole('checkbox', { name: `Concluída: ${titulo}` });
  const marca = caixa.locator('xpath=ancestor::label');
  await marca.click();
  await marca.click();
  await expect(caixa).not.toBeChecked();
  await expect.poll(feita).toBe(false);
  await page.reload();
  await expect(page.getByRole('checkbox', { name: `Concluída: ${titulo}` })).not.toBeChecked();
  await page.getByRole('checkbox', { name: `Concluída: ${titulo}` }).locator('xpath=ancestor::label').click();
  await expect.poll(feita).toBe(true);
  await page.reload();
  await expect(page.getByRole('checkbox', { name: `Concluída: ${titulo}` })).toBeChecked();
});

test('editar pelo detalhe: título novo persiste', async ({ pagina: page }) => {
  await escrever(page, 'POST', '/activities', atividadeCorpo({ title: 'Revisão', date: '2027-02-02' }));
  await abrir(page, 'dia', '2027-02-02');
  await abrirDetalhe(page, 'Revisão');
  await page.getByRole('dialog', { name: 'Revisão' }).getByRole('button', { name: 'Editar' }).click();
  const formulario = page.getByRole('dialog', { name: 'Editar atividade' });
  await formulario.getByLabel('Título').fill('Revisão anual');
  await formulario.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Editar atividade' })).toHaveCount(0);
  await esperarServidor(page, '2027-02-02', '2027-02-02', (itens) => itens.some((i) => i.title === 'Revisão anual'));
  await page.reload();
  await expect(page.getByRole('button', { name: /Revisão anual/ }).first()).toBeVisible();
});

test('categoria criada na tela e cor herdada da categoria', async ({ pagina: page }) => {
  await abrir(page, 'dia', '2027-02-03');
  await page.getByRole('button', { name: 'Conta', exact: true }).click();
  await page.getByRole('button', { name: 'Categorias', exact: true }).click();
  const categorias = page.getByRole('dialog', { name: 'Categorias' });
  await categorias.getByLabel('Nova categoria', { exact: true }).fill('Saúde');
  await categorias.getByRole('button', { name: 'Céu', exact: true }).click();
  await categorias.getByRole('button', { name: 'Criar categoria' }).click();
  await expect(categorias.getByLabel('Nome de Saúde')).toBeVisible();
  await categorias.getByRole('button', { name: 'Fechar' }).click();

  const formulario = await novaAtividade(page);
  await formulario.getByLabel('Título').fill('Exame');
  await formulario.getByLabel('Categoria').selectOption({ label: 'Saúde' });
  await formulario.getByRole('button', { name: 'Cor da categoria' }).click();
  await formulario.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('button', { name: /Exame/ }).first()).toBeVisible();
  await esperarServidor(page, '2027-02-03', '2027-02-03', (itens) => itens.some((i) => i.title === 'Exame' && i.color === '#b5d3e0'));
});

test('repetição: só esta, depois a série a partir de uma ocorrência do meio', async ({ pagina: page }) => {
  await escrever(page, 'POST', '/activities', atividadeCorpo({ title: 'Yoga', date: DIA_SEGUNDA, recurrence: repetida([1, 3], '2027-04-30') }));
  await abrir(page, 'dia', '2027-03-17');
  await abrirDetalhe(page, 'Yoga');
  await page.getByRole('dialog', { name: 'Yoga' }).getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('dialog', { name: 'Editar repetição' }).getByRole('button', { name: 'Só esta' }).click();
  const soEsta = page.getByRole('dialog', { name: 'Editar esta ocorrência' });
  await expect(soEsta.getByLabel('Repetição')).toHaveCount(0);
  await expect(soEsta.getByLabel('Categoria')).toHaveCount(0);
  await soEsta.getByLabel('Título').fill('Yoga leve');
  await soEsta.getByRole('button', { name: 'Guardar', exact: true }).click();
  await esperarServidor(page, DIA_SEGUNDA, '2027-03-31', (itens) => itens.filter((i) => i.title === 'Yoga leve').length === 1);

  await abrir(page, 'dia', '2027-03-24');
  await abrirDetalhe(page, 'Yoga');
  await page.getByRole('dialog', { name: 'Yoga' }).getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('dialog', { name: 'Editar repetição' }).getByRole('button', { name: 'Toda a série' }).click();
  const serie = page.getByRole('dialog', { name: 'Editar a série' });
  await expect(serie.getByLabel('Repetição')).toBeVisible();
  await expect(serie.getByLabel('Título')).toHaveValue('Yoga');
  await serie.getByLabel('Título').fill('Pilates');
  await serie.getByRole('button', { name: 'Guardar', exact: true }).click();
  await esperarServidor(page, DIA_SEGUNDA, '2027-03-31', (itens) => itens.some((i) => i.occurrence_date === DIA_SEGUNDA && i.title === 'Pilates'));
  const itens = await noServidor(page, DIA_SEGUNDA, '2027-03-31');
  const datas = itens.map((i) => i.occurrence_date);
  expect(datas).toContain(DIA_SEGUNDA);
  expect(datas).toContain('2027-03-10');
  expect(itens.find((i) => i.occurrence_date === '2027-03-17')?.title).toBe('Yoga leve');
});

test('excluir: só uma ocorrência e depois a série inteira', async ({ pagina: page }) => {
  await escrever(page, 'POST', '/activities', atividadeCorpo({ title: 'Alongar', date: '2027-04-05', recurrence: repetida([1, 3], '2027-04-30') }));
  await abrir(page, 'dia', '2027-04-07');
  await abrirDetalhe(page, 'Alongar');
  await page.getByRole('dialog', { name: 'Alongar' }).getByRole('button', { name: 'Excluir' }).click();
  await page.getByRole('dialog', { name: 'Excluir atividade' }).getByRole('button', { name: 'Só esta' }).click();
  // Só títulos deste teste: o usuário é compartilhado pelos testes do mesmo worker.
  await esperarServidor(page, '2027-04-07', '2027-04-07', (itens) => itens.filter((i) => i.title === 'Alongar').length === 0);
  expect((await noServidor(page, '2027-04-05', '2027-04-05')).filter((i) => i.title === 'Alongar').length).toBe(1);

  await abrir(page, 'dia', '2027-04-14');
  await abrirDetalhe(page, 'Alongar');
  await page.getByRole('dialog', { name: 'Alongar' }).getByRole('button', { name: 'Excluir' }).click();
  await page.getByRole('dialog', { name: 'Excluir atividade' }).getByRole('button', { name: 'Toda a série' }).click();
  await esperarServidor(page, '2027-04-01', '2027-04-30', (itens) => itens.filter((i) => i.title === 'Alongar').length === 0);
});

test('mover pelo detalhe mantém a duração de um período de vários dias', async ({ pagina: page }) => {
  await escrever(page, 'POST', '/activities', atividadeCorpo({ title: 'Viagem', date: '2027-05-03', end_date: '2027-05-05' }));
  await abrir(page, 'dia', '2027-05-03');
  await abrirDetalhe(page, 'Viagem');
  const detalhe = page.getByRole('dialog', { name: 'Viagem' });
  await detalhe.getByLabel('Mover para outro dia').fill('2027-05-10');
  await detalhe.getByRole('button', { name: 'Mover', exact: true }).click();
  await esperarServidor(page, '2027-05-10', '2027-05-10', (itens) => itens.some((i) => i.title === 'Viagem'));
  const [viagem] = (await noServidor(page, '2027-05-10', '2027-05-12')).filter((i) => i.title === 'Viagem');
  expect(viagem.date).toBe('2027-05-10');
  expect(viagem.end_date).toBe('2027-05-12');
});

test('arrastar uma atividade para outro dia no mês', async ({ pagina: page }) => {
  await escrever(page, 'POST', '/activities', atividadeCorpo({ title: 'Mercado', date: '2027-05-17' }));
  await abrir(page, 'mes', '2027-05-17');
  await page.waitForLoadState('networkidle');
  const origem = page.getByRole('button', { name: /^17 de maio/ }).locator('.grade__arrasto', { hasText: 'Mercado' });
  await expect(origem).toBeVisible();
  const destino = page.getByRole('button', { name: /^19 de maio/ });
  // Passos de mouse explícitos: o arrasto HTML5 precisa de movimentos intermediários para disparar o soltar.
  await origem.hover();
  await page.mouse.down();
  const caixaDestino = await destino.boundingBox();
  if (!caixaDestino) throw new Error('dia de destino sem área visível');
  await page.mouse.move(caixaDestino.x + caixaDestino.width / 2, caixaDestino.y + caixaDestino.height / 2, { steps: 12 });
  await destino.hover();
  await page.mouse.up();
  await esperarServidor(page, '2027-05-19', '2027-05-19', (itens) => itens.some((i) => i.title === 'Mercado'));
});

test('post-it de dia e de semana', async ({ pagina: page }) => {
  // Textos únicos por execução: a conta é compartilhada entre as repetições do teste.
  const sufixo = Date.now().toString(36);
  const cartao = `Lembrar do cartão ${sufixo}`;
  const leve = `Semana leve ${sufixo}`;
  await abrir(page, 'dia', '2027-06-07');
  await page.getByRole('button', { name: '+ post-it' }).click();
  const papel = page.getByRole('dialog', { name: 'Novo post-it' });
  await papel.getByLabel('Texto do post-it').fill(cartao);
  await papel.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Novo post-it' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText(cartao)).toBeVisible();

  await abrir(page, 'semana', '2027-06-07');
  await page.getByRole('button', { name: '+ post-it' }).click();
  await page.getByRole('dialog', { name: 'Novo post-it' }).getByLabel('Texto do post-it').fill(leve);
  await page.getByRole('dialog', { name: 'Novo post-it' }).getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText(leve)).toBeVisible();
  await expect
    .poll(async () => {
      const notas = (await (await page.request.get('/api/v1/notes?from=2027-06-07&to=2027-06-07')).json()) as Array<{ scope: string; text: string }>;
      return notas.some((n) => n.scope === 'week' && n.text === leve);
    })
    .toBe(true);
});

test('limite de 12 post-its no dia: a mensagem da API aparece no papel', async ({ pagina: page }) => {
  // Completa até 12 post-its do dia (a conta é compartilhada entre as repetições: conta o que já existe).
  const existentes = (await (await page.request.get('/api/v1/notes?from=2027-06-14&to=2027-06-14')).json()) as Array<{ scope: string }>;
  const dia = existentes.filter((n) => n.scope === 'day').length;
  for (let i = dia; i < 12; i += 1) {
    await escrever(page, 'POST', '/notes', { scope: 'day', date: '2027-06-14', text: `Nota ${i}` });
  }
  await abrir(page, 'dia', '2027-06-14');
  await page.getByRole('button', { name: '+ post-it' }).click();
  const papel = page.getByRole('dialog', { name: 'Novo post-it' });
  await papel.getByLabel('Texto do post-it').fill('Décimo terceiro');
  await papel.getByRole('button', { name: 'Guardar', exact: true }).click();
  const aviso = papel.getByRole('alert');
  await expect(aviso).toBeVisible();
  await expect(aviso).not.toHaveText('');
});

test('Hoje mantém a visão; voltar e recarregar mantêm visão e data; parâmetro inválido cai no padrão', async ({ pagina: page }) => {
  await abrir(page, 'semana', DIA_SEGUNDA);
  await page.locator('.caderno-topo__hoje').click();
  await expect(page).toHaveURL(/visao=semana/);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`data=${DIA_SEGUNDA}`));
  await page.reload();
  await expect(page).toHaveURL(new RegExp(`visao=semana.*data=${DIA_SEGUNDA}|data=${DIA_SEGUNDA}.*visao=semana`));
  await page.goto('/?visao=inventada&data=nao-e-data');
  await expect(page.getByRole('button', { name: 'Mês', exact: true, pressed: true })).toBeVisible();
});

test('busca abre o dia do resultado', async ({ pagina: page }) => {
  await escrever(page, 'POST', '/activities', atividadeCorpo({ title: 'Buscavel Quartzo', date: '2027-07-12' }));
  await abrir(page, 'mes', '2027-07-12');
  await page.getByRole('searchbox').fill('Quartzo');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await page.locator('.busca__item', { hasText: 'Buscavel Quartzo' }).click();
  await expect(page).toHaveURL(/visao=dia/);
  await expect(page).toHaveURL(/data=2027-07-12/);
});

test('isolamento: outro usuário não vê as atividades desta conta', async ({ pagina: page, browser }) => {
  await escrever(page, 'POST', '/activities', atividadeCorpo({ title: 'Segredo da Ana', date: '2027-08-20' }));
  // Conta 3 é reservada para este teste (os workers usam 0 a 2).
  const outra = contaPorIndice(3);
  const contexto = await browser.newContext({ storageState: outra.estado, viewport: { width: 1366, height: 768 }, extraHTTPHeaders: { 'X-Forwarded-For': outra.ip } });
  const bruno = await contexto.newPage();
  await bruno.goto('/?visao=dia&data=2027-08-20');
  await expect(bruno.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();
  await expect(bruno.getByText('Segredo da Ana')).toHaveCount(0);
  expect(await noServidor(bruno, '2027-01-01', '2027-12-31')).toEqual([]);
  await contexto.close();
});

test('layout sem rolagem horizontal em 375, 768, 1366 e 1920 px', async ({ pagina: page }) => {
  const vig = vigiar(page);
  await abrir(page, 'mes', DIA_SEGUNDA);
  for (const [largura, altura] of [
    [375, 812],
    [768, 1024],
    [1366, 768],
    [1920, 1080],
  ] as const) {
    await page.setViewportSize({ width: largura, height: altura });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth))
      .toBe(true);
    const estouros = await page.evaluate(() => {
      const largura = document.documentElement.clientWidth;
      return Array.from(document.querySelectorAll<HTMLElement>('body *'))
        .filter((el) => el.getBoundingClientRect().right > largura + 1 && !el.closest('.abas, .ilustracao'))
        .slice(0, 8)
        .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 50)}`);
    });
    expect(estouros, `além de ${largura}px`).toEqual([]);
  }
  await semRolagemHorizontal(page);
  conferir(vig);
});

test('amostra continua funcionando, sem sessão, com os componentes compartilhados', async ({ pagina: page }) => {
  const vig = vigiar(page);
  await page.goto('/amostra');
  await expect(page.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mês', exact: true, pressed: true })).toBeVisible();
  await page.getByRole('button', { name: 'Nova tarefa' }).click();
  await expect(page.getByRole('dialog', { name: 'Nova tarefa' })).toBeVisible();
  await page.keyboard.press('Escape');
  conferir(vig);
});

// ----- Acabamento: cabeçalho único, tela cheia no computador, celular compacto, remonte e post-it do tempo -----

test('cabeçalho único: uma barra com menu Conta (Perfil, Categorias e Sair; Convites só para admin)', async ({ pagina: page }) => {
  await abrir(page, 'mes', DIA_SEGUNDA);
  await expect(page.getByRole('navigation', { name: 'Principal' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Conta', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Perfil', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Categorias', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sair', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Convites', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('link', { name: 'Perfil', exact: true })).toHaveCount(0);
});

test('caderno inteiro cabe na tela sem rolar a página (1024 a 2560 px)', async ({ pagina: page }) => {
  for (const [largura, altura] of [
    [1024, 768],
    [1366, 768],
    [1440, 900],
    [1920, 1080],
    [2560, 1440],
  ] as const) {
    await page.setViewportSize({ width: largura, height: altura });
    await abrir(page, 'mes', DIA_SEGUNDA);
    // Espera a entrada do caderno (ela desloca 10 px enquanto roda): a medida é a da página em repouso.
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const medidas = await page.evaluate(() => ({
      rolagem: document.documentElement.scrollHeight,
      altura: window.innerHeight,
      abasEmBaixo: Math.max(...[...document.querySelectorAll('.abas .aba')].map((aba) => aba.getBoundingClientRect().bottom)),
      abas: document.querySelectorAll('.abas .aba').length,
    }));
    expect(medidas.rolagem, `rolagem em ${largura}x${altura}`).toBeLessThanOrEqual(medidas.altura);
    expect(medidas.abasEmBaixo, `abas em ${largura}x${altura}`).toBeLessThanOrEqual(medidas.altura);
    expect(medidas.abas).toBe(12);
  }
});

test('clicar num dia do mês não remonta a página esquerda (mantém o nó e o foco)', async ({ pagina: page }) => {
  await abrir(page, 'mes', DIA_SEGUNDA);
  await page.locator('.pagina-esquerda').evaluate((el) => el.setAttribute('data-marca', 'mesma'));
  const dia = page.getByRole('button', { name: /^10 de março/ });
  await dia.click();
  await expect(page).toHaveURL(/data=2027-03-10/);
  await expect(dia).toBeFocused();
  await expect(page.locator('.pagina-esquerda')).toHaveAttribute('data-marca', 'mesma');
});

test('post-it do tempo aparece só no dia da previsão (previsão e cidade fictícias)', async ({ pagina: page }) => {
  const cidade = { name: 'Cidade Teste', region: 'Região Teste', country: 'Brasil' };
  await page.route('**/api/v1/auth/me', async (rota) => {
    const resposta = await rota.fetch();
    const usuario = (await resposta.json()) as Record<string, unknown>;
    await rota.fulfill({ response: resposta, json: { ...usuario, city: cidade } });
  });
  await page.route('**/api/v1/weather/forecast', (rota) =>
    rota.fulfill({
      json: {
        city: cidade,
        updated_at: '2027-03-08T06:00:00Z',
        stale: false,
        days: [
          { date: DIA_SEGUNDA, min: 18, max: 27, rain_probability: 20, code: 2, summary: 'Parcialmente nublado' },
          { date: '2027-03-09', min: 10, max: 33, rain_probability: 70, code: 95, summary: 'Tempestade à tarde' },
        ],
      },
    }),
  );
  await abrir(page, 'mes', DIA_SEGUNDA);
  const postIt = page.getByRole('complementary', { name: 'Previsão do tempo em Cidade Teste' });
  await expect(postIt).toBeVisible();
  await expect(postIt).toContainText('08/03');
  await expect(postIt).toContainText('Parcialmente nublado');

  await page.getByRole('button', { name: /^9 de março/ }).click();
  await expect(postIt).toContainText('Tempestade à tarde');
  await expect(postIt).toContainText('09/03');
  // Trovoada é a condição mais importante do dia: a dica útil vem dela.
  await expect(postIt).toContainText(/Trovoada/);

  await page.getByRole('button', { name: /^10 de março/ }).click();
  await expect(page.getByRole('complementary', { name: 'Previsão do tempo em Cidade Teste' })).toHaveCount(0);
  // Fora do alcance da previsão, o caderno não mostra post-it do tempo (nem convite).
  await expect(page.getByRole('complementary', { name: 'Previsão do tempo em Cidade Teste' })).toHaveCount(0);
});

test.describe('celular: cabeçalho compacto', () => {
  test('controles até 130 px, mês selecionado visível na faixa e busca só ao abrir', async ({ pagina: page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await abrir(page, 'mes', '2027-09-06');
    const paginas = await page.locator('.livro__paginas').boundingBox();
    expect(paginas?.y ?? 999).toBeLessThanOrEqual(130);

    const lupa = await page.getByRole('button', { name: 'Buscar atividades' }).boundingBox();
    expect(lupa?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(lupa?.width ?? 0).toBeGreaterThanOrEqual(44);
    await expect(page.locator('.caderno-topo__busca')).toBeHidden();
    await page.getByRole('button', { name: 'Buscar atividades' }).click();
    await expect(page.locator('.caderno-topo__busca')).toBeVisible();

    await expect(page.locator('.caderno-topo__hoje')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Conta', exact: true })).toBeVisible();
    await expect(page.locator('.abas .aba[aria-pressed="true"]')).toBeInViewport();
  });
});

// ----- Busca: o resultado leva ao dia e centraliza o item na tela -----

const DIA_BUSCA = '2027-09-14';

/** Distância, em px, entre o centro do item e o centro da área visível (contêiner interno ou janela). */
async function distanciaDoCentro(page: Page, id: string): Promise<number> {
  return page.evaluate((idItem) => {
    const el = document.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(idItem)}"]`);
    if (!el) return Number.POSITIVE_INFINITY;
    const r = el.getBoundingClientRect();
    const centro = r.top + r.height / 2;
    let topo = 0;
    let fim = window.innerHeight;
    for (const barra of Array.from(document.querySelectorAll<HTMLElement>('.caderno-topo, .abas, .visoes'))) {
      const pos = getComputedStyle(barra).position;
      const b = barra.getBoundingClientRect();
      if ((pos !== 'fixed' && pos !== 'sticky') || b.height === 0) continue;
      if (b.top > window.innerHeight / 2) fim = Math.min(fim, b.top);
      else if (b.top <= 1 && b.bottom > 0) topo = Math.max(topo, b.bottom);
    }
    let area: HTMLElement | null = el.parentElement;
    while (area && area !== document.body && area !== document.documentElement) {
      const eixo = getComputedStyle(area).overflowY;
      if ((eixo === 'auto' || eixo === 'scroll') && area.scrollHeight > area.clientHeight) break;
      area = area.parentElement;
    }
    if (area && area !== document.body && area !== document.documentElement) {
      const a = area.getBoundingClientRect();
      topo = Math.max(topo, a.top);
      fim = Math.min(fim, a.bottom);
    }
    return Math.abs(centro - (topo + fim) / 2);
  }, id);
}

/** Espera o centro chegar perto do meio da área (a rolagem é suave, então isso leva um instante). */
async function esperarCentralizado(page: Page, id: string, tolerancia = 24) {
  await expect
    .poll(() => distanciaDoCentro(page, id), { timeout: 5_000 })
    .toBeLessThanOrEqual(tolerancia);
}

/** Verdadeiro quando o item inteiro cabe na área visível (contêiner interno ou janela, sem as barras). */
async function itemInteiroVisivel(page: Page, id: string): Promise<boolean> {
  return page.evaluate((idItem) => {
    const el = document.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(idItem)}"]`);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    let topo = 0;
    let fim = window.innerHeight;
    for (const barra of Array.from(document.querySelectorAll<HTMLElement>('.caderno-topo, .abas, .visoes'))) {
      const pos = getComputedStyle(barra).position;
      const b = barra.getBoundingClientRect();
      if ((pos !== 'fixed' && pos !== 'sticky') || b.height === 0) continue;
      if (b.top > window.innerHeight / 2) fim = Math.min(fim, b.top);
      else if (b.top <= 1 && b.bottom > 0) topo = Math.max(topo, b.bottom);
    }
    let area: HTMLElement | null = el.parentElement;
    while (area && area !== document.body && area !== document.documentElement) {
      const eixo = getComputedStyle(area).overflowY;
      if ((eixo === 'auto' || eixo === 'scroll') && area.scrollHeight > area.clientHeight) break;
      area = area.parentElement;
    }
    if (area && area !== document.body && area !== document.documentElement) {
      const a = area.getBoundingClientRect();
      topo = Math.max(topo, a.top);
      fim = Math.min(fim, a.bottom);
    }
    return r.top >= topo - 1 && r.bottom <= fim + 1;
  }, id);
}

/** Espera o item inteiro cair dentro da área visível (perto do começo ou do fim do dia ele não vai ao centro). */
async function esperarInteiroVisivel(page: Page, id: string) {
  await expect.poll(() => itemInteiroVisivel(page, id), { timeout: 5_000 }).toBe(true);
}

/** Verdadeiro quando o elemento no centro do item é o próprio item (nada da tela o cobre). */
async function nadaCobreItem(page: Page, id: string): Promise<boolean> {
  return page.evaluate((idItem) => {
    const el = document.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(idItem)}"]`);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const topo = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return topo !== null && el.contains(topo);
  }, id);
}

async function buscarEAbrirResultado(page: Page, texto: string) {
  await page.getByRole('searchbox').fill(texto);
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await page.locator('.busca__item', { hasText: texto }).click();
  // Ao escolher, a lista fecha: não pode cobrir a atividade centralizada.
  await expect(page.locator('.busca__lista')).toBeHidden();
  await expect(page.getByRole('searchbox')).toHaveValue(texto);
}

test.describe('busca centraliza o item (1366x768)', () => {
  test('23:00 vai para o centro, mesmo sendo o dia de hoje (a hora atual não vence)', async ({ pagina: page }) => {
    // Relógio do navegador em 08:00 do dia da atividade: a rolagem para "agora" não pode ganhar da busca.
    await page.clock.setFixedTime(new Date(`${DIA_BUSCA}T08:00:00`));
    const corpo = atividadeCorpo({ title: 'Tarde Noite Jade', date: DIA_BUSCA, start_time: '23:00', end_time: '23:30' });
    const criada = (await escrever(page, 'POST', '/activities', corpo)) as { id: number };
    await abrir(page, 'mes', DIA_BUSCA);
    await buscarEAbrirResultado(page, 'Tarde Noite Jade');
    await expect(page).toHaveURL(new RegExp(`visao=dia.*data=${DIA_BUSCA}|data=${DIA_BUSCA}.*visao=dia`));
    const id = `${criada.id}||${DIA_BUSCA}`;
    await expect(page.locator(`[data-item-id="${id}"]`)).toBeVisible();
    // 23:00 é o fim do dia: não tem como ir ao centro; o item precisa ficar inteiro na tela.
    await esperarInteiroVisivel(page, id);
    await expect(page.locator(`[data-item-id="${id}"]`)).toHaveClass(/item-destaque/);
    await expect(page.locator(`[data-item-id="${id}"] button`).first()).toBeFocused();
    expect(await nadaCobreItem(page, id)).toBe(true);
    await capturar(page, 'busca-1366x768-23h.png');
  });

  test('12:00 (meio do dia) fica no centro', async ({ pagina: page }) => {
    const dia = '2027-09-17';
    const criada = (await escrever(page, 'POST', '/activities', atividadeCorpo({ title: 'Almoco Quartzo', date: dia, start_time: '12:00', end_time: '12:30' }))) as { id: number };
    await abrir(page, 'mes', dia);
    await buscarEAbrirResultado(page, 'Almoco Quartzo');
    await esperarCentralizado(page, `${criada.id}||${dia}`);
  });

  test('05:00 (começo do dia) fica inteiro na tela, tão perto do centro quanto a rolagem permite', async ({ pagina: page }) => {
    const dia = '2027-09-15';
    const criada = (await escrever(page, 'POST', '/activities', atividadeCorpo({ title: 'Madrugada Rubi', date: dia, start_time: '05:00', end_time: '05:30' }))) as { id: number };
    await abrir(page, 'mes', dia);
    await buscarEAbrirResultado(page, 'Madrugada Rubi');
    await esperarInteiroVisivel(page, `${criada.id}||${dia}`);
  });

  test('sem hora, numa lista longa, centraliza na lista; clicar de novo centraliza outra vez', async ({ pagina: page }) => {
    const dia = '2027-09-16';
    const ids: number[] = [];
    for (let n = 1; n <= 14; n += 1) {
      const criada = (await escrever(page, 'POST', '/activities', atividadeCorpo({ title: `Lista Turmalina ${String(n).padStart(2, '0')}`, date: dia }))) as { id: number };
      ids.push(criada.id);
    }
    await abrir(page, 'mes', dia);
    await buscarEAbrirResultado(page, 'Lista Turmalina 09');
    const id = `${ids[8]}||${dia}`;
    await esperarCentralizado(page, id);

    // Rola para longe e clica de novo no mesmo resultado: centraliza outra vez.
    await page.evaluate(() => {
      for (const area of Array.from(document.querySelectorAll<HTMLElement>('*'))) {
        if (area.scrollTop > 0) area.scrollTop = 0;
      }
      window.scrollTo(0, 0);
    });
    // A lista fechou ao escolher; focar o campo a reabre e o clique de novo centraliza outra vez.
    await page.getByRole('searchbox').focus();
    await expect(page.locator('.busca__lista')).toBeVisible();
    await page.locator('.busca__item', { hasText: 'Lista Turmalina 09' }).click();
    await esperarCentralizado(page, id);
    expect(await nadaCobreItem(page, id)).toBe(true);
  });

  test('vários dias: o resultado abre o primeiro dia; voltar no navegador retorna ao mês', async ({ pagina: page }) => {
    const inicio = '2027-09-20';
    await escrever(page, 'POST', '/activities', atividadeCorpo({ title: 'Viagem Opala', date: inicio, end_date: '2027-09-23' }));
    await abrir(page, 'mes', inicio);
    await buscarEAbrirResultado(page, 'Viagem Opala');
    await expect(page).toHaveURL(new RegExp(`data=${inicio}`));
    await page.goBack();
    await expect(page).toHaveURL(/visao=mes/);
  });
});

test.describe('busca centraliza o item (375x812)', () => {
  test('23:00 e 05:00 ficam inteiros na área visível no celular', async ({ pagina: page }) => {
    // O contexto da fixture abre em 1366 px; aqui o celular é o tamanho da tela.
    await page.setViewportSize({ width: 375, height: 812 });
    const dia = '2027-09-18';
    const tarde = (await escrever(page, 'POST', '/activities', atividadeCorpo({ title: 'Noite Safira', date: dia, start_time: '23:00', end_time: '23:30' }))) as { id: number };
    const cedo = (await escrever(page, 'POST', '/activities', atividadeCorpo({ title: 'Manha Safira', date: dia, start_time: '05:00', end_time: '05:30' }))) as { id: number };
    await abrir(page, 'mes', dia);
    await page.getByRole('button', { name: 'Buscar atividades' }).click();
    await buscarEAbrirResultado(page, 'Noite Safira');
    await esperarInteiroVisivel(page, `${tarde.id}||${dia}`);
    expect(await nadaCobreItem(page, `${tarde.id}||${dia}`)).toBe(true);
    await capturar(page, 'busca-375x812-23h.png');

    if (!(await page.getByRole('searchbox').isVisible())) {
      await page.getByRole('button', { name: /Buscar atividades|Fechar busca/ }).click();
    }
    await buscarEAbrirResultado(page, 'Manha Safira');
    await esperarInteiroVisivel(page, `${cedo.id}||${dia}`);
    expect(await nadaCobreItem(page, `${cedo.id}||${dia}`)).toBe(true);
  });
});

// ----- Post-it do tempo: dica útil e bem-humorada, em 5 condições (previsão fictícia) -----

const CIDADE_DICAS = { name: 'Cidade Dicas', region: 'Região Dicas', country: 'Brasil' };

/** Dia da previsão com os campos novos; o que não for dado fica como a fonte devolve (null). */
function diaPrevisao(parcial: Record<string, unknown>) {
  return {
    min: 18, max: 26, rain_probability: 10, code: 1, summary: 'Predominantemente limpo',
    apparent_max: null, apparent_min: null, humidity_mean: null, humidity_min: null, uv_max: null,
    precipitation_sum: null, wind_gust_max: null, sunrise: null, sunset: null,
    ...parcial,
  };
}

async function mockarPrevisaoDica(page: Page, data: string, dia: Record<string, unknown>) {
  await page.route('**/api/v1/auth/me', async (rota) => {
    const resposta = await rota.fetch();
    const usuario = (await resposta.json()) as Record<string, unknown>;
    await rota.fulfill({ response: resposta, json: { ...usuario, city: CIDADE_DICAS } });
  });
  await page.route('**/api/v1/weather/forecast', (rota) =>
    rota.fulfill({
      json: { city: CIDADE_DICAS, updated_at: '2027-04-05T06:00:00Z', stale: false, days: [{ date: data, ...dia }] },
    }),
  );
}

test.describe('post-it do tempo: dicas por condição', () => {
  // util: começos aceitos da dica útil (a escolha é estável no dia, mas depende da data e da cidade).
  const casos: Array<{ nome: string; data: string; dia: Record<string, unknown>; util: string[]; humor: boolean }> = [
    {
      nome: 'trovoada',
      data: '2027-04-10',
      dia: diaPrevisao({ code: 95, min: 22, max: 31, rain_probability: 90, precipitation_sum: 25, uv_max: 7, humidity_min: 45, humidity_mean: 75, apparent_max: 38 }),
      util: ['Trovoada prevista', 'Trovoada: desligue'],
      humor: true,
    },
    {
      nome: 'calor-extremo-ar-seco',
      data: '2027-04-11',
      dia: diaPrevisao({ code: 0, min: 24, max: 37, rain_probability: 0, humidity_min: 18, humidity_mean: 35, uv_max: 11, apparent_max: 42, wind_gust_max: 30 }),
      util: ['Calor extremo', 'Calor forte'],
      humor: true,
    },
    {
      nome: 'geada-frio',
      data: '2027-04-12',
      dia: diaPrevisao({ code: 0, min: 1, max: 14, rain_probability: 5, humidity_min: 55, uv_max: 2, apparent_max: 13 }),
      util: ['Geada possível', 'Madrugada gelada'],
      humor: true,
    },
    {
      nome: 'chuva-forte',
      data: '2027-04-13',
      dia: diaPrevisao({ code: 63, min: 17, max: 22, rain_probability: 95, precipitation_sum: 18, humidity_mean: 88, uv_max: 1, wind_gust_max: 35 }),
      util: ['Chuva de muito volume', 'Volume alto de chuva'],
      humor: true,
    },
    {
      nome: 'dia-ameno-por-do-sol',
      data: '2027-04-14',
      dia: diaPrevisao({ code: 1, min: 16, max: 26, rain_probability: 10, humidity_min: 55, uv_max: 5, sunset: '2027-04-14T18:12' }),
      util: ['Pôr do sol hoje', 'Para ver o pôr do sol'],
      humor: true,
    },
  ];

  for (const caso of casos) {
    test(`dica útil e bem-humorada: ${caso.nome}`, async ({ pagina: page }) => {
      await mockarPrevisaoDica(page, caso.data, caso.dia);
      await abrir(page, 'dia', caso.data);
      const postIt = page.getByRole('complementary', { name: `Previsão do tempo em ${CIDADE_DICAS.name}` });
      await expect(postIt).toBeVisible();
      await expect(postIt.getByText('Dica útil', { exact: true })).toBeVisible();
      await expect(postIt).toContainText(new RegExp(caso.util.join('|')));
      if (caso.humor) await expect(postIt.getByText('Para rir', { exact: true })).toBeVisible();
      await capturar(page, `postit-${caso.nome}.png`);
    });
  }

  test('"Outra dica" troca a escolha do dia', async ({ pagina: page }) => {
    await mockarPrevisaoDica(page, '2027-04-15', diaPrevisao({ code: 0, min: 20, max: 31, rain_probability: 0, uv_max: 3, humidity_min: 50 }));
    await abrir(page, 'dia', '2027-04-15');
    const postIt = page.getByRole('complementary', { name: `Previsão do tempo em ${CIDADE_DICAS.name}` });
    const antes = await postIt.locator('.postit-tempo__lembrete').textContent();
    let trocou = false;
    for (let i = 0; i < 4 && !trocou; i += 1) {
      await postIt.getByRole('button', { name: 'Outra dica' }).click();
      trocou = (await postIt.locator('.postit-tempo__lembrete').textContent()) !== antes;
    }
    expect(trocou).toBe(true);
  });
});
