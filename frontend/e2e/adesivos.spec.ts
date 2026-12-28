// Adesivos de emoji: gravação pela API, exibição no dia, busca, seletor no formulário e post-it com teclado.
// Usa o mesmo usuário e os fixtures do caderno (um por worker); datas próprias para não se misturar.
import type { Page } from '@playwright/test';
import { escrever, expect, test } from './caderno.fixtures';

const DIA = '2027-09-14';

function corpoAtividade(parcial: Record<string, unknown>) {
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

async function abrirDia(page: Page, data: string) {
  await page.goto(`/?visao=dia&data=${data}`);
  await expect(page.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();
}

test('adesivo gravado pela API aparece na lista do dia e na busca', async ({ pagina: page }) => {
  await escrever(page, 'POST', '/activities', corpoAtividade({ title: 'Dentista Adesivo', sticker: '🦷' }));
  await abrirDia(page, DIA);
  await expect(page.locator('.dia__item', { hasText: 'Dentista Adesivo' }).locator('.adesivo')).toHaveText('🦷');

  await page.getByRole('searchbox').fill('Dentista Adesivo');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(page.locator('.busca__item', { hasText: 'Dentista Adesivo' }).locator('.adesivo')).toHaveText('🦷');
});

test('emoji composto e texto com emoji são gravados e buscados', async ({ pagina: page }) => {
  const familia = '👨‍👩‍👧';
  const criada = await escrever(page, 'POST', '/activities', corpoAtividade({ title: `Passeio ${familia} parque`, sticker: familia }));
  expect(criada.sticker).toBe(familia);
  await abrirDia(page, DIA);
  await expect(page.locator('.dia__item', { hasText: 'Passeio' }).locator('.adesivo')).toHaveText(familia);
  await page.getByRole('searchbox').fill('parque');
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(page.locator('.busca__item', { hasText: 'Passeio' })).toBeVisible();
});

test('formulário: escolhe um adesivo no seletor e guarda', async ({ pagina: page }) => {
  await abrirDia(page, DIA);
  await page.getByRole('button', { name: 'Nova tarefa' }).click();
  const formulario = page.getByRole('dialog', { name: 'Nova atividade' });
  await formulario.getByLabel('Título').fill('Consulta com coração');
  await formulario.getByRole('button', { name: 'Escolher adesivo' }).click();

  const seletor = page.getByRole('dialog', { name: 'Adesivos' });
  await expect(seletor.getByRole('button', { name: 'Coração', exact: true })).toBeVisible();
  await seletor.getByRole('searchbox', { name: 'Buscar adesivo' }).fill('coracao');
  await seletor.getByRole('button', { name: 'Coração', exact: true }).click();
  await expect(formulario.locator('.adesivo-form__amostra .adesivo')).toHaveText('❤️');

  await formulario.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.locator('.dia__item', { hasText: 'Consulta com coração' }).locator('.adesivo')).toHaveText('❤️');
});

test('seletor recusa texto que não é um emoji', async ({ pagina: page }) => {
  await abrirDia(page, DIA);
  await page.getByRole('button', { name: 'Nova tarefa' }).click();
  const formulario = page.getByRole('dialog', { name: 'Nova atividade' });
  await formulario.getByRole('button', { name: 'Escolher adesivo' }).click();
  const seletor = page.getByRole('dialog', { name: 'Adesivos' });
  await seletor.getByRole('textbox', { name: 'Colar ou digitar outro emoji' }).fill('oi');
  await seletor.getByRole('button', { name: 'Usar', exact: true }).click();
  await expect(seletor.getByRole('alert')).toHaveText('Use exatamente um emoji.');
});

test('post-it com adesivo: teclado move o adesivo e a posição é gravada', async ({ pagina: page }) => {
  const nota = (await escrever(page, 'POST', '/notes', {
    scope: 'day',
    date: DIA,
    text: 'Sol 😀 e chuva',
    color: '#f2de9b',
    stickers: [{ emoji: '⭐', x: 0.5, y: 0.5 }],
  })) as { id: number };
  await abrirDia(page, DIA);
  await page.locator('.postit', { hasText: 'Sol' }).click();
  const adesivo = page.getByRole('button', { name: /Adesivo ⭐/ });
  await adesivo.focus();
  await adesivo.press('ArrowRight');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Editar post-it' })).toBeHidden();

  const lista = (await (await page.request.get(`/api/v1/notes?from=${DIA}&to=${DIA}`)).json()) as Array<{ id: number; stickers: Array<{ x: number }> }>;
  const gravada = lista.find((item) => item.id === nota.id);
  expect(gravada?.stickers[0].x).toBeCloseTo(0.52, 2);
});

// ---------- Tamanho e encaixe dos adesivos no caderno ----------

const DIA_HORARIOS = '2027-11-03';
const MES_CONTADOR = '2027-11-10';

function seSobrepoem(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

test('cartão do dia: adesivo inteiro, sem cobrir título, ícone nem o cartão vizinho (com sobreposição)', async ({ pagina: page }) => {
  // Medida no estado final: a animação de colar começa com o adesivo maior (scale 1.4).
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1366, height: 768 });
  await escrever(page, 'POST', '/activities', corpoAtividade({ title: 'Reunião longa', date: DIA_HORARIOS, start_time: '09:00', end_time: '10:00', sticker: '📅' }));
  await escrever(page, 'POST', '/activities', corpoAtividade({ title: 'Café rápido', date: DIA_HORARIOS, start_time: '09:30', end_time: '10:00', sticker: '☕', note: 'Levar a agenda' }));
  await escrever(page, 'POST', '/activities', corpoAtividade({ title: 'Curta', date: DIA_HORARIOS, start_time: '11:00', end_time: '11:10', sticker: '🎈' }));
  await abrirDia(page, DIA_HORARIOS);

  const blocos = page.locator('.linha-dia__bloco--com-adesivo');
  await expect(blocos).toHaveCount(3);
  for (let i = 0; i < 3; i++) {
    const bloco = blocos.nth(i);
    await bloco.scrollIntoViewIfNeeded();
    const adesivo = bloco.locator('.adesivo-canto');
    const sticker = await adesivo.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const pai = el.closest('.linha-dia')!.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height, direita: r.right, base: r.bottom, paiX: pai.left, paiY: pai.top, paiDir: pai.right, paiBase: pai.bottom };
    });
    // Não recortado: o adesivo inteiro cabe dentro da área de rolagem da linha do dia.
    expect(sticker.w).toBeGreaterThan(25);
    expect(sticker.x).toBeGreaterThanOrEqual(sticker.paiX);
    expect(sticker.direita).toBeLessThanOrEqual(sticker.paiDir);
    expect(sticker.y).toBeGreaterThanOrEqual(sticker.paiY);
    // Sem cobrir o título nem o ícone de observação.
    for (const alvo of ['.dia__palavras', '.icone-nota']) {
      const itens = await bloco.locator(alvo).evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.left, y: r.top, w: r.width, h: r.height };
        }),
      );
      for (const item of itens) expect(seSobrepoem(sticker, item)).toBe(false);
    }
    // Sem cobrir o bloco vizinho (outra coluna ou o de cima/baixo).
    const outros = await blocos.evaluateAll((els, indice) => els.filter((_, j) => j !== indice).map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    }), i);
    for (const outro of outros) expect(seSobrepoem(sticker, outro)).toBe(false);
  }
  await expect(page.locator('.linha-dia__bloco .adesivo').first()).toHaveCSS('font-size', '30px');
});

test('lista do dia: adesivo dentro do cartão, no canto superior direito, sem cobrir o título', async ({ pagina: page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1366, height: 768 });
  await escrever(page, 'POST', '/activities', corpoAtividade({ title: 'Tarefa com adesivo grudado', date: DIA_HORARIOS, sticker: '🌟', note: 'uma observação comprida para a prévia' }));
  await abrirDia(page, DIA_HORARIOS);
  const cartao = page.locator('.dia__tarefa:has(> .adesivo-canto)').first();
  await cartao.scrollIntoViewIfNeeded();
  const cartaoBox = await cartao.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height, direita: r.right, base: r.bottom };
  });
  const adesivo = await cartao.locator('.adesivo-canto').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height, direita: r.right, base: r.bottom };
  });
  expect(adesivo.x).toBeGreaterThanOrEqual(cartaoBox.x);
  expect(adesivo.y).toBeGreaterThanOrEqual(cartaoBox.y);
  expect(adesivo.direita).toBeLessThanOrEqual(cartaoBox.direita);
  expect(adesivo.base).toBeLessThanOrEqual(cartaoBox.base);
  // Canto superior direito: a metade direita e a metade de cima do cartão.
  expect(adesivo.x + adesivo.w / 2).toBeGreaterThan(cartaoBox.x + cartaoBox.w / 2);
  expect(adesivo.y + adesivo.h / 2).toBeLessThan(cartaoBox.y + cartaoBox.h / 2);
  const titulo = await cartao.locator('.dia__palavras').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  });
  expect(seSobrepoem(adesivo, titulo)).toBe(false);
  await expect(cartao.locator('.adesivo-canto')).toHaveCSS('font-size', '30px');
});

async function contadorDoMes(page: Page, dia: number, quantidade: number) {
  await page.goto(`/?visao=mes&data=${MES_CONTADOR}`);
  await expect(page.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();
  const celula = page.getByRole('button', { name: new RegExp(`^${dia} de novembro`) });
  await expect(celula).toBeVisible();
  // As atividades chegam depois da grade: espera o total certo antes de medir.
  const contar = async () => {
    const titulos = await celula.locator('.grade__etiquetas .etiqueta').count();
    const mais = await celula.locator('.grade__mais').evaluateAll((els) => els.map((el) => Number(el.textContent?.replace('+', '') ?? 0)).reduce((a, b) => a + b, 0));
    return { titulos, mais, total: titulos + mais };
  };
  await expect.poll(async () => (await contar()).total).toBe(quantidade);
  const { titulos, mais } = await contar();
  expect(titulos).toBeGreaterThanOrEqual(1);
  return { titulos, mais };
}

for (const viewport of [
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
  { width: 1024, height: 768 },
]) {
  test(`mês: dia com 2 e 5 atividades mostra título e "+N" em ${viewport.width}x${viewport.height}`, async ({ pagina: page }) => {
    await page.setViewportSize(viewport);
    const dia = viewport.width === 1366 ? 10 : viewport.width === 1920 ? 11 : 12;
    for (let i = 0; i < 2; i++) await escrever(page, 'POST', '/activities', corpoAtividade({ title: `Mês ${dia} duas ${i}`, date: `2027-11-${String(dia).padStart(2, '0')}` }));
    const dois = await contadorDoMes(page, dia, 2);
    expect(dois.titulos).toBeGreaterThanOrEqual(1);
    expect(dois.mais).toBeGreaterThanOrEqual(0);

    const diaCinco = dia + 10;
    for (let i = 0; i < 5; i++) await escrever(page, 'POST', '/activities', corpoAtividade({ title: `Mês ${diaCinco} cinco ${i}`, date: `2027-11-${String(diaCinco).padStart(2, '0')}` }));
    await contadorDoMes(page, diaCinco, 5);
  });
}

test('post-it: adesivo novo cai na margem, fora do texto, e o papel reserva a faixa', async ({ pagina: page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await abrirDia(page, '2027-11-20');
  await page.getByRole('button', { name: '+ post-it', exact: true }).click();
  const papel = page.getByRole('dialog', { name: 'Novo post-it' });
  await papel.getByLabel('Texto do post-it').fill('Uma frase bem comprida para ocupar o papel inteiro e o adesivo não cobrir.');
  const textarea = papel.locator('.papel-postit__campo');
  await papel.getByRole('button', { name: '+ adesivo', exact: true }).click();
  await papel.getByRole('button', { name: /Estrela/ }).first().click();
  const adesivo = papel.locator('.papel-postit__adesivo').first();
  await expect(adesivo.locator('.adesivo')).toHaveCSS('font-size', '36px');
  await expect(textarea).toHaveClass(/papel-postit__campo--com-adesivos/);
  const caixas = await Promise.all([textarea.boundingBox(), adesivo.boundingBox()]);
  const [area, sticker] = caixas as [{ x: number; y: number; width: number; height: number }, { x: number; y: number; width: number; height: number }];
  const naFaixaDeBaixo = sticker.y >= area.y + area.height - 50;
  const naFaixaDaDireita = sticker.x + sticker.width >= area.x + area.width - 46;
  expect(naFaixaDeBaixo || naFaixaDaDireita).toBe(true);
});
