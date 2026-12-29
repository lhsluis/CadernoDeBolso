// Feriados nas visões Ano, Mês, Semana e Dia; nome acessível; não é atividade; liga e desliga.
import { test, expect, capturar, escrever } from './caderno.fixtures';
import type { Page, TestInfo } from '@playwright/test';

// O contexto do fixture fixa 1366 px; no projeto de celular, a janela vira 375 x 812 antes de cada teste.
async function ajustarJanela(pagina: Page, info: TestInfo) {
  if (info.project.name === 'feriados-celular') await pagina.setViewportSize({ width: 375, height: 812 });
}

// Nome acessível de cada visão (o rótulo do dia leva o nome do feriado; não diz "tarefa").
const VISOES = [
  { visao: 'ano', data: '2026-11-20', rotulo: /^20 de novembro, .*Zumbi/ },
  { visao: 'mes', data: '2026-11-20', rotulo: /^20 de novembro, feriado: Dia Nacional de Zumbi/ },
  { visao: 'semana', data: '2026-11-20', rotulo: /^Sexta, 20, .*feriado: Dia Nacional de Zumbi/ },
  { visao: 'dia', data: '2026-11-20', rotulo: null },
] as const;

test.describe('feriados nas visões', () => {
  for (const caso of VISOES) {
    test(`${caso.visao}: 20 de novembro aparece com nome acessível`, async ({ pagina }, info) => {
      await ajustarJanela(pagina, info);
      await pagina.goto(`/?visao=${caso.visao}&data=${caso.data}`);
      if (caso.rotulo) {
        await expect(pagina.getByRole('button', { name: caso.rotulo }).first()).toBeAttached();
      }
      // Post-it de feriado na página da direita: Ano, Mês e Dia mostram o dia selecionado; Semana, o dia com a data.
      const postIt = caso.visao === 'semana' ? /^Feriado, Sex, 20 de novembro: Dia Nacional de Zumbi/ : /^Feriado: Dia Nacional de Zumbi/;
      await expect(pagina.getByRole('group', { name: postIt })).toBeVisible();
      // A ilustração do cabeçalho carrega depois da página: espera a imagem antes da captura.
      await pagina.waitForFunction(() => Array.from(document.images).every((img) => img.complete && img.naturalWidth > 0));
      await capturar(pagina, `feriados-${caso.visao}-${info.project.name}.png`);
    });
  }

  test('o feriado não conta como atividade no rótulo do dia', async ({ pagina }, info) => {
    await ajustarJanela(pagina, info);
    await pagina.goto('/?visao=mes&data=2026-11-20');
    const dia = pagina.getByRole('button', { name: /^20 de novembro, feriado/ });
    await expect(dia).not.toHaveAccessibleName(/tarefa/);
  });

  test('ligar e desligar pelo menu Conta', async ({ pagina }, info) => {
    await ajustarJanela(pagina, info);
    await pagina.goto('/?visao=dia&data=2026-04-21');
    const postItTiradentes = pagina.getByRole('group', { name: /^Feriado: Tiradentes/ });
    await expect(postItTiradentes).toBeVisible();
    await pagina.getByRole('button', { name: 'Conta' }).click();
    await pagina.getByRole('button', { name: /Feriados: ligados/ }).click();
    await expect(postItTiradentes).toHaveCount(0);
    // Continua desligado depois de recarregar (guardado no aparelho).
    await pagina.reload();
    await expect(postItTiradentes).toHaveCount(0);
    await pagina.getByRole('button', { name: 'Conta' }).click();
    await pagina.getByRole('button', { name: /Feriados: desligados/ }).click();
    await expect(postItTiradentes).toBeVisible();
  });

  test('o mês não muda a altura da grade com o feriado ligado ou desligado', async ({ pagina }, info) => {
    await ajustarJanela(pagina, info);
    await pagina.goto('/?visao=mes&data=2026-11-01');
    await expect(pagina.getByRole('button', { name: /^20 de novembro, feriado/ })).toBeAttached();
    // Espera o layout assentar (fontes e primeira medição da grade) antes de medir.
    await pagina.waitForTimeout(600);
    const ligado = await pagina.locator('.grade__dias').boundingBox();
    await pagina.getByRole('button', { name: 'Conta' }).click();
    await pagina.getByRole('button', { name: /Feriados: ligados/ }).click();
    await pagina.keyboard.press('Escape');
    await expect(pagina.getByRole('button', { name: /^20 de novembro, feriado/ })).toHaveCount(0);
    await pagina.waitForTimeout(600);
    const desligado = await pagina.locator('.grade__dias').boundingBox();
    expect(desligado?.height).toBeCloseTo(ligado?.height ?? 0, 0);
  });
});


test.describe('post-it de feriado na página da direita', () => {
  test('Semana: feriado da metade esquerda (segunda 7 de setembro) aparece na direita', async ({ pagina }, info) => {
    await ajustarJanela(pagina, info);
    await pagina.goto('/?visao=semana&data=2026-09-07');
    await expect(pagina.locator('.pagina-direita--semana').getByRole('group', { name: /^Feriado, Seg, 7 de setembro: Independência do Brasil/ })).toBeVisible();
  });

  test('ponto facultativo: rótulo "Ponto facultativo" e nome sem o tipo entre parênteses', async ({ pagina }, info) => {
    await ajustarJanela(pagina, info);
    await pagina.goto('/?visao=dia&data=2026-02-16');
    const post = pagina.getByRole('group', { name: /^Ponto facultativo: Carnaval$/ });
    await expect(post).toBeVisible();
    await expect(post).not.toContainText('(ponto facultativo)');
  });

  test('desligado: o post-it some junto com o feriado', async ({ pagina }, info) => {
    await ajustarJanela(pagina, info);
    await pagina.goto('/?visao=semana&data=2026-09-07');
    await pagina.getByRole('button', { name: 'Conta' }).click();
    await pagina.getByRole('button', { name: /Feriados: ligados/ }).click();
    await pagina.keyboard.press('Escape');
    await expect(pagina.getByRole('group', { name: /Independência do Brasil/ })).toHaveCount(0);
  });

  test('o post-it de feriado não é botão nem abre editor', async ({ pagina }, info) => {
    await ajustarJanela(pagina, info);
    await pagina.goto('/?visao=dia&data=2026-04-21');
    const post = pagina.getByRole('group', { name: /^Feriado: Tiradentes/ });
    await expect(post).toBeVisible();
    await expect(pagina.getByRole('button', { name: /Tiradentes/ })).toHaveCount(0);
    await post.click();
    await expect(pagina.getByRole('dialog')).toHaveCount(0);
  });
});

test.describe('feriado não sai da célula do mês', () => {
  test('nome do feriado fica dentro da célula (dias 15 e 20 de novembro)', async ({ pagina }, info) => {
    await ajustarJanela(pagina, info);
    await pagina.goto('/?visao=mes&data=2026-11-01');
    for (const dia of ['15', '20']) {
      const celula = pagina.getByRole('button', { name: new RegExp(`^${dia} de novembro, feriado`) });
      await expect(celula).toBeVisible();
      const nome = celula.locator('.grade__feriado');
      const caixaCelula = await celula.boundingBox();
      const caixaNome = await nome.boundingBox();
      if (info.project.name === 'feriados') {
        expect(caixaNome!.x).toBeGreaterThanOrEqual(caixaCelula!.x - 0.5);
        expect(caixaNome!.x + caixaNome!.width).toBeLessThanOrEqual(caixaCelula!.x + caixaCelula!.width + 0.5);
      }
    }
  });
});

test.describe('busca ignora feriados', () => {
  test('a busca acha uma atividade criada no dia 21 de abril e não acha o feriado Tiradentes', async ({ pagina }, info) => {
    await ajustarJanela(pagina, info);
    await escrever(pagina, 'POST', '/activities', {
      title: 'Churrasco da família',
      note: '',
      date: '2026-04-21',
      end_date: null,
      start_time: null,
      end_time: null,
      category_id: null,
      color: null,
      recurrence: null,
    });
    await pagina.goto('/?visao=mes&data=2026-04-01');
    // Espera o cabeçalho montar: antes disso a lupa ainda não está na tela e o clique não acontece.
    await expect(pagina.locator('.caderno-topo')).toBeVisible();
    const lupa = pagina.getByRole('button', { name: 'Buscar atividades' });
    if ((await lupa.isVisible()) && (await lupa.getAttribute('aria-expanded')) !== 'true') await lupa.click();
    // Espera o painel da busca abrir de fato (no celular ele abre pela lupa) antes de digitar.
    if (info.project.name === 'feriados-celular') await expect(pagina.locator('#caderno-busca')).toHaveAttribute('data-aberta', 'true');
    const busca = pagina.getByPlaceholder('Buscar atividades');
    await expect(busca).toBeVisible();
    const resultados = pagina.getByRole('list', { name: 'Resultados da busca' });
    await busca.fill('Churrasco');
    await busca.press('Enter');
    await expect(resultados).toContainText('Churrasco da família');
    await busca.fill('Tiradentes');
    await busca.press('Enter');
    await expect(resultados).toContainText('Nada encontrado.');
    await expect(resultados).not.toContainText('Tiradentes');
  });
});
