// PDF real pelo Chrome (page.pdf com preferCSSPageSize): Ano, Mês, Semana e Dia em vazio, normal, cheio,
// em branco e offline. Os arquivos vão para PDF_DIR; a conferência (páginas, texto, orientação) é feita por script.
import path from 'node:path';
import fs from 'node:fs';
import { test, expect, escrever } from './caderno.fixtures';
import type { Page } from '@playwright/test';

const SAIDA = process.env.PDF_DIR ?? path.join(process.cwd(), 'pdfs');
fs.mkdirSync(SAIDA, { recursive: true });

function corpo(parcial: Record<string, unknown>) {
  return { title: 'Tarefa', note: '', end_date: null, start_time: null, end_time: null, category_id: null, color: null, recurrence: null, ...parcial };
}

/** Títulos do dia a dia, usados em rodízio (dados realistas para o PDF de amostra). */
export const TITULOS = [
  'Dentista',
  'Reunião da escola',
  'Mercado',
  'Academia',
  'Pagar a conta de luz',
  'Levar o carro na oficina',
  'Consulta pediatra',
  'Reunião de pais',
  'Aula de violão',
  'Feira da semana',
  'Ligar para a vó',
  'Aniversário da Ana',
];

const OBSERVACOES = [
  'Levar a carteira de vacinação.',
  'Confirmar o horário pelo telefone.',
  'Pedir o recibo na recepção.',
  'Trazer os exames antigos e a lista de remédios.',
];

/** Cria uma atividade; quando o limite de requisições responde 429, espera e tenta de novo. */
async function criar(page: Page, body: Record<string, unknown>) {
  for (let tentativa = 0; tentativa < 12; tentativa++) {
    try {
      return await escrever(page, 'POST', '/activities', body);
    } catch (erro) {
      if (!String(erro).includes('429')) throw erro;
      await page.waitForTimeout(6_000);
    }
  }
  throw new Error('Limite de requisições não liberou a tempo');
}

/** Cria N atividades no dia (com e sem horário). `desde` é o rodízio dos títulos; `comObs` marca quais levam observação. */
async function encher(page: Page, data: string, quantas: number, desde = 0, comObs = 0) {
  for (let i = 0; i < quantas; i++) {
    const k = desde + i;
    const hora = i % 2 === 0 ? `${String(7 + (k % 12)).padStart(2, '0')}:30` : null;
    await criar(
      page,
      corpo({
        title: TITULOS[k % TITULOS.length],
        date: data,
        start_time: hora,
        end_time: hora ? `${String(8 + (k % 12)).padStart(2, '0')}:30` : null,
        note: comObs > 0 && i % comObs === 0 ? OBSERVACOES[k % OBSERVACOES.length] : '',
        color: ['#e07a5f', '#3d85c6', '#6aa84f', '#c27ba0'][k % 4],
      }),
    );
  }
}

async function abrirImpressao(page: Page, visao: string, data: string, opcoes: string[] = []) {
  await page.goto(`/imprimir?visao=${visao}&data=${data}`);
  await expect(page.locator('.imp__folha')).toBeVisible();
  for (const rotulo of opcoes) await page.getByLabel(rotulo).check();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(400);
}

async function gerarPdf(page: Page, nome: string) {
  await page.waitForFunction(() => Array.from(document.images).every((img) => img.complete));
  const arquivo = path.join(SAIDA, `${nome}.pdf`);
  await page.emulateMedia({ media: 'print' });
  await page.pdf({ path: arquivo, preferCSSPageSize: true, printBackground: true });
  await page.emulateMedia({ media: 'screen' });
  return arquivo;
}

// Períodos separados para cada cenário (cada worker tem sua conta).
const CENARIOS = {
  vazio: { mes: '2029-03-10', semana: '2029-03-14', dia: '2029-03-10', ano: '2029-01-01' },
  normal: { mes: '2027-04-08', semana: '2027-04-08', dia: '2027-04-08', ano: '2027-06-01' },
  cheio: { mes: '2027-05-12', semana: '2027-05-12', dia: '2027-05-12', ano: '2027-05-12' },
} as const;

test.describe('PDF da impressão', () => {
  test('prepara dados: normal e cheio', async ({ pagina }) => {
    test.setTimeout(900_000);
    // Normal: abril de 2027, seis atividades no dia 8 e quatro no dia 15 (com observação).
    await encher(pagina, '2027-04-08', 6, 0, 3);
    await encher(pagina, '2027-04-15', 4, 6, 1);
    // Cheio: maio de 2027, três atividades por dia, e quarenta no dia 12 (um dia longo).
    let k = 0;
    for (let dia = 1; dia <= 30; dia++) {
      await encher(pagina, `2027-05-${String(dia).padStart(2, '0')}`, 3, k, 2);
      k += 3;
    }
    await encher(pagina, '2027-05-12', 40, 0, 3);
  });

  for (const tipo of ['mes', 'semana', 'dia', 'ano'] as const) {
    for (const cenario of ['vazio', 'normal', 'cheio'] as const) {
      test(`${tipo} ${cenario}`, async ({ pagina }) => {
        await abrirImpressao(pagina, tipo, CENARIOS[cenario][tipo]);
        await gerarPdf(pagina, `${tipo}-${cenario}`);
      });
    }
  }

  test('em branco (mês e dia)', async ({ pagina }) => {
    await abrirImpressao(pagina, 'mes', CENARIOS.normal.mes, ['Em branco para preencher à mão']);
    await gerarPdf(pagina, 'mes-branco');
    await abrirImpressao(pagina, 'dia', CENARIOS.normal.dia, ['Em branco para preencher à mão']);
    await gerarPdf(pagina, 'dia-branco');
  });

  test('offline com dados guardados (página já carregada, sem internet)', async ({ pagina, contexto }) => {
    await abrirImpressao(pagina, 'mes', CENARIOS.normal.mes);
    await contexto.setOffline(true);
    await pagina.evaluate(() => window.dispatchEvent(new Event('offline')));
    await expect(pagina.getByText(/sem internet/)).toBeVisible();
    await gerarPdf(pagina, 'mes-offline');
    await contexto.setOffline(false);
  });
});

test.describe('prévia na tela', () => {
  test('375 px: a página não ganha rolagem lateral; a folha rola por dentro', async ({ pagina }) => {
    await pagina.setViewportSize({ width: 375, height: 812 });
    await abrirImpressao(pagina, 'mes', CENARIOS.normal.mes);
    const largura = await pagina.evaluate(() => ({ pagina: document.documentElement.scrollWidth, janela: window.innerWidth }));
    expect(largura.pagina).toBeLessThanOrEqual(largura.janela);
    await pagina.screenshot({ path: path.join(process.env.CAPTURAS_DIR ?? SAIDA, 'impressao-tela-375.png'), fullPage: true });
  });
});
