// Redefinição de senha pelo administrador contra o Flask real: senha temporária, troca obrigatória,
// sessão antiga encerrada, duas etapas e o link "Esqueceu a senha?" (que não chama a API).
import { expect, test, type Page } from '@playwright/test';
import { cli } from './ambiente';
import { criarConta, criarContaComDuasEtapas, enviarSenhaNaEntrada, ipDoTeste, totp } from './seguranca';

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
