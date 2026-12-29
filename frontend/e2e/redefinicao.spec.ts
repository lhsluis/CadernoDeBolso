// Redefinição de senha pelo administrador contra o Flask real: senha temporária, troca obrigatória,
// sessão antiga encerrada, duas etapas e o link "Esqueceu a senha?" (que não chama a API).
import { expect, test, type Page } from '@playwright/test';
import { BASE_URL, cli } from './ambiente';
import { criarConta, criarContaComDuasEtapas, enviarSenhaNaEntrada, ipDoTeste, totp } from './seguranca';
import path from 'node:path';

const NOVA_SENHA = 'Nova#Caderno2028';

// Cada teste entra por um IP próprio: sem isso, todos caem em 127.0.0.1 e o limite de 5 logins por minuto derruba os últimos.
test.beforeEach(async ({ page }) => {
  await page.context().setExtraHTTPHeaders({ 'X-Forwarded-For': ipDoTeste() });
});

/** Redefine pelo CLI (como o administrador faz) e devolve a senha temporária mostrada uma vez. */
function redefinir(email: string): string {
  const saida = cli(['user', 'reset-password', email, '--yes']);
  const linha = saida.split(/\r?\n/).find((l) => l.startsWith('Senha temporária de'));
  if (!linha) throw new Error(`CLI não mostrou a senha temporária: ${saida}`);
  return linha.split(': ', 2)[1].trim();
}

async function entrarComSenha(page: Page, email: string, senha: string): Promise<void> {
  await enviarSenhaNaEntrada(page, email, senha);
}

test('senha temporária: entra, fica presa na troca, troca e abre o caderno', async ({ page }) => {
  const { email } = await criarConta(ipDoTeste());
  const temporaria = redefinir(email);

  await entrarComSenha(page, email, temporaria);
  await expect(page).toHaveURL(/\/trocar-senha$/);
  await expect(page.getByRole('heading', { name: 'Escolha uma senha nova' })).toBeVisible();

  // Fora da troca, a rota volta para a troca (a API também recusa).
  await page.goto('/perfil');
  await expect(page).toHaveURL(/\/trocar-senha$/);

  await page.getByLabel('Senha temporária', { exact: true }).fill(temporaria);
  await page.getByLabel('Senha nova', { exact: true }).fill(NOVA_SENHA);
  await page.getByLabel('Repita a senha nova', { exact: true }).fill(NOVA_SENHA);
  await page.getByRole('button', { name: 'Salvar e abrir o caderno', exact: true }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Entrar' })).toHaveCount(0);
});

test('senha nova igual à temporária é recusada na tela', async ({ page }) => {
  const { email } = await criarConta(ipDoTeste());
  const temporaria = redefinir(email);
  await entrarComSenha(page, email, temporaria);
  await expect(page).toHaveURL(/\/trocar-senha$/);

  await page.getByLabel('Senha temporária', { exact: true }).fill(temporaria);
  await page.getByLabel('Senha nova', { exact: true }).fill(temporaria);
  await page.getByLabel('Repita a senha nova', { exact: true }).fill(temporaria);
  await page.getByRole('button', { name: 'Salvar e abrir o caderno', exact: true }).click();

  await expect(page.getByText('A nova senha não pode ser igual à temporária.').first()).toBeVisible();
  await expect(page).toHaveURL(/\/trocar-senha$/);
});

test('redefinir encerra a sessão aberta', async ({ page }) => {
  const { email, senha } = await criarConta(ipDoTeste());
  await entrarComSenha(page, email, senha);
  await expect(page).toHaveURL(/\/$/);

  redefinir(email);

  // A sessão antiga deixa de valer: a próxima consulta leva para a entrada.
  await page.goto('/perfil');
  await expect(page).toHaveURL(/\/entrar/);
});

test('o link "Esqueceu a senha?" explica sem chamar a API e sem revelar a conta', async ({ page }) => {
  const chamadas: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('/api/')) chamadas.push(req.url());
  });
  await page.goto('/entrar');
  await page.waitForLoadState('networkidle');
  const antes = chamadas.length;

  const link = page.getByRole('button', { name: 'Esqueceu a senha?', exact: true });
  await link.click();
  await expect(link).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('fale com quem administra o seu caderno')).toBeVisible();
  expect(chamadas.length).toBe(antes);
});

test('com 2FA: a senha temporária pede o código do app e depois a troca', async ({ page }) => {
  const ip = ipDoTeste();
  const { email, segredo } = await criarContaComDuasEtapas(ip);
  const temporaria = redefinir(email);

  await entrarComSenha(page, email, temporaria);
  await expect(page.getByRole('heading', { name: 'Verificação em duas etapas' })).toBeVisible();
  // O código do passo atual já foi usado na ativação do 2FA: o próximo passo (30 s) é o que vale agora.
  await page.getByLabel('Código de 6 dígitos', { exact: true }).fill(totp(segredo, Date.now() + 30_000));
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click();

  await expect(page).toHaveURL(/\/trocar-senha$/);
});

// --- Tela de Convites: o administrador gera um link de uso único para o usuário ---

const TITULO_SECAO = 'Redefinir senha de um usuário';
const TITULO_DIALOGO = 'Gerar o link de redefinição';
const NOVA_SENHA_LINK = 'Link#Caderno2029';
const LINK_INVALIDO = 'Este link não vale mais. Peça outro a quem administra o caderno.';
const CAPTURAS_REDEFINICAO = process.env.CAPTURAS_SEGURANCA;

/** Conta de administrador (promovida pela CLI) e a conta do usuário, cada uma criada pela API. */
async function criarAdminEUsuario(ip: string) {
  const admin = await criarConta(ip);
  cli(['user', 'promote', admin.email]);
  const usuario = await criarConta(ip);
  return { admin, usuario };
}

/** Entra como admin e abre a tela Convites. */
async function abrirConvitesComoAdmin(page: Page, admin: { email: string; senha: string }): Promise<void> {
  await enviarSenhaNaEntrada(page, admin.email, admin.senha);
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/convites');
  await expect(page.getByRole('heading', { name: TITULO_SECAO })).toBeVisible();
}

/** Preenche o e-mail, envia com Enter e abre o diálogo com a senha do admin preenchida. */
async function pedirLink(page: Page, email: string, senhaAdmin: string) {
  const secao = page.getByRole('region', { name: TITULO_SECAO });
  await secao.getByLabel('E-mail do usuário', { exact: true }).fill(email);
  await secao.getByLabel('E-mail do usuário', { exact: true }).press('Enter');
  const dialogo = page.getByRole('dialog', { name: TITULO_DIALOGO });
  await expect(dialogo).toBeVisible();
  await expect(dialogo).toContainText(email);
  await dialogo.getByLabel('Sua senha', { exact: true }).fill(senhaAdmin);
  return dialogo;
}

/** Abre o link num navegador novo, com o IP do teste. */
async function contextoDaPessoa(page: Page, ip: string) {
  const contexto = await page.context().browser()!.newContext({ extraHTTPHeaders: { 'X-Forwarded-For': ip } });
  return { contexto, pagina: await contexto.newPage() };
}

async function capturaRedefinicao(page: Page, nome: string, alvo?: { screenshot: (opcoes: { path: string }) => Promise<unknown> }) {
  if (!CAPTURAS_REDEFINICAO) return;
  const largura = page.viewportSize()?.width ?? 0;
  const destino = path.join(CAPTURAS_REDEFINICAO, `${largura}-${nome}.png`);
  if (alvo) await alvo.screenshot({ path: destino });
  else await page.screenshot({ path: destino, fullPage: true });
}

test('admin gera o link pela tela, a pessoa escolhe a senha, entra e o mesmo link não vale mais', async ({ page }) => {
  const ip = ipDoTeste();
  const { admin, usuario } = await criarAdminEUsuario(ip);
  await abrirConvitesComoAdmin(page, admin);

  const dialogo = await pedirLink(page, usuario.email, admin.senha);
  await dialogo.getByRole('button', { name: 'Gerar link', exact: true }).click();

  const bloco = page.locator('.convite-novo');
  await expect(bloco).toContainText(`Link para ${usuario.email}`);
  await expect(bloco).toContainText('Vale até');
  await expect(bloco).toContainText('quem tiver o link pode trocar a senha dela');
  await expect(page.getByRole('dialog', { name: TITULO_DIALOGO })).toBeHidden();
  const link = ((await bloco.locator('.convite-novo__codigo--link').textContent()) ?? '').trim();
  expect(link).toMatch(/\/redefinir-senha#token=[A-Za-z0-9_-]{40,}$/);
  await bloco.getByRole('button', { name: 'Copiar link', exact: true }).click();
  await expect(bloco.getByRole('button', { name: 'Link copiado', exact: true })).toBeVisible();
  await bloco.getByRole('button', { name: 'Concluir', exact: true }).click();
  await expect(page.locator('.convite-novo')).toHaveCount(0);

  // A pessoa abre o link em outro navegador e escolhe a senha nova.
  const pessoa = await contextoDaPessoa(page, ip);
  try {
    await pessoa.pagina.goto(link);
    await expect(pessoa.pagina.getByRole('heading', { name: 'Escolha uma senha nova' })).toBeVisible();
    // O token sai da barra de endereço depois de lido.
    await expect(pessoa.pagina).toHaveURL(`${BASE_URL}/redefinir-senha`);
    await pessoa.pagina.getByLabel('Senha nova', { exact: true }).fill(NOVA_SENHA_LINK);
    await pessoa.pagina.getByLabel('Repita a senha nova', { exact: true }).fill(NOVA_SENHA_LINK);
    await pessoa.pagina.getByRole('button', { name: 'Salvar senha nova', exact: true }).click();
    await expect(pessoa.pagina.getByRole('heading', { name: 'Senha trocada' })).toBeVisible();

    // A senha antiga não entra; a nova entra e abre o caderno (sem troca obrigatória).
    await enviarSenhaNaEntrada(pessoa.pagina, usuario.email, usuario.senha);
    await expect(pessoa.pagina.getByText('E-mail ou senha incorretos.')).toBeVisible();
    await enviarSenhaNaEntrada(pessoa.pagina, usuario.email, NOVA_SENHA_LINK);
    await expect(pessoa.pagina).toHaveURL(`${BASE_URL}/`);

    // O mesmo link, pela segunda vez, não vale mais.
    const de_novo = await contextoDaPessoa(page, ip);
    try {
      await de_novo.pagina.goto(link);
      // O link só é checado ao enviar: a tela mostra o formulário até lá.
      await de_novo.pagina.getByLabel('Senha nova', { exact: true }).fill(NOVA_SENHA_LINK);
      await de_novo.pagina.getByLabel('Repita a senha nova', { exact: true }).fill(NOVA_SENHA_LINK);
      await de_novo.pagina.getByRole('button', { name: 'Salvar senha nova', exact: true }).click();
      await expect(de_novo.pagina.getByText(LINK_INVALIDO)).toBeVisible();
    } finally {
      await de_novo.contexto.close();
    }
  } finally {
    await pessoa.contexto.close();
  }
});

test('senha do admin errada: o diálogo continua aberto com o erro', async ({ page }) => {
  const ip = ipDoTeste();
  const { admin, usuario } = await criarAdminEUsuario(ip);
  await abrirConvitesComoAdmin(page, admin);

  const dialogo = await pedirLink(page, usuario.email, 'Errada#Senha2030');
  await dialogo.getByRole('button', { name: 'Gerar link', exact: true }).click();

  await expect(dialogo.getByText('Sua senha está incorreta. Confira e tente de novo.')).toBeVisible();
  await expect(dialogo).toBeVisible();
  await expect(page.locator('.convite-novo')).toHaveCount(0);
});

test('e-mail sem conta: o erro aparece no campo de e-mail e o diálogo fecha', async ({ page }) => {
  const ip = ipDoTeste();
  const { admin } = await criarAdminEUsuario(ip);
  await abrirConvitesComoAdmin(page, admin);

  const dialogo = await pedirLink(page, 'ninguem.aqui@example.com', admin.senha);
  await dialogo.getByRole('button', { name: 'Gerar link', exact: true }).click();

  const secao = page.getByRole('region', { name: TITULO_SECAO });
  await expect(secao.getByText('Não há conta com esse e-mail.')).toBeVisible();
  await expect(page.getByRole('dialog', { name: TITULO_DIALOGO })).toBeHidden();
});

test('em 320 px o link cabe sem rolagem horizontal, na seção e na página da senha nova', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const ip = ipDoTeste();
  const { admin, usuario } = await criarAdminEUsuario(ip);
  await abrirConvitesComoAdmin(page, admin);

  const dialogo = await pedirLink(page, usuario.email, admin.senha);
  await dialogo.getByRole('button', { name: 'Gerar link', exact: true }).click();
  const link = page.locator('.convite-novo__codigo--link');
  await expect(link).toBeVisible();
  const sobra = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await sobra()).toBeLessThanOrEqual(0);
  const caixa = await link.boundingBox();
  expect(caixa && caixa.x + caixa.width <= 320).toBe(true);
  const texto = ((await link.textContent()) ?? '').trim();

  await page.goto(`/redefinir-senha#token=${texto.split('#token=')[1]}`);
  await expect(page.getByRole('heading', { name: 'Escolha uma senha nova' })).toBeVisible();
  expect(await sobra()).toBeLessThanOrEqual(0);
});

// Capturas da seção, do diálogo, do resultado e da página da senha nova em 1280 e 390 px (só com CAPTURAS_SEGURANCA).
test('capturas da redefinição em 1280 e 390 px', async ({ page }) => {
  test.skip(!CAPTURAS_REDEFINICAO, 'sem CAPTURAS_SEGURANCA');
  const ip = ipDoTeste();
  const { admin, usuario } = await criarAdminEUsuario(ip);
  await abrirConvitesComoAdmin(page, admin);
  for (const largura of [1280, 390]) {
    await page.setViewportSize({ width: largura, height: 900 });
    await page.goto('/convites');
    await expect(page.getByRole('heading', { name: TITULO_SECAO })).toBeVisible();
    await capturaRedefinicao(page, 'secao', page.getByRole('region', { name: TITULO_SECAO }));
    const dialogo = await pedirLink(page, usuario.email, admin.senha);
    await capturaRedefinicao(page, 'dialogo', dialogo);
    await dialogo.getByRole('button', { name: 'Gerar link', exact: true }).click();
    const bloco = page.locator('.convite-novo');
    await expect(bloco).toBeVisible();
    await capturaRedefinicao(page, 'resultado', bloco);
    const link = ((await bloco.locator('.convite-novo__codigo--link').textContent()) ?? '').trim();
    await bloco.getByRole('button', { name: 'Concluir', exact: true }).click();

    const pessoa = await contextoDaPessoa(page, ip);
    try {
      await pessoa.pagina.setViewportSize({ width: largura, height: 900 });
      await pessoa.pagina.goto(link);
      await expect(pessoa.pagina.getByRole('heading', { name: 'Escolha uma senha nova' })).toBeVisible();
      await capturaRedefinicao(pessoa.pagina, 'pagina-senha-nova');
      await pessoa.pagina.getByLabel('Senha nova', { exact: true }).fill(NOVA_SENHA_LINK);
      await pessoa.pagina.getByLabel('Repita a senha nova', { exact: true }).fill(NOVA_SENHA_LINK);
      await pessoa.pagina.getByRole('button', { name: 'Salvar senha nova', exact: true }).click();
      await expect(pessoa.pagina.getByRole('heading', { name: 'Senha trocada' })).toBeVisible();
      await capturaRedefinicao(pessoa.pagina, 'pagina-senha-trocada');

      const usado = await contextoDaPessoa(page, ip);
      try {
        await usado.pagina.setViewportSize({ width: largura, height: 900 });
        await usado.pagina.goto(link);
        await usado.pagina.getByLabel('Senha nova', { exact: true }).fill(NOVA_SENHA_LINK);
        await usado.pagina.getByLabel('Repita a senha nova', { exact: true }).fill(NOVA_SENHA_LINK);
        await usado.pagina.getByRole('button', { name: 'Salvar senha nova', exact: true }).click();
        await expect(usado.pagina.getByText(LINK_INVALIDO)).toBeVisible();
        await capturaRedefinicao(usado.pagina, 'pagina-link-invalido');
      } finally {
        await usado.contexto.close();
      }
    } finally {
      await pessoa.contexto.close();
    }
  }
});
