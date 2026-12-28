// Capturas das quatro larguras (fora da suíte padrão: npm run capturas). Vão para CAPTURAS_DIR ou test-results/capturas.
// Os dados são fictícios: várias atividades, post-its e uma previsão do tempo mockada (nada chega da API externa).
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, escrever } from './caderno.fixtures';

const PASTA = process.env.CAPTURAS_DIR ?? path.join(process.cwd(), 'test-results', 'capturas');
const LARGURAS = [
  { nome: '375', largura: 375, altura: 812 },
  { nome: '768', largura: 768, altura: 1024 },
  { nome: '1366', largura: 1366, altura: 768 },
  { nome: '1920', largura: 1920, altura: 1080 },
] as const;
const VISOES = ['mes', 'semana', 'dia', 'ano'] as const;
const DIA = '2027-09-06';
const CIDADE = { name: 'Florianópolis', region: 'Santa Catarina', country: 'Brasil' };
const CORES = ['#b5d3e0', '#f2de9b', '#e9b8c4', '#c9b8e6', '#b8d8c2', '#f5c9a6'];

/** Atividades espalhadas por setembro (com horário e sem), para as grades ficarem cheias. */
function atividadesDeExemplo() {
  const titulos = ['Consulta de rotina', 'Aula de violão', 'Pagar a conta de luz', 'Caminhada no parque', 'Reunião com a equipe', 'Regar as samambaias', 'Ler dez páginas', 'Comprar pão'];
  const lista: Array<Record<string, unknown>> = [];
  for (let dia = 1; dia <= 28; dia += 1) {
    const quantidade = dia % 4 === 0 ? 3 : dia % 3 === 0 ? 2 : 1;
    for (let i = 0; i < quantidade; i += 1) {
      const data = `2027-09-${String(dia).padStart(2, '0')}`;
      const comHora = (dia + i) % 2 === 0;
      lista.push({
        title: titulos[(dia + i) % titulos.length],
        note: i === 0 ? 'Levar os documentos' : '',
        date: data,
        end_date: null,
        start_time: comHora ? `${String(8 + i * 3).padStart(2, '0')}:30` : null,
        end_time: comHora ? `${String(9 + i * 3).padStart(2, '0')}:30` : null,
        category_id: null,
        color: CORES[(dia + i) % CORES.length],
        recurrence: null,
      });
    }
  }
  return lista;
}

/** Previsão fictícia para setembro: um código e uma chuva por dia. */
function previsaoDeExemplo() {
  const codigos = [0, 2, 3, 61, 1, 95, 45];
  const dias = [];
  for (let dia = 1; dia <= 30; dia += 1) {
    dias.push({
      date: `2027-09-${String(dia).padStart(2, '0')}`,
      min: 12 + (dia % 5),
      max: 22 + (dia % 9),
      rain_probability: (dia * 17) % 90,
      code: codigos[dia % codigos.length],
      summary: 'Dia de exemplo',
    });
  }
  return { city: CIDADE, updated_at: '2027-09-01T06:00:00Z', stale: false, days: dias };
}

test('capturas das visões, menu e formulário em 375, 768, 1366 e 1920 px', async ({ pagina: page }) => {
  fs.mkdirSync(PASTA, { recursive: true });
  for (const corpo of atividadesDeExemplo()) await escrever(page, 'POST', '/activities', corpo);
  for (const [dia, texto, cor] of [
    [DIA, 'Levar o guarda-chuva e a agenda', '#f2de9b'],
    [DIA, 'Ligar para a dentista', '#e9b8c4'],
    ['2027-09-08', 'Visitar a vó no domingo', '#b8d8c2'],
  ] as const) {
    await escrever(page, 'POST', '/notes', { scope: 'day', date: dia, text: texto, color: cor });
  }
  await page.route('**/api/v1/auth/me', async (rota) => {
    const resposta = await rota.fetch();
    const usuario = (await resposta.json()) as Record<string, unknown>;
    await rota.fulfill({ response: resposta, json: { ...usuario, city: CIDADE } });
  });
  await page.route('**/api/v1/weather/forecast', (rota) => rota.fulfill({ json: previsaoDeExemplo() }));

  for (const { nome, largura, altura } of LARGURAS) {
    await page.setViewportSize({ width: largura, height: altura });
    for (const visao of VISOES) {
      await page.goto(`/?visao=${visao}&data=${DIA}`);
      await expect(page.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();
      await expect(page.locator('.grade, .ano-minis, .pagina-direita').first()).toBeVisible();
      await expect(page.getByText('Carregando…')).toHaveCount(0);
      await page.screenshot({ path: path.join(PASTA, `${visao}-${nome}.png`), animations: 'disabled' });
    }
    await page.goto(`/?visao=dia&data=${DIA}`);
    await page.getByRole('button', { name: /Ler dez páginas/ }).first().click();
    await page.getByRole('dialog', { name: 'Ler dez páginas' }).waitFor();
    await page.screenshot({ path: path.join(PASTA, `detalhe-${nome}.png`), animations: 'disabled' });
    await page.keyboard.press('Escape');
    await page.goto(`/?visao=mes&data=${DIA}`);
    await page.getByRole('button', { name: 'Conta', exact: true }).click();
    await page.screenshot({ path: path.join(PASTA, `menu-${nome}.png`), animations: 'disabled' });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Nova tarefa' }).click();
    await page.getByRole('dialog', { name: 'Nova atividade' }).waitFor();
    await page.screenshot({ path: path.join(PASTA, `formulario-${nome}.png`), animations: 'disabled' });
    await page.keyboard.press('Escape');
  }
});
