// Notas do diário no caderno real, na página /notas e no Perfil, e a correção da visão Ano.
// Cada teste usa datas próprias (2028) para não se misturar com os outros do mesmo usuário.
import { test, expect, escrever, contaPorIndice, capturar } from './caderno.fixtures';
import { semRolagemHorizontal, vigiar, conferir } from './vigia';
import type { Page, TestInfo } from '@playwright/test';

/** Viewport por projeto: o caderno fixture fixa 1366x768, então cada tamanho ajusta a janela aqui. */
async function ajustarJanela(pagina: Page, info: TestInfo) {
  if (info.project.name === 'diario-celular') await pagina.setViewportSize({ width: 390, height: 844 });
  if (info.project.name === 'diario-tablet') await pagina.setViewportSize({ width: 810, height: 1080 });
}

async function abrir(pagina: Page, visao: string, data: string) {
  await pagina.goto(`/?visao=${visao}&data=${data}`);
  await expect(pagina.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();
}

/** Escreve uma nota pelo botão Nota, no dia da URL, e espera a folha sair. */
async function escreverNota(pagina: Page, titulo: string, corpo: string) {
  await pagina.getByRole('button', { name: 'Nota', exact: true }).click();
  await pagina.getByLabel('Título da nota').fill(titulo);
  await pagina.getByLabel('Texto da nota').fill(corpo);
  await pagina.getByRole('button', { name: 'Salvar nota' }).click();
  await expect(pagina.getByLabel('Texto da nota')).toHaveCount(0);
}

/** Cria nota pela API; com o limite de escritas por minuto (429), espera e tenta de novo. */
async function criarNota(pagina: Page, dados: Record<string, unknown>) {
  for (let tentativa = 0; ; tentativa += 1) {
    try {
      return await escrever(pagina, 'POST', '/diary', dados);
    } catch (erro) {
      if (tentativa >= 8 || !String(erro).includes('429')) throw erro;
      await pagina.waitForTimeout(8_000);
    }
  }
}

const linkDaNota = (pagina: Page, titulo: string) => pagina.locator('.diario-link', { hasText: titulo });

/** Marca curta e única por teste: os textos de um mesmo usuário não se misturam entre execuções. */
const marca = () => `m${Date.now().toString(36).slice(-6)}`;

test('criar, ver o link no dia, sumir em outro dia, ler, editar e excluir', async ({ pagina: page }, info) => {
  await ajustarJanela(page, info);
  // Título com marca própria: os projetos dividem a conta do worker, então as notas se acumulam entre eles.
  const titulo = `Passeio ${marca()}`;
  await abrir(page, 'dia', '2028-03-10');
  await escreverNota(page, titulo, 'Fomos cedo.\nVoltamos com fome.');
  await expect(linkDaNota(page, titulo)).toBeVisible();
  await capturar(page, `diario-link-${info.project.name}.png`);

  await abrir(page, 'dia', '2028-03-11');
  await expect(linkDaNota(page, titulo)).toHaveCount(0);

  await abrir(page, 'dia', '2028-03-10');
  await linkDaNota(page, titulo).click();
  const leitura = page.locator('.diario-leitura');
  await expect(leitura.getByRole('heading', { name: titulo })).toBeVisible();
  // Quebras de linha preservadas: o corpo guarda o \n digitado.
  expect(await leitura.locator('.diario-leitura__corpo').evaluate((el) => el.textContent ?? '')).toContain('Fomos cedo.\nVoltamos com fome.');

  await leitura.getByRole('button', { name: 'Editar', exact: true }).click();
  await page.getByLabel('Título da nota').fill(`${titulo} (editado)`);
  await page.getByRole('button', { name: 'Salvar nota' }).click();
  await expect(page.locator('.diario-leitura').getByRole('heading', { name: `${titulo} (editado)` })).toBeVisible();

  await page.locator('.diario-leitura').getByRole('button', { name: 'Excluir', exact: true }).click();
  await page.getByRole('dialog', { name: 'Excluir nota' }).getByRole('button', { name: 'Excluir', exact: true }).click();
  await expect(linkDaNota(page, `${titulo} (editado)`)).toHaveCount(0);
});

test('Semana mostra as notas dos sete dias em ordem de calendário', async ({ pagina: page }, info) => {
  await ajustarJanela(page, info);
  // Três notas numa mesma semana, criadas fora de ordem; a Semana tem de listar pela data.
  const m = marca();
  await criarNota(page, { date: '2028-05-17', title: `Quinta ${m}`, body: 'Quinta' });
  await criarNota(page, { date: '2028-05-15', title: `Terça ${m}`, body: 'Terça' });
  await criarNota(page, { date: '2028-05-15', title: `Terça, segunda nota ${m}`, body: 'Terça 2' });
  await abrir(page, 'semana', '2028-05-16');
  const deste = page.locator('.diario-link', { hasText: m });
  await expect(deste).toHaveCount(3);
  const titulos = await deste.locator('.diario-link__texto').allTextContents();
  expect(titulos).toEqual([`Terça ${m}`, `Terça, segunda nota ${m}`, `Quinta ${m}`]);
});

test('texto não salvo pede confirmação e Cancelar mantém o que foi escrito', async ({ pagina: page }, info) => {
  await ajustarJanela(page, info);
  await abrir(page, 'dia', '2028-06-02');
  await page.getByRole('button', { name: 'Nota', exact: true }).click();
  await page.getByLabel('Título da nota').fill('Rascunho que não pode sumir');
  await page.keyboard.press('Escape');
  const dialogo = page.getByRole('dialog', { name: 'Descartar a nota' });
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByLabel('Título da nota')).toHaveValue('Rascunho que não pode sumir');

  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Descartar a nota' }).getByRole('button', { name: 'Descartar' }).click();
  await expect(page.getByLabel('Título da nota')).toHaveCount(0);
});

test('erro ao salvar mostra a mensagem e mantém o texto na folha', async ({ pagina: page }, info) => {
  await ajustarJanela(page, info);
  await abrir(page, 'dia', '2028-07-04');
  await page.route('**/api/v1/diary', (rota) => (rota.request().method() === 'POST' ? rota.fulfill({ status: 500, json: { error: { code: 'INTERNAL_ERROR', message: '' } } }) : rota.continue()));
  await page.getByRole('button', { name: 'Nota', exact: true }).click();
  await page.getByLabel('Título da nota').fill('Nota que falhou');
  await page.getByLabel('Texto da nota').fill('Este texto não pode sumir.');
  await page.getByRole('button', { name: 'Salvar nota' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Erro interno' })).toBeVisible();
  await expect(page.getByLabel('Texto da nota')).toHaveValue('Este texto não pode sumir.');
  await page.unroute('**/api/v1/diary');
});

test('lista com muitas notas pagina, vira a página e guarda o número na URL', async ({ pagina: page }, info) => {
  // Muitas escritas seguidas: o limite por minuto pode pedir uma espera.
  test.setTimeout(150_000);
  await ajustarJanela(page, info);
  // 25 notas em oito dias (o limite é de 20 por dia): a lista passa de uma página em todos os tamanhos.
  for (let nota = 1; nota <= 25; nota += 1) {
    const data = `2028-08-${String((nota % 8) + 1).padStart(2, '0')}`;
    await criarNota(page, { date: data, title: `Nota ${nota}`, body: 'Texto da nota.' });
  }
  await page.goto('/notas');
  await expect(page.getByRole('heading', { name: 'Notas', exact: true, level: 1 })).toBeVisible();
  await expect(page.locator('.diario-controles__texto')).toContainText('de');
  // Computador: duas páginas por vez. Celular e tablet de uma coluna: uma por vez.
  const duas = info.project.name === 'diario';
  await expect(page.locator('.diario-controles__texto')).toContainText(duas ? 'Páginas 1 e 2' : 'Página 1 de');
  await page.getByRole('button', { name: duas ? 'Próximas páginas' : 'Próxima página' }).click();
  await expect(page).toHaveURL(duas ? /pagina=3$/ : /pagina=2$/);
  const url = page.url();
  await page.reload();
  await expect(page).toHaveURL(url);
  await expect(page.locator('.diario-controles__texto')).toContainText(duas ? /Páginas? 3/ : 'Página 2 de');
});

test('o link Notas aparece no menu Conta e no Perfil', async ({ pagina: page }, info) => {
  await ajustarJanela(page, info);
  await abrir(page, 'mes', '2028-09-10');
  await page.getByRole('button', { name: 'Conta', exact: true }).click();
  const itens = await page.locator('.conta__menu a').allTextContents();
  expect(itens.indexOf('Notas')).toBe(itens.indexOf('Perfil') + 1);
  await page.locator('.conta__menu').getByRole('link', { name: 'Notas', exact: true }).click();
  await expect(page).toHaveURL(/\/notas$/);

  await page.goto('/perfil');
  await expect(page.getByRole('link', { name: 'Ver as notas' })).toBeVisible();
});

test('outra conta não vê as notas desta', async ({ pagina: page, browser }) => {
  await criarNota(page, { date: '2028-10-05', title: 'Segredo do diário', body: 'Ninguém mais lê.' });
  const outra = contaPorIndice(3);
  const contexto = await browser.newContext({ storageState: outra.estado, viewport: { width: 1366, height: 768 }, extraHTTPHeaders: { 'X-Forwarded-For': outra.ip } });
  const bruno = await contexto.newPage();
  await bruno.goto('/notas');
  await expect(bruno.getByText('Segredo do diário')).toHaveCount(0);
  const resposta = await bruno.request.get('/api/v1/diary');
  expect(await resposta.json()).not.toContainEqual(expect.objectContaining({ title: 'Segredo do diário' }));
  await contexto.close();
});

test('320 px: a folha e a lista cabem sem rolagem horizontal', async ({ pagina: page }) => {
  const vig = vigiar(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await abrir(page, 'dia', '2028-11-03');
  await page.getByRole('button', { name: 'Nota', exact: true }).click();
  await semRolagemHorizontal(page);
  await page.getByLabel('Título da nota').fill('Nota estreita');
  await semRolagemHorizontal(page);
  conferir(vig);
});

test('folha ocupa o papel em 810 x 1080', async ({ pagina: page }, info) => {
  await ajustarJanela(page, info);
  await abrir(page, 'dia', '2028-12-01');
  await page.getByRole('button', { name: 'Nota', exact: true }).click();
  const folha = await page.locator('.diario-editor').boundingBox();
  expect(folha, 'folha visível').not.toBeNull();
  expect(folha!.width).toBeGreaterThan(300);
  // offsetHeight ignora a animação de entrada: a pauta tem de preencher a página, não parar no meio.
  const [pauta, pagina] = await page.evaluate(() => ['.diario-folha--escrita', '.diario-editor'].map((s) => document.querySelector<HTMLElement>(s)!.offsetHeight));
  expect(pauta, 'pauta até o pé').toBeGreaterThan(pagina - 100);
  await semRolagemHorizontal(page);
});

test('Ano: tocar num dia mantém a visão, marca o dia e mostra as atividades dele', async ({ pagina: page }, info) => {
  await ajustarJanela(page, info);
  await abrir(page, 'ano', '2028-06-15');
  await page.getByRole('button', { name: /^20 de junho,/ }).click();
  await expect(page).toHaveURL(/visao=ano/);
  await expect(page).toHaveURL(/data=2028-06-20/);
  await expect(page.getByRole('button', { name: /^20 de junho,/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.pagina__titulo--data')).toContainText('20 de junho');
  if (info.project.name === 'diario-celular') await expect(page.locator('.pagina-direita').first()).toBeInViewport();
});

/** Texto de rascunho: a folha guarda enquanto a pessoa digita, e volta quando ela abre a nota do dia de novo. */
async function digitarNota(pagina: Page, titulo: string, corpo: string) {
  await pagina.getByRole('button', { name: 'Nota', exact: true }).click();
  await pagina.getByLabel('Título da nota').fill(titulo);
  await pagina.getByLabel('Texto da nota').fill(corpo);
  await pagina.waitForTimeout(700);
}

test('voltar do navegador entre dias pergunta antes de sair do texto não salvo', async ({ pagina: page }, info) => {
  await ajustarJanela(page, info);
  await abrir(page, 'dia', '2028-09-01');
  await page.getByRole('button', { name: 'Próximo dia' }).click();
  await digitarNota(page, 'Texto que não pode sumir', 'Corpo.');
  await page.goBack();
  const dialogo = page.getByRole('dialog', { name: 'Descartar a nota' });
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByLabel('Título da nota')).toHaveValue('Texto que não pode sumir');
});

test('recarregar a página recupera o que estava sendo escrito', async ({ pagina: page }, info) => {
  await ajustarJanela(page, info);
  await abrir(page, 'dia', '2028-09-02');
  await digitarNota(page, 'Rascunho do reload', 'Linha do rascunho.');
  page.once('dialog', (dialogo) => void dialogo.accept());
  await page.reload();
  await page.getByRole('button', { name: 'Nota', exact: true }).click();
  await expect(page.getByText('Recuperamos o que você estava escrevendo.')).toBeVisible();
  await expect(page.getByLabel('Título da nota')).toHaveValue('Rascunho do reload');
  await expect(page.getByLabel('Texto da nota')).toHaveValue('Linha do rascunho.');
});

test('rascunho não salvo aparece junto às notas do dia e reabre a folha', async ({ pagina: page }, info) => {
  await ajustarJanela(page, info);
  await abrir(page, 'dia', '2028-09-03');
  await digitarNota(page, 'Reabrir pelo item', 'Texto.');
  page.once('dialog', (dialogo) => void dialogo.accept());
  await page.reload();
  await page.getByRole('button', { name: /Rascunho não salvo/ }).click();
  await expect(page.getByLabel('Título da nota')).toHaveValue('Reabrir pelo item');
});

test('401 ao salvar: o texto continua no rascunho e volta quando a conta entra de novo', async ({ pagina: page }, info) => {
  await ajustarJanela(page, info);
  await abrir(page, 'dia', '2028-09-04');
  await page.route('**/api/v1/diary', (rota) => (rota.request().method() === 'POST' ? rota.fulfill({ status: 401, json: { error: { code: 'UNAUTHENTICATED', message: '' } } }) : rota.continue()));
  await digitarNota(page, 'Sessão expirou', 'Este texto não pode se perder.');
  await page.getByRole('button', { name: 'Salvar nota' }).click();
  await expect(page).toHaveURL(/\/entrar/);
  await page.unroute('**/api/v1/diary');
  await abrir(page, 'dia', '2028-09-04');
  await page.getByRole('button', { name: 'Nota', exact: true }).click();
  await expect(page.getByLabel('Título da nota')).toHaveValue('Sessão expirou');
  await expect(page.getByLabel('Texto da nota')).toHaveValue('Este texto não pode se perder.');
});

test('sair da conta de propósito apaga os rascunhos deste aparelho', async ({ pagina: page }, info) => {
  await ajustarJanela(page, info);
  await abrir(page, 'dia', '2028-09-05');
  await digitarNota(page, 'Vai sumir ao sair', 'Texto.');
  await page.getByRole('button', { name: 'Conta', exact: true }).click();
  await page.locator('.conta__menu').getByRole('button', { name: 'Sair', exact: true }).click();
  await page.getByRole('dialog', { name: 'Descartar a nota' }).getByRole('button', { name: 'Descartar' }).click();
  await expect(page).toHaveURL(/\/entrar/);
  const restos = await page.evaluate(() => Object.keys(window.localStorage).filter((chave) => chave.startsWith('caderno-de-bolso:rascunho-diario')).length);
  expect(restos).toBe(0);
});

test('com a folha aberta, os adesivos soltos da página não aparecem', async ({ pagina: page }, info) => {
  await ajustarJanela(page, info);
  await abrir(page, 'dia', '2028-09-06');
  await page.getByRole('button', { name: 'Nota', exact: true }).click();
  await expect(page.locator('.diario-editor')).toBeVisible();
  await expect(page.locator('[data-soltos-regiao="pagina-direita"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Adesivos', exact: true })).toHaveCount(0);
});

test('/notas: os controles de página ficam na tela sem rolagem, com notas que pedem paginação', async ({ pagina: page }, info) => {
  // Muitas escritas seguidas: o limite por minuto pode pedir uma espera.
  test.setTimeout(150_000);
  await ajustarJanela(page, info);
  // 25 notas: a API limita as escritas por minuto; o caso de 45 notas fica nas capturas.
  for (let nota = 1; nota <= 25; nota += 1) {
    await criarNota(page, { date: `2028-10-${String((nota % 9) + 1).padStart(2, '0')}`, title: `Nota ${marca()}-${nota}`, body: 'Texto.' });
  }
  await page.goto('/notas');
  await expect(page.locator('.diario-controles')).toBeVisible();
  const caixa = await page.locator('.diario-controles').boundingBox();
  const altura = page.viewportSize()?.height ?? 768;
  expect(caixa && caixa.y + caixa.height <= altura, 'controles de página dentro da tela').toBeTruthy();
  const rolagem = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  expect(rolagem, 'sem rolagem vertical').toBeLessThanOrEqual(2);
  await semRolagemHorizontal(page);
});

// Tamanhos em que tudo (folha, número e controles) cabe sem rolar; nos demais a página rola para alcançar o resto.
const CABEM_SEM_ROLAR = new Set(['390x844', '810x1080', '1366x768', '1080x810']);

test('/notas: em cada tamanho, todas as notas aparecem uma vez e cada linha fica dentro da folha', async ({ pagina: page }) => {
  test.setTimeout(400_000);
  const m = marca();
  for (let nota = 1; nota <= 25; nota += 1) {
    await criarNota(page, { date: `2028-11-${String((nota % 9) + 1).padStart(2, '0')}`, title: `${m} n${nota}`, body: 'Texto.' });
  }
  const tamanhos: Array<[number, number]> = [[320, 640], [360, 640], [390, 844], [412, 915], [780, 360], [810, 1080], [1080, 810], [1366, 768], [844, 390]];
  for (const [largura, altura] of tamanhos) {
    const rotulo = `${largura}x${altura}`;
    await page.setViewportSize({ width: largura, height: altura });
    await page.goto('/notas');
    await expect(page.locator('.diario-controles')).toBeVisible();
    await page.waitForTimeout(500);
    const vistas: string[] = [];
    for (let rodada = 0; rodada < 30; rodada += 1) {
      await page.waitForTimeout(950); // a virada de página termina antes de medir
      const dados = await page.evaluate((marcaTexto) => {
        const linhas = [...document.querySelectorAll('.diario-lista__linha')];
        const dentro = linhas.every((linha) => {
          const folha = linha.closest('.diario-folha--lista')?.getBoundingClientRect();
          const caixa = linha.getBoundingClientRect();
          return !folha || (caixa.top >= folha.top - 1 && caixa.bottom <= folha.bottom + 1);
        });
        const titulos = linhas.map((l) => l.querySelector('.diario-lista__titulo-nota')?.textContent ?? '').filter((t) => t.startsWith(marcaTexto));
        return { titulos, dentro };
      }, m);
      expect(dados.dentro, `${rotulo}: linhas dentro da folha`).toBeTruthy();
      vistas.push(...dados.titulos);
      const proxima = page.getByRole('button', { name: /^Próxim/ });
      if (await proxima.isDisabled()) break;
      await proxima.click();
    }
    // Cada nota aparece exatamente uma vez na soma das páginas.
    const contagem = new Map<string, number>();
    for (const titulo of vistas) contagem.set(titulo, (contagem.get(titulo) ?? 0) + 1);
    expect(contagem.size, `${rotulo}: notas distintas`).toBe(25);
    expect([...contagem.values()].every((n) => n === 1), `${rotulo}: nenhuma nota repetida`).toBeTruthy();

    // Número da página e controles: sem rolar nos tamanhos que devem caber; nos outros, a página rola até eles.
    await page.evaluate(() => window.scrollTo(0, 0));
    const numeroVisivel = await page.evaluate(() => {
      const n = [...document.querySelectorAll('.diario-folha__numero')].find((el) => el.textContent?.trim());
      if (!n) return false;
      const b = n.getBoundingClientRect();
      return b.height > 0 && b.bottom <= window.innerHeight + 1;
    });
    if (CABEM_SEM_ROLAR.has(rotulo)) {
      expect(numeroVisivel, `${rotulo}: número da página visível sem rolar`).toBeTruthy();
      const controles = await page.locator('.diario-controles').boundingBox();
      expect(controles && controles.y + controles.height <= altura + 1, `${rotulo}: controles visíveis sem rolar`).toBeTruthy();
      const rolagem = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
      expect(rolagem, `${rotulo}: sem rolagem vertical`).toBeLessThanOrEqual(2);
    } else {
      await page.locator('.diario-controles').scrollIntoViewIfNeeded();
      await expect(page.locator('.diario-controles')).toBeVisible();
    }
    await semRolagemHorizontal(page);
  }
});

test('/notas: a barra do topo fica igual à de /perfil (marca à esquerda, links à direita)', async ({ pagina: page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const medir = async (caminho: string) => {
    await page.goto(caminho);
    await expect(page.locator('.cabecalho')).toBeVisible();
    const marca = await page.locator('.cabecalho__marca').boundingBox();
    const links = await page.locator('.cabecalho__nav a, .cabecalho__nav button').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().right));
    return { esquerda: marca?.x ?? -1, direita: Math.max(...links) };
  };
  const perfil = await medir('/perfil');
  const notas = await medir('/notas');
  expect(Math.abs(notas.esquerda - perfil.esquerda), 'marca na mesma posição').toBeLessThanOrEqual(2);
  expect(Math.abs(notas.direita - perfil.direita), 'links na mesma posição').toBeLessThanOrEqual(2);
});
