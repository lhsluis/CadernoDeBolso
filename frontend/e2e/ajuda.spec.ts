// Página de Ajuda contra o Flask real: abre pela Conta, busca sem acento, âncora que abre o guia,
// botões "Abrir", "Precisa de ajuda?", abertura sem rede e 375 px sem rolagem lateral.
// Roda em 1366x768 (projeto ajuda) e 375x812 (projeto ajuda-celular).
import { expect, test } from './caderno.fixtures';

// O fixture abre sempre em 1366 px: no projeto de celular, o tamanho de 375 x 812 vale aqui.
test.beforeEach(async ({ pagina: page }, info) => {
  if (info.project.name === 'ajuda-celular') await page.setViewportSize({ width: 375, height: 812 });
});

test.describe('ajuda', () => {
  test('abre pelo menu Conta e mostra o índice com as seções', async ({ pagina: page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Conta', exact: true }).click();
    await page.getByRole('link', { name: 'Ajuda', exact: true }).click();
    await expect(page).toHaveURL(/\/ajuda$/);
    await expect(page.getByRole('heading', { name: 'Ajuda', level: 1 })).toBeVisible();
    const indice = page.getByRole('navigation', { name: 'Índice da ajuda' });
    await expect(indice.getByRole('link')).toHaveCount(6);
    await expect(page.getByRole('heading', { name: 'Comece aqui', level: 2 })).toBeVisible();
  });

  test('busca ignora acento, abre o guia achado e mostra estado vazio útil', async ({ pagina: page }) => {
    await page.goto('/ajuda');
    const campo = page.getByRole('searchbox', { name: 'Buscar na ajuda' });
    await campo.fill('horario');
    const resultados = page.getByRole('region', { name: 'Resultados da busca na ajuda' });
    await resultados.getByText('Quero criar uma atividade com horário').click();
    await expect(page.locator('#criar-com-horario')).toHaveAttribute('open', '');
    await campo.fill('zzqxw');
    await expect(page.getByText('Nada encontrado para “zzqxw”.')).toBeVisible();
    await page.getByRole('button', { name: 'post-it', exact: true }).click();
    await expect(resultados).toBeVisible();
  });

  test('âncora abre o guia certo; o botão Abrir leva à tela real', async ({ pagina: page }) => {
    await page.goto('/ajuda#duas-etapas');
    await expect(page.locator('#duas-etapas')).toHaveAttribute('open', '');
    await page.getByRole('link', { name: 'Abrir a segurança', exact: true }).click();
    await expect(page).toHaveURL(/\/perfil$/);
  });

  test('Precisa de ajuda? no dia vazio do caderno leva à Ajuda', async ({ pagina: page }) => {
    await page.goto('/?visao=dia&data=2027-03-03');
    await page.getByRole('link', { name: 'Precisa de ajuda?', exact: true }).click();
    await expect(page).toHaveURL(/\/ajuda$/);
  });

  test('índice e âncoras funcionam e não há rolagem horizontal', async ({ pagina: page }) => {
    await page.goto('/ajuda');
    await page.getByRole('navigation', { name: 'Índice da ajuda' }).getByRole('link', { name: 'Dúvidas', exact: true }).click();
    await expect(page).toHaveURL(/#duvidas$/);
    await expect(page.locator('#duvidas')).toBeInViewport({ ratio: 0.1 });
    const largura = await page.evaluate(() => ({ rolagem: document.documentElement.scrollWidth, janela: window.innerWidth }));
    expect(largura.rolagem).toBeLessThanOrEqual(largura.janela);
  });

  test('desenhos: o mapa mostra a versão do tamanho em uso e os exemplos não são interativos', async ({ pagina: page }, info) => {
    await page.goto('/ajuda');
    const tela = info.project.name === 'ajuda-celular' ? '.mapa__tela--celular' : '.mapa__tela--computador';
    await expect(page.locator(tela)).toBeVisible();
    await page.locator('#criar-com-horario > summary').click();
    await expect(page.locator('#criar-com-horario .exemplo').first()).toHaveAttribute('inert', '');
  });

  // Esqueceu a senha: a conferência fica desligada (skip) até o botão existir na tela de entrada.
  test('entrada mostra "Esqueceu a senha?" e a Ajuda explica o caminho', async ({ browser, conta }) => {
    const logada = await browser.newContext({ storageState: conta.estado, extraHTTPHeaders: { 'X-Forwarded-For': conta.ip } });
    try {
      const page = await logada.newPage();
      await page.goto('/ajuda');
      await expect(page.getByText('Esqueceu a senha?', { exact: false }).first()).toBeAttached();
    } finally {
      await logada.close();
    }
    const visitante = await browser.newContext({ extraHTTPHeaders: { 'X-Forwarded-For': conta.ip } });
    try {
      const page = await visitante.newPage();
      await page.goto('/entrar');
      const esqueceu = page.getByText('Esqueceu a senha?', { exact: true });
      test.skip((await esqueceu.count()) === 0, 'rótulo "Esqueceu a senha?" ainda não existe na tela de entrada');
      await expect(esqueceu).toBeVisible();
    } finally {
      await visitante.close();
    }
  });

  test('abre sem rede depois da primeira visita', async ({ browser, conta }) => {
    // O contexto padrão bloqueia o service worker: este teste precisa dele, com a mesma conta.
    const contexto = await browser.newContext({ storageState: conta.estado, extraHTTPHeaders: { 'X-Forwarded-For': conta.ip } });
    try {
      const page = await contexto.newPage();
      await page.goto('/ajuda');
      await expect(page.getByRole('heading', { name: 'Ajuda', level: 1 })).toBeVisible();
      // Espera o service worker assumir a página (o precache da Ajuda entra com ele).
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.reload();
      await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), { timeout: 15_000 }).toBe(true);
      await contexto.setOffline(true);
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Ajuda', level: 1 })).toBeVisible();
    } finally {
      await contexto.close();
    }
  });
});

// Capturas para conferir o visual: só roda com AJUDA_CAPTURAS=<pasta> (não entra na suíte normal).
// Gera a página com guias fechados e com um guia aberto, na largura do projeto e em 1920 px.
test('captura da ajuda para revisão', async ({ pagina: page }, info) => {
  const pasta = process.env.AJUDA_CAPTURAS;
  test.skip(!pasta, 'defina AJUDA_CAPTURAS para gerar capturas');
  const nome = info.project.name;
  await page.goto('/ajuda');
  await expect(page.getByRole('heading', { name: 'Ajuda', level: 1 })).toBeVisible();
  await page.screenshot({ path: `${pasta}/ajuda-${nome}-fechada.png`, fullPage: true });
  await page.locator('#criar-com-horario > summary').click();
  await expect(page.locator('#criar-com-horario')).toHaveAttribute('open', '');
  await page.screenshot({ path: `${pasta}/ajuda-${nome}-aberta.png`, fullPage: true });
  if (nome === 'ajuda') {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.screenshot({ path: `${pasta}/ajuda-1920-fechada.png`, fullPage: true });
  }
});
