// Roteiro do Caderno de Bolso no computador (1440x900) contra o Flask real, em testes independentes.
// Cada teste cria as próprias contas (e-mails e convites novos) e usa um IP de cliente próprio, então
// --repeat-each e a execução em paralelo não se misturam. Os limites do backend (3 cadastros e 5 logins
// por minuto por IP) continuam como estão: cada teste fica bem abaixo deles.
import { expect, request, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { BASE_URL, PASTA_CAPTURAS, cli } from './ambiente';
import { conferir, semRolagemHorizontal, vigiar, type Vigia } from './vigia';
import { conviteNovo, ipDoTeste } from './seguranca';
import path from 'node:path';

const PADRAO_CODIGO = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const SENHA_ADMIN = 'Caderno#Admin2026';
const SENHA_BRUNO = 'Caderno#Bruno2026';
const SENHA_NOVA = 'Caderno#Nova2026';

/** E-mail novo a cada chamada: nada de conta fixa, então o teste roda de novo sem colidir. */
function emailNovo(nome: string): string {
  return `${nome}.${Date.now()}.${Math.floor(Math.random() * 1_000_000)}@example.com`;
}

/** Contexto novo com um IP próprio do teste (contextos extras não herdam as opções do projeto). */
async function novoContexto(navegador: Browser): Promise<{ contexto: BrowserContext; ip: string }> {
  const ip = ipDoTeste();
  const contexto = await navegador.newContext({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { 'X-Forwarded-For': ip } });
  return { contexto, ip };
}

/** Cadastro pela API, com o convite dado e o IP do teste. Lança se o servidor recusar. */
async function cadastrarPelaApi(ip: string, campos: { nome: string; sobrenome?: string; email: string; senha: string; convite: string }): Promise<void> {
  const api = await request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { 'X-Forwarded-For': ip } });
  try {
    const csrf = (await (await api.get('/api/v1/auth/csrf')).json()) as { csrf_token: string };
    const resposta = await api.post('/api/v1/auth/register', {
      data: { first_name: campos.nome, last_name: campos.sobrenome ?? '', email: campos.email, password: campos.senha, invite_code: campos.convite },
      headers: { 'X-CSRFToken': csrf.csrf_token },
    });
    if (!resposta.ok()) throw new Error(`cadastro de ${campos.email} falhou: ${resposta.status()} ${await resposta.text()}`);
  } finally {
    await api.dispose();
  }
}

async function preencherCadastro(page: Page, campos: { nome: string; sobrenome?: string; email: string; senha: string; codigo?: string }) {
  await page.getByLabel('Nome', { exact: true }).fill(campos.nome);
  if (campos.sobrenome) await page.getByLabel('Sobrenome', { exact: true }).fill(campos.sobrenome);
  await page.getByLabel('E-mail', { exact: true }).fill(campos.email);
  await page.getByLabel('Senha', { exact: true }).fill(campos.senha);
  if (campos.codigo !== undefined) await page.getByLabel('Código de convite').fill(campos.codigo);
  await page.getByRole('button', { name: 'Criar meu caderno' }).click();
}

async function entrarPelaTela(page: Page, email: string, senha: string) {
  await page.goto('/entrar');
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(senha);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  // A tela de entrada também tem o título do caderno: só vale o login quando a URL muda para o caderno.
  await expect(page).toHaveURL(`${BASE_URL}/`);
}

async function capturar(page: Page, nome: string) {
  if (!PASTA_CAPTURAS) return;
  await page.screenshot({ path: path.join(PASTA_CAPTURAS, nome), fullPage: true, animations: 'disabled' });
}

async function criarAdmin(ip: string): Promise<string> {
  // Conta criada pela API e promovida pela CLI (convite novo a cada chamada).
  const email = emailNovo('helena');
  await cadastrarPelaApi(ip, { nome: 'Helena', sobrenome: 'Souza', email, senha: SENHA_ADMIN, convite: conviteNovo() });
  cli(['user', 'promote', email]);
  return email;
}

/** Conta comum (não admin) criada pela API, com o IP do teste. */
async function criarContaComum(ip: string): Promise<{ email: string; senha: string }> {
  const email = emailNovo('comum');
  await cadastrarPelaApi(ip, { nome: 'Ana', sobrenome: 'Lima', email, senha: SENHA_BRUNO, convite: conviteNovo() });
  return { email, senha: SENHA_BRUNO };
}

/** Gera um convite pela tela /convites (o administrador já logado) e devolve o código mostrado. */
async function gerarConvite(page: Page): Promise<string> {
  await page.goto('/convites');
  await expect(page.getByRole('heading', { name: 'Convites', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Gerar convite' }).click();
  const codigo = page.locator('.convite-novo__codigo');
  await expect(codigo).toBeVisible();
  const texto = (await codigo.textContent())?.trim() ?? '';
  expect(texto).toMatch(PADRAO_CODIGO);
  return texto;
}

function conferirTudo(vigias: Vigia[]) {
  for (const vigia of vigias) conferir(vigia);
}

test('cadastro com convite da linha de comando abre o caderno', async ({ browser }) => {
  const { contexto } = await novoContexto(browser);
  const page = await contexto.newPage();
  const vig = vigiar(page);
  const codigo = conviteNovo();
  expect(codigo).toMatch(PADRAO_CODIGO);

  await page.goto('/entrar');
  await capturar(page, 'computador-entrar.png');
  await page.goto('/cadastro');
  await capturar(page, 'computador-cadastro.png');
  await preencherCadastro(page, { nome: 'Helena', sobrenome: 'Souza', email: emailNovo('helena'), senha: SENHA_ADMIN, codigo });
  await expect(page).toHaveURL(`${BASE_URL}/`);
  await expect(page.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();

  conferirTudo([vig]);
  await contexto.close();
});

test('admin gera convite, copia o link e o link preenche o cadastro sem o fragmento', async ({ browser }) => {
  const { contexto: contextoAdmin, ip } = await novoContexto(browser);
  const paginaAdmin = await contextoAdmin.newPage();
  const vigAdmin = vigiar(paginaAdmin);
  const emailAdmin = await criarAdmin(ip);
  await entrarPelaTela(paginaAdmin, emailAdmin, SENHA_ADMIN);
  await expect(paginaAdmin).toHaveURL(`${BASE_URL}/`);

  await paginaAdmin.goto('/convites');
  await expect(paginaAdmin.getByRole('heading', { name: 'Convites', exact: true })).toBeVisible();
  await expect(paginaAdmin.getByRole('button', { name: 'Gerar convite' })).toBeVisible();
  await semRolagemHorizontal(paginaAdmin);

  await contextoAdmin.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE_URL });
  const codigoGerado = await gerarConvite(paginaAdmin);
  await paginaAdmin.getByRole('button', { name: 'Copiar link' }).click();
  await expect(paginaAdmin.getByRole('button', { name: 'Link copiado' })).toBeVisible();
  const link = await paginaAdmin.evaluate(() => navigator.clipboard.readText());
  expect(link).toBe(`${BASE_URL}/cadastro#convite=${codigoGerado}`);

  // Outro usuário abre o link sem sessão: código preenchido e fragmento removido da URL.
  const { contexto: contextoBruno } = await novoContexto(browser);
  const paginaBruno = await contextoBruno.newPage();
  const vigBruno = vigiar(paginaBruno);
  await paginaBruno.goto(link);
  await expect(paginaBruno.getByLabel('Código de convite')).toHaveValue(codigoGerado);
  await expect(paginaBruno).toHaveURL(`${BASE_URL}/cadastro`);
  expect(paginaBruno.url()).not.toContain('#');

  conferirTudo([vigAdmin, vigBruno]);
  await contextoBruno.close();
  await contextoAdmin.close();
});

test('segundo usuário cadastra com o link, reutilizar o código falha e o admin vê o convite como usado', async ({ browser }) => {
  const { contexto: contextoAdmin, ip } = await novoContexto(browser);
  const paginaAdmin = await contextoAdmin.newPage();
  const vigAdmin = vigiar(paginaAdmin);
  const emailAdmin = await criarAdmin(ip);
  await entrarPelaTela(paginaAdmin, emailAdmin, SENHA_ADMIN);
  await expect(paginaAdmin).toHaveURL(`${BASE_URL}/`);
  await contextoAdmin.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE_URL });

  const codigoGerado = await gerarConvite(paginaAdmin);
  const linkConvite = `${BASE_URL}/cadastro#convite=${codigoGerado}`;
  const emailBruno = emailNovo('bruno');

  const { contexto: contextoBruno } = await novoContexto(browser);
  const paginaBruno = await contextoBruno.newPage();
  const vigBruno = vigiar(paginaBruno);
  await paginaBruno.goto(linkConvite);
  await preencherCadastro(paginaBruno, { nome: 'Bruno', sobrenome: 'Lima', email: emailBruno, senha: SENHA_BRUNO });
  await expect(paginaBruno.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();

  // Reutilizar o mesmo código: falha com mensagem em português no campo do código.
  const { contexto: contextoCarla } = await novoContexto(browser);
  const paginaCarla = await contextoCarla.newPage();
  const vigCarla = vigiar(paginaCarla);
  await paginaCarla.goto(linkConvite);
  await preencherCadastro(paginaCarla, { nome: 'Carla', email: emailNovo('carla'), senha: SENHA_BRUNO });
  await expect(paginaCarla.getByText(/Código de convite inválido ou expirado|Este convite já foi usado/)).toBeVisible();
  await expect(paginaCarla).toHaveURL(`${BASE_URL}/cadastro`);

  await paginaAdmin.goto('/convites');
  const linha = paginaAdmin.locator('.lista-convites__item').filter({ hasText: codigoGerado });
  await expect(linha).toContainText('Usado');
  await expect(linha.getByTestId('usado-por')).toContainText('Bruno Lima');
  await expect(linha.getByTestId('usado-por')).toContainText(emailBruno);

  conferirTudo([vigAdmin, vigBruno, vigCarla]);
  await contextoBruno.close();
  await contextoCarla.close();
  await contextoAdmin.close();
});

test('revogar convite: Esc cancela, confirmar revoga; usuário comum não acessa /convites', async ({ browser }) => {
  const { contexto: contextoAdmin, ip } = await novoContexto(browser);
  const paginaAdmin = await contextoAdmin.newPage();
  const vigAdmin = vigiar(paginaAdmin);
  const emailAdmin = await criarAdmin(ip);
  await entrarPelaTela(paginaAdmin, emailAdmin, SENHA_ADMIN);
  await expect(paginaAdmin).toHaveURL(`${BASE_URL}/`);

  const codigoPendente = await gerarConvite(paginaAdmin);
  const linha = paginaAdmin.locator('.lista-convites__item').filter({ hasText: codigoPendente });
  await expect(linha).toContainText('Pendente');

  const dialogo = paginaAdmin.getByRole('dialog');
  await linha.getByRole('button', { name: 'Revogar' }).click();
  await expect(dialogo).toBeVisible();
  await paginaAdmin.keyboard.press('Escape');
  await expect(dialogo).toBeHidden();
  await expect(linha).toContainText('Pendente');

  await linha.getByRole('button', { name: 'Revogar' }).click();
  await expect(dialogo).toBeVisible();
  await capturar(paginaAdmin, 'dialogo-revogar-computador.png');
  await dialogo.getByRole('button', { name: 'Revogar', exact: true }).click();
  await expect(dialogo).toBeHidden();
  await expect(linha).toContainText('Revogado');

  // Usuário comum: /convites mostra que só o administrador acessa.
  const { contexto: contextoComum } = await novoContexto(browser);
  const paginaComum = await contextoComum.newPage();
  const vigComum = vigiar(paginaComum);
  const comum = await criarContaComum(ipDoTeste());
  await entrarPelaTela(paginaComum, comum.email, comum.senha);
  await expect(paginaComum).toHaveURL(`${BASE_URL}/`);
  await paginaComum.goto('/convites');
  await expect(paginaComum.getByText('Apenas administradores podem gerar convites.')).toBeVisible();

  conferirTudo([vigAdmin, vigComum]);
  await contextoComum.close();
  await contextoAdmin.close();
});

test('senha errada mostra erro genérico', async ({ browser }) => {
  const conta = await criarContaComum(ipDoTeste());

  const { contexto } = await novoContexto(browser);
  const page = await contexto.newPage();
  const vig = vigiar(page);
  await page.goto('/entrar');
  await page.getByLabel('E-mail', { exact: true }).fill(conta.email);
  await page.getByLabel('Senha', { exact: true }).fill('Errada#123456');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha incorretos.');
  conferirTudo([vig]);
  await contexto.close();
});

test('trocar a senha mantém a sessão atual e derruba a outra', async ({ browser }) => {
  const conta = await criarContaComum(ipDoTeste());

  const { contexto: contextoBruno } = await novoContexto(browser);
  const paginaBruno = await contextoBruno.newPage();
  const vigBruno = vigiar(paginaBruno);
  await entrarPelaTela(paginaBruno, conta.email, conta.senha);
  await expect(paginaBruno.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();

  const { contexto: contextoOutro } = await novoContexto(browser);
  const paginaOutra = await contextoOutro.newPage();
  await entrarPelaTela(paginaOutra, conta.email, conta.senha);
  await expect(paginaOutra.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();

  await paginaBruno.goto('/perfil');
  await paginaBruno.getByLabel('Senha atual', { exact: true }).fill(conta.senha);
  await paginaBruno.getByLabel('Nova senha', { exact: true }).fill(SENHA_NOVA);
  await paginaBruno.getByLabel('Repita a nova senha', { exact: true }).fill(SENHA_NOVA);
  await paginaBruno.getByRole('button', { name: 'Trocar senha' }).click();
  await expect(paginaBruno.getByText('Senha trocada.')).toBeVisible();

  await paginaBruno.goto('/');
  await expect(paginaBruno.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();

  await paginaOutra.goto('/perfil');
  await expect(paginaOutra).toHaveURL(`${BASE_URL}/entrar`);

  conferirTudo([vigBruno]);
  await contextoOutro.close();
  await contextoBruno.close();
});

test('início da semana persiste após recarregar', async ({ browser }) => {
  const { contexto } = await novoContexto(browser);
  const conta = await criarContaComum(ipDoTeste());
  const page = await contexto.newPage();
  const vig = vigiar(page);
  await entrarPelaTela(page, conta.email, conta.senha);
  await expect(page.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();

  await page.goto('/perfil');
  await page.getByRole('radio', { name: 'Segunda' }).check();
  await page.getByRole('button', { name: 'Salvar perfil' }).click();
  await expect(page.getByText('Perfil salvo.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Segunda' })).toBeChecked();

  conferirTudo([vig]);
  await contexto.close();
});

test('sair com a rede bloqueada avisa e mantém a sessão; sair de verdade leva a /entrar', async ({ browser }) => {
  const { contexto } = await novoContexto(browser);
  const conta = await criarContaComum(ipDoTeste());
  const page = await contexto.newPage();
  const vig = vigiar(page);
  await entrarPelaTela(page, conta.email, conta.senha);
  await expect(page.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();

  await page.goto('/perfil');
  await page.route('**/api/v1/auth/logout', (rota) => rota.abort());
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Não consegui sair');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Caderno de Bolso', exact: true })).toBeVisible();
  await page.unroute('**/api/v1/auth/logout');

  await capturar(page, 'computador-inicio.png');
  await page.getByRole('button', { name: 'Conta', exact: true }).click();
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page).toHaveURL(`${BASE_URL}/entrar`);
  await capturar(page, 'computador-entrar-depois-de-sair.png');

  conferirTudo([vig]);
  await contexto.close();
});
