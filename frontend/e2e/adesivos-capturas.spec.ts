// Capturas dos adesivos (fora da suíte padrão: projeto capturas). Dia, mês, semana, post-it com três
// adesivos e o seletor, em 1366x768 e 375x812. Salvas em CAPTURAS_DIR.
import path from 'node:path';
import { escrever, expect, test } from './caderno.fixtures';
import { PASTA_CAPTURAS } from './ambiente';

const DIA = '2027-10-13';
// Dia com uma tarefa só: a célula do mês mostra a etiqueta (com duas, mostra "+2").
const DIA_UNICO = '2027-10-20';
const TAMANHOS = [
  { nome: 'computador', largura: 1366, altura: 768 },
  { nome: 'celular', largura: 375, altura: 812 },
];

for (const tamanho of TAMANHOS) {
  test(`capturas de adesivos (${tamanho.nome})`, async ({ pagina: page }) => {
    await page.setViewportSize({ width: tamanho.largura, height: tamanho.altura });
    const pasta = PASTA_CAPTURAS ?? path.join(process.cwd(), 'test-results', 'capturas');
    const salvar = (nome: string) => page.screenshot({ path: path.join(pasta, `${nome}-${tamanho.nome}.png`), animations: 'disabled' });

    await escrever(page, 'POST', '/activities', {
      title: 'Consulta no dentista', note: 'Levar exames', date: DIA, end_date: null, start_time: '09:00', end_time: '10:00',
      category_id: null, color: '#a9c5a0', sticker: '🦷', recurrence: null,
    });
    await escrever(page, 'POST', '/activities', {
      title: 'Passeio no parque', note: '', date: DIA, end_date: null, start_time: null, end_time: null,
      category_id: null, color: '#f4c2c2', sticker: '🌳', recurrence: null,
    });
    await escrever(page, 'POST', '/activities', {
      title: 'Cinema com adesivo', note: '', date: DIA_UNICO, end_date: null, start_time: null, end_time: null,
      category_id: null, color: '#f4c2c2', sticker: '🎬', recurrence: null,
    });
    await escrever(page, 'POST', '/notes', {
      scope: 'day', date: DIA, text: `Lembrar do sol ${tamanho.nome}; levar guarda-chuva`, color: '#f2de9b',
      stickers: [
        { emoji: '☀️', x: 0.82, y: 0.2 },
        { emoji: '🌧️', x: 0.2, y: 0.8 },
        { emoji: '🎉', x: 0.8, y: 0.8 },
      ],
    });

    await page.goto(`/?visao=dia&data=${DIA}`);
    await expect(page.locator('.adesivo').first()).toBeVisible();
    await salvar('dia');

    await page.goto(`/?visao=mes&data=${DIA_UNICO}`);
    // No celular a grade do mês mostra só pontos (sem etiquetas): a etiqueta só se confere no computador.
    if (tamanho.nome === 'computador') await expect(page.locator('.etiqueta .adesivo').first()).toBeVisible();
    await salvar('mes');

    await page.goto(`/?visao=semana&data=${DIA_UNICO}`);
    if (tamanho.nome === 'computador') await expect(page.locator('.etiqueta .adesivo').first()).toBeVisible();
    await salvar('semana');

    await page.goto(`/?visao=dia&data=${DIA}`);
    // Texto próprio de cada tamanho: os dois testes usam a mesma conta e o mesmo dia.
    await page.locator('.postit', { hasText: `Lembrar do sol ${tamanho.nome}` }).click();
    await expect(page.locator('.papel-postit__adesivo')).toHaveCount(3);
    await salvar('postit-3-adesivos');
    // Com três adesivos o botão "+ adesivo" fica desabilitado: tira um para abrir o seletor.
    await page.getByRole('button', { name: 'Remover adesivo 🎉' }).click();
    await page.getByRole('button', { name: '+ adesivo' }).click();
    await expect(page.getByRole('dialog', { name: 'Adesivos' })).toBeVisible();
    await salvar('seletor');
  });
}
