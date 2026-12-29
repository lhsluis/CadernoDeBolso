// Celular e tablet deitados: topo compacto, sem rolagem lateral, espelho do cabeçalho escondido abaixo de 1024 px,
// e a Semana numa linha só (sete colunas de mesma largura e mesma altura de topo). Em 1366 px o espelho continua.
// Capturas (CAPTURAS_DIR): npm run e2e:rapido -- --project=deitado, com CAPTURAS_DIR apontando para uma pasta.
import { expect, test, escrever, capturar } from './caderno.fixtures';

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

        // Conteúdo (título da página) começa na metade de cima da tela.
        const titulo = await page.locator('.pagina__titulo').first().boundingBox();
        expect(titulo, 'título visível').not.toBeNull();
        expect(titulo!.y, 'título antes de 60% da altura').toBeLessThan(tela.altura * 0.6);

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
  const esquerda = await page.locator('.pagina-esquerda .semana__dia').first().boundingBox();
  const direita = await page.locator('.pagina-direita--semana .semana__dia').first().boundingBox();
  expect(esquerda && direita).toBeTruthy();
  expect(Math.abs(esquerda!.y - direita!.y), 'mesma linha de topo').toBeLessThanOrEqual(1);
  await capturar(page, 'semana-1366x768.png');
});
