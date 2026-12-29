// Barra de visões de baixo em 320 px: os quatro botões ficam dentro do grupo, sem cortar o texto nem passar
// por baixo do botão "+", e o alvo continua com 44 px de altura.
import { test, expect } from './caderno.fixtures';

test('320 px: Semana e Dia cabem na barra de baixo, sem corte e sem sobreposição', async ({ pagina }) => {
  await pagina.setViewportSize({ width: 320, height: 640 });
  await pagina.goto('/?visao=mes&data=2026-11-20');
  await expect(pagina.locator('.visoes')).toBeVisible();
  const grupo = await pagina.locator('.visoes__grupo').boundingBox();
  const mais = await pagina.locator('.visoes__adicionar').boundingBox();
  expect(grupo && mais && grupo.x + grupo.width <= mais.x + 0.5, 'o grupo não pode passar por baixo do botão +').toBeTruthy();
  for (const nome of ['Ano', 'Mês', 'Semana', 'Dia']) {
    const botao = pagina.locator('.visoes__botao', { hasText: nome });
    const caixa = await botao.boundingBox();
    expect(caixa, `botão ${nome}`).not.toBeNull();
    expect(caixa!.height).toBeGreaterThanOrEqual(44);
    expect(caixa!.x + caixa!.width).toBeLessThanOrEqual(grupo!.x + grupo!.width + 0.5);
    const sobra = await botao.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(sobra, `texto de ${nome} cortado`).toBeLessThanOrEqual(0);
  }
});
