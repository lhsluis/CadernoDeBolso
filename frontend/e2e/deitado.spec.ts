// Celular e tablet deitados: topo compacto, sem rolagem lateral, espelho do cabeçalho escondido abaixo de 1024 px,
// e a Semana numa linha só (sete colunas de mesma largura e mesma altura de topo). Em 1366 px o espelho continua.
// Capturas (CAPTURAS_DIR): npm run e2e:rapido -- --project=deitado, com CAPTURAS_DIR apontando para uma pasta.
import type { Page } from '@playwright/test';
import path from 'node:path';
import { expect, test, escrever, capturar, noServidor } from './caderno.fixtures';
import { PASTA_CAPTURAS } from './ambiente';

const DIA = '2027-09-06';
const DEITADOS = [
  { nome: '568x320', largura: 568, altura: 320 },
  { nome: '667x375', largura: 667, altura: 375 },
  { nome: '844x390', largura: 844, altura: 390 },
  { nome: '932x430', largura: 932, altura: 430 },
] as const;
const VISOES = ['mes', 'semana', 'dia', 'ano'] as const;

function atividadeCorpo(parcial: Record<string, unknown>) {
  return {
    title: 'Tarefa',
    note: '',
    date: DIA,
    end_date: null,
    start_time: null,
    end_time: null,
    category_id: null,
    color: null,
    recurrence: null,
    ...parcial,
  };
}

test.describe('deitado', () => {
  test.beforeEach(async ({ pagina: page }) => {
    // Uma tarefa em cada dia da semana de 2027-09-05 a 2027-09-11 (domingo a sábado), com títulos de tamanhos diferentes.
    const titulos = ['Aula de violão', 'Pagar a conta de luz', 'Consulta de rotina', 'Regar as samambaias', 'Reunião com a equipe', 'Caminhada', 'Comprar pão'];
    for (let i = 0; i < 7; i += 1) {
      const data = `2027-09-${String(5 + i).padStart(2, '0')}`;
      await escrever(page, 'POST', '/activities', atividadeCorpo({ title: titulos[i], date: data }));
    }
  });

  for (const tela of DEITADOS) {
    for (const visao of VISOES) {
      test(`${tela.nome} deitado, visão ${visao}: sem rolagem lateral, espelho escondido, conteúdo no alto`, async ({ pagina: page }) => {
        await page.setViewportSize({ width: tela.largura, height: tela.altura });
        await page.goto(`/?visao=${visao}&data=${DIA}`);
        await expect(page.locator('.livro')).toBeVisible();
        await expect(page.locator('.pagina__titulo').first()).toBeVisible();

        // Espera as entradas e a virada de página (animações de abertura) acabarem antes de medir.
        await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
        const rolagemLateral = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(rolagemLateral, 'rolagem horizontal').toBeLessThanOrEqual(0);

        // Espelho do cabeçalho: escondido abaixo de 1024 px (as duas páginas nunca ficam empilhadas com ele no meio).
        await expect(page.locator('.pagina__cabecalho--espelho')).toBeHidden();

        // Faixa da estação em cima, na largura quase toda da página; o título vem logo abaixo dela.
        const faixa = await page.locator('.pagina-esquerda > .pagina__cabecalho .ilustracao').first().boundingBox();
        const paginas = await page.locator('.livro__paginas').boundingBox();
        expect(faixa, 'faixa da estação visível').not.toBeNull();
        expect(faixa!.width, 'faixa quase da largura da página').toBeGreaterThanOrEqual(paginas!.width * 0.85);

        // Conteúdo (título da página) começa na primeira tela, abaixo da faixa.
        const titulo = await page.locator('.pagina__titulo').first().boundingBox();
        expect(titulo, 'título visível').not.toBeNull();
        expect(faixa!.y + faixa!.height, 'faixa acima do título').toBeLessThanOrEqual(titulo!.y + 1);
        expect(titulo!.y, 'título na primeira tela').toBeLessThan(tela.altura * 0.75);

        // Setas de navegação com alvo de 44 px.
        const seta = await page.locator('.pagina__seta').first().boundingBox();
        expect(seta!.height).toBeGreaterThanOrEqual(43.5);

        if (visao === 'semana') {
          const dias = page.locator('.semana__dia');
          await expect(dias).toHaveCount(7);
          const caixas = await dias.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
          const primeira = caixas[0];
          for (const caixa of caixas) {
            expect(Math.abs(caixa.y - primeira.y), 'colunas começam na mesma linha').toBeLessThanOrEqual(1);
            expect(Math.abs(caixa.width - primeira.width), 'colunas de mesma largura').toBeLessThanOrEqual(1);
          }
          expect(caixas[6].x + caixas[6].width, 'sete colunas cabem na tela').toBeLessThanOrEqual(tela.largura);
        }

        await capturar(page, `${visao}-${tela.nome}.png`);
      });
    }
  }
});

test('375x812 e 768x1024: espelho escondido', async ({ pagina: page }) => {
  for (const [largura, altura] of [
    [375, 812],
    [768, 1024],
  ] as const) {
    await page.setViewportSize({ width: largura, height: altura });
    await page.goto(`/?visao=semana&data=${DIA}`);
    await expect(page.locator('.semana__dia').first()).toBeVisible();
    await expect(page.locator('.pagina__cabecalho--espelho')).toBeHidden();
    await capturar(page, `semana-${largura}x${altura}.png`);
  }
});

test('1366x768: espelho visível e as colunas das duas páginas começam na mesma linha', async ({ pagina: page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(`/?visao=semana&data=${DIA}`);
  await expect(page.locator('.pagina__cabecalho--espelho')).toBeVisible();
  // A página da esquerda vira (rotação) ao abrir: a medida vale depois da animação.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  const esquerda = await page.locator('.pagina-esquerda .semana__dia').first().boundingBox();
  const direita = await page.locator('.pagina-direita--semana .semana__dia').first().boundingBox();
  expect(esquerda && direita).toBeTruthy();
  expect(Math.abs(esquerda!.y - direita!.y), 'mesma linha de topo').toBeLessThanOrEqual(1);
  await capturar(page, 'semana-1366x768.png');
});

// Caderno deitado e em tablet: a base do papel (.livro__paginas) fica abaixo da última aba dos meses, então as
// doze abas cabem dentro da página. Só vale quando as abas são laterais (640 px ou mais).
const ALTURAS_DO_CADERNO = [
  { nome: '780x360', largura: 780, altura: 360 },
  { nome: '844x390', largura: 844, altura: 390 },
  { nome: '932x430', largura: 932, altura: 430 },
  { nome: '768x1024', largura: 768, altura: 1024 },
  { nome: '810x1080', largura: 810, altura: 1080 },
  { nome: '1080x810', largura: 1080, altura: 810 },
  { nome: '1366x600', largura: 1366, altura: 600 },
  { nome: '1366x768', largura: 1366, altura: 768 },
] as const;

test.describe('caderno cobre as abas dos meses', () => {
  for (const tela of ALTURAS_DO_CADERNO) {
    for (const visao of VISOES) {
      test(`${tela.nome}, visão ${visao}: o papel chega até a última aba`, async ({ pagina: page }) => {
        await page.setViewportSize({ width: tela.largura, height: tela.altura });
        await page.goto(`/?visao=${visao}&data=${DIA}`);
        await expect(page.locator('.livro')).toBeVisible();
        await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));

        const papel = await page.locator('.livro__paginas').boundingBox();
        const ultima = await page.locator('.abas .aba').last().boundingBox();
        expect(papel, 'papel visível').not.toBeNull();
        expect(ultima, 'última aba visível').not.toBeNull();
        expect(papel!.y + papel!.height, 'base do papel abaixo da última aba').toBeGreaterThanOrEqual(ultima!.y + ultima!.height);
      });
    }
  }
});

// Visão do dia: a grade das 24 horas não deixa vazio grande em cima (00:00) nem embaixo (24:00).
const TELAS_DO_DIA = [
  { nome: '1366x768', largura: 1366, altura: 768 },
  { nome: '375x812', largura: 375, altura: 812 },
  { nome: '844x390', largura: 844, altura: 390 },
  { nome: '810x1080', largura: 810, altura: 1080 },
] as const;

test.describe('visão do dia: sem espaço vazio antes de 00:00 nem depois de 24:00', () => {
  for (const tela of TELAS_DO_DIA) {
    test(`${tela.nome}: ao rolar ao topo e ao fim, a grade encosta na área`, async ({ pagina: page }) => {
      await page.setViewportSize({ width: tela.largura, height: tela.altura });
      await page.goto(`/?visao=dia&data=${DIA}`);
      const area = page.locator('.linha-dia').first();
      await expect(area).toBeVisible();
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));

      await area.evaluate((el) => {
        el.scrollTop = 0;
      });
      const topoArea = await area.boundingBox();
      const zero = await page.locator('.linha-dia__hora').first().boundingBox();
      expect(zero!.y - topoArea!.y, '00:00 perto do topo da área').toBeLessThanOrEqual(16);

      await area.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      const fimArea = await area.boundingBox();
      const grade = await page.locator('.linha-dia__grade').first().boundingBox();
      expect(fimArea!.y + fimArea!.height - (grade!.y + grade!.height), 'depois das 24:00 sobra pouco').toBeLessThanOrEqual(16);
    });
  }
});

// iPad em pé (768 a 820 px de largura, retrato): o caderno vai até o pé da janela nas quatro visões. Com pouco
// conteúdo, a base do papel fica até 40 px acima do pé; com mais conteúdo, a página rola. Semana numa semana própria
// (março de 2028), limpa antes de cada teste.
const DIA_IPAD = '2028-03-15';
const IPADS = [
  { nome: '768x1024', largura: 768, altura: 1024 },
  { nome: '810x1080', largura: 810, altura: 1080 },
  { nome: '820x1180', largura: 820, altura: 1180 },
] as const;

async function limparMarco(page: Page) {
  for (const atividade of await noServidor(page, '2028-03-01', '2028-03-31')) {
    await escrever(page, 'DELETE', `/activities/${atividade.id}`);
  }
  const notas = (await (await page.request.get('/api/v1/notes?from=2028-03-01&to=2028-03-31')).json()) as Array<{ id: number }>;
  for (const nota of notas) {
    await escrever(page, 'DELETE', `/notes/${nota.id}`);
  }
}

async function pousarPouco(page: Page) {
  await limparMarco(page);
  await escrever(page, 'POST', '/activities', atividadeCorpo({ title: 'Aula de violão', date: '2028-03-13' }));
  await escrever(page, 'POST', '/activities', atividadeCorpo({ title: 'Consulta de rotina', date: '2028-03-15' }));
  await escrever(page, 'POST', '/activities', atividadeCorpo({ title: 'Comprar pão', date: '2028-03-17' }));
  await escrever(page, 'POST', '/notes', { scope: 'day', date: DIA_IPAD, text: 'Levar o casaco' });
}

async function capturarPagina(page: Page, nome: string) {
  if (!PASTA_CAPTURAS) return;
  await page.screenshot({ path: path.join(PASTA_CAPTURAS, nome), fullPage: true, animations: 'disabled' });
}

async function esperarAnimacoes(page: Page) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
}

test.describe('iPad em pé: o caderno vai até o pé da janela', () => {
  for (const tela of IPADS) {
    for (const visao of VISOES) {
      test(`${tela.nome}, visão ${visao}: a base do papel encosta no pé da janela`, async ({ pagina: page }) => {
        await page.setViewportSize({ width: tela.largura, height: tela.altura });
        await pousarPouco(page);
        await page.goto(`/?visao=${visao}&data=${DIA_IPAD}`);
        await expect(page.locator('.livro')).toBeVisible();
        await esperarAnimacoes(page);

        await capturarPagina(page, `ipad-${tela.nome}-${visao}.png`);

        const medida = await page.evaluate(() => ({
          base: document.querySelector('.livro__paginas')!.getBoundingClientRect().bottom,
          rolagem: document.documentElement.scrollHeight - window.innerHeight,
        }));
        const falta = tela.altura - medida.base;
        expect(falta, 'base do papel até 40 px acima do pé da janela').toBeLessThanOrEqual(40);
        if (medida.rolagem <= 0) {
          expect(falta, 'sem rolagem: a base não passa do pé').toBeGreaterThanOrEqual(0);
        }

        if (visao === 'semana') {
          expect(medida.rolagem, 'sem rolagem vertical').toBeLessThanOrEqual(0);
          const dias = await page.locator('.semana__dia').evaluateAll((els) =>
            els.map((el) => {
              const r = el.getBoundingClientRect();
              return { y: Math.round(r.top), h: r.height };
            }),
          );
          const linhas = [...new Set(dias.map((d) => d.y))].sort((a, b) => a - b);
          if (linhas.length === 2) {
            const alturas = linhas.map((y) => dias.find((d) => d.y === y)!.h);
            const proporcao = Math.max(...alturas) / Math.min(...alturas);
            expect(proporcao, 'as duas linhas de dias com alturas próximas').toBeLessThanOrEqual(1.15);
          }
        }

      });
    }
  }

  test('810x1080 semana com 25 atividades: nada cortado nem sobreposto aos post-its', async ({ pagina: page }) => {
    await page.setViewportSize({ width: 810, height: 1080 });
    await limparMarco(page);
    const titulos = ['Reunião', 'Academia', 'Pagar a conta de luz e de água da casa', 'Ligar para o dentista'];
    for (let i = 0; i < 25; i += 1) {
      const dia = 12 + (i % 7);
      await escrever(page, 'POST', '/activities', atividadeCorpo({ title: `${titulos[i % 4]} ${i + 1}`, date: `2028-03-${dia}` }));
    }
    await page.goto(`/?visao=semana&data=${DIA_IPAD}`);
    await expect(page.locator('.semana__dia').first()).toBeVisible();
    await esperarAnimacoes(page);

    const cortados = await page.locator('.semana__dia').evaluateAll((els) =>
      els.filter((el) => el.scrollHeight > el.clientHeight + 1).length,
    );
    expect(cortados, 'dias com conteúdo cortado').toBe(0);

    const postits = page.locator('.postits').first();
    await expect(postits).toBeVisible();
    const caixa = await postits.boundingBox();
    expect(caixa, 'caixa dos post-its').not.toBeNull();
    const p = { left: caixa!.x, right: caixa!.x + caixa!.width, top: caixa!.y, bottom: caixa!.y + caixa!.height };
    const sobrepostos = await page.locator('.semana__dia').evaluateAll(
      (els, q) =>
        els.filter((el) => {
          const r = el.getBoundingClientRect();
          return r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top;
        }).length,
      p,
    );
    expect(sobrepostos, 'dias sobrepostos aos post-its').toBe(0);

    await capturarPagina(page, 'ipad-810x1080-semana-25-atividades.png');
  });

  test('780x360 semana: captura para conferir o deitado', async ({ pagina: page }) => {
    await page.setViewportSize({ width: 780, height: 360 });
    await pousarPouco(page);
    await page.goto(`/?visao=semana&data=${DIA_IPAD}`);
    await expect(page.locator('.semana__dia').first()).toBeVisible();
    await esperarAnimacoes(page);
    await capturarPagina(page, 'ipad-780x360-semana.png');
  });
});
