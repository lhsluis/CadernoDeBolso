// Segurança da conta contra o Flask real: verificação em duas etapas (TOTP e recuperação) e passkeys.
// Contas e códigos prévios são preparados pela API. Passkeys exigem WEBAUTHN_ORIGINS com http://localhost:<porta>.
import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { PORTA } from './ambiente';
import { conferir, vigiar } from './vigia';
import { SENHA_SEGURA, criarConta, criarContaComDuasEtapas, enviarSenhaNaEntrada, foto, ipDoTeste, sairDaConta, totp } from './seguranca';

const RESPOSTAS_DO_TESTE = [
  '401 /api/v1/auth/me',
  '401 /api/v1/auth/login',
  '400 /api/v1/auth/login/2fa',
  '401 /api/v1/auth/login/2fa',
  '400 /api/v1/auth/login/passkey/verify',
  '401 /api/v1/auth/login/passkey/verify',
  '400 /api/v1/auth/passkeys/register/verify',
  '400 /api/v1/auth/2fa/enable',
];

const SEGURANCA = (page: Page) => page.getByRole('region', { name: 'Segurança da conta' });

/** Login com senha em uma conta com 2FA: a tela vira a segunda etapa (sem sessão ainda). */
async function ateSegundaEtapa(page: Page, email: string): Promise<void> {
  await enviarSenhaNaEntrada(page, email, SENHA_SEGURA);
  await expect(page.getByRole('heading', { name: 'Verificação em duas etapas' })).toBeVisible();
  // Enquanto a segunda etapa não foi confirmada, a sessão não existe: /auth/me responde 401.
  const status = await page.evaluate(async () => (await fetch('/api/v1/auth/me', { credentials: 'same-origin' })).status);
  expect(status).toBe(401);
}

test('ativa a verificação em duas etapas, confere o código errado e entra com o código do app', async ({ page }) => {
  const vigia = vigiar(page);
  const ip = ipDoTeste();
  await page.context().setExtraHTTPHeaders({ 'X-Forwarded-For': ip });
  const { email, senha } = await criarConta(ip);

  await enviarSenhaNaEntrada(page, email, senha);
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/perfil');
  await expect(SEGURANCA(page).getByRole('heading', { name: 'Verificação em duas etapas' })).toBeVisible();

  const seguranca = SEGURANCA(page);
  await seguranca.getByRole('button', { name: 'Ativar verificação em duas etapas' }).click();
  await seguranca.getByLabel('Senha atual', { exact: true }).fill(senha);
  await seguranca.getByRole('button', { name: 'Continuar' }).click();
  await expect(seguranca.getByAltText('QR code para o app de autenticação')).toBeVisible();
  await foto(page, '01-qr');

  const segredo = (await seguranca.locator('.seguranca__segredo code').textContent())?.trim() ?? '';
  expect(segredo).toMatch(/^[A-Z2-7]{16,}$/);
  await seguranca.getByLabel('Código de 6 dígitos do app', { exact: true }).fill(totp(segredo));
  await seguranca.getByRole('button', { name: 'Ativar', exact: true }).click();

  await expect(seguranca.getByRole('heading', { name: 'Guarde seus códigos de recuperação' })).toBeFocused();
  const codigos = await seguranca.locator('.seguranca__codigos code').allTextContents();
  expect(codigos).toHaveLength(10);
  await foto(page, '02-codigos');
  await seguranca.getByRole('checkbox', { name: 'Guardei estes códigos em um lugar seguro' }).check();
  await seguranca.getByRole('button', { name: 'Concluir' }).click();
  await expect(seguranca.getByRole('button', { name: 'Concluir' })).toHaveCount(0);
  await expect(seguranca.getByText('Ativa', { exact: true })).toBeVisible();

  // Sair e entrar de novo: a segunda etapa aparece.
  await sairDaConta(page);
  await expect(page).toHaveURL(/\/entrar$/);
  await ateSegundaEtapa(page, email);
  await foto(page, '03-segunda-etapa');

  // Código errado: mensagem clara e a tela continua na segunda etapa.
  // O passo atual já foi usado na ativação; o próximo (+30 s) vale dentro da janela aceita.
  await page.getByLabel('Código de 6 dígitos', { exact: true }).fill('000001');
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByRole('alert')).toContainText(/Código do app incorreto|Esse código já foi usado/);
  await expect(page.getByRole('heading', { name: 'Verificação em duas etapas' })).toBeVisible();

  await page.getByLabel('Código de 6 dígitos', { exact: true }).fill(totp(segredo, Date.now() + 30_000));
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page).toHaveURL(/\/$/);

  conferir(vigia, RESPOSTAS_DO_TESTE);
});

test('entra com código de recuperação, que não serve de novo, e desativa com outro código', async ({ page }) => {
  const vigia = vigiar(page);
  const ip = ipDoTeste();
  await page.context().setExtraHTTPHeaders({ 'X-Forwarded-For': ip });
  const { email, senha, codigos } = await criarContaComDuasEtapas(ip);

  await ateSegundaEtapa(page, email);
  await page.getByRole('button', { name: 'Usar código de recuperação' }).click();
  await page.getByLabel('Código de recuperação', { exact: true }).fill(codigos[0]);
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page).toHaveURL(/\/$/);

  // Mesmo código, outra sessão: recusado (uso único).
  await sairDaConta(page);
  await expect(page).toHaveURL(/\/entrar$/);
  await ateSegundaEtapa(page, email);
  await page.getByRole('button', { name: 'Usar código de recuperação' }).click();
  await page.getByLabel('Código de recuperação', { exact: true }).fill(codigos[0]);
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByRole('alert')).toContainText('Código de recuperação incorreto ou já usado.');
  await expect(page).toHaveURL(/\/entrar$/);

  // Voltar para a senha: a sessão continua fechada e a senha é pedida de novo.
  await page.getByRole('button', { name: 'Voltar para a senha' }).click();
  await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toBeVisible();

  // Desativar pelo Perfil com senha e outro código de recuperação (uma entrada nova, com a segunda etapa).
  await ateSegundaEtapa(page, email);
  await page.getByRole('button', { name: 'Usar código de recuperação' }).click();
  await page.getByLabel('Código de recuperação', { exact: true }).fill(codigos[1]);
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto('/perfil');
  const seguranca = SEGURANCA(page);
  await seguranca.getByRole('button', { name: 'Desativar', exact: true }).click();
  await seguranca.getByLabel('Senha atual', { exact: true }).fill(senha);
  await seguranca.getByLabel('Código do app ou de recuperação', { exact: true }).fill(codigos[2]);
  await seguranca.getByRole('button', { name: 'Desativar', exact: true }).last().click();
  await expect(seguranca.getByText('Verificação em duas etapas desativada.')).toBeVisible();
  await expect(seguranca.getByText('Desligada', { exact: true })).toBeVisible();

  conferir(vigia, RESPOSTAS_DO_TESTE);
});

test('cadastra, entra e remove uma passkey com o autenticador virtual', async ({ page, context }) => {
  const ip = ipDoTeste();
  await context.setExtraHTTPHeaders({ 'X-Forwarded-For': ip });
  const { email, senha } = await criarConta(ip);
  const base = `http://localhost:${PORTA}`;

  // RP ID localhost: a página precisa abrir por localhost, não 127.0.0.1.
  await page.goto(`${base}/entrar`);
  const capacidades = await page.evaluate(async () => (await fetch('/api/v1/auth/capabilities')).json());
  expect(capacidades.passkeys, 'passkeys indisponíveis: confira WEBAUTHN_RP_ID e WEBAUTHN_ORIGINS no global-setup').toBe(true);

  const cdp: CDPSession = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });

  await enviarSenhaNaEntrada(page, email, senha, base);
  await expect(page).toHaveURL(`${base}/`);
  await page.goto(`${base}/perfil`);

  const seguranca = SEGURANCA(page);
  const bloco = seguranca.getByRole('region', { name: 'Digital ou rosto (passkeys)' });
  await bloco.getByRole('button', { name: 'Cadastrar este aparelho' }).click();
  await bloco.getByLabel('Senha atual', { exact: true }).fill(senha);
  await bloco.getByRole('button', { name: 'Cadastrar', exact: true }).click();
  await expect(bloco.getByRole('list', { name: 'Passkeys cadastradas' }).getByText('Computador')).toBeVisible();
  await foto(page, '04-passkey-lista');

  await sairDaConta(page, base);
  await expect(page).toHaveURL(`${base}/entrar`);
  await page.getByRole('button', { name: 'Entrar com digital ou rosto' }).click();
  await expect(page).toHaveURL(`${base}/`);

  await page.goto(`${base}/perfil`);
  const bloco2 = SEGURANCA(page).getByRole('region', { name: 'Digital ou rosto (passkeys)' });
  await bloco2.getByRole('button', { name: 'Remover passkey Computador' }).click();
  await bloco2.getByLabel('Senha atual', { exact: true }).fill(senha);
  await bloco2.getByRole('button', { name: 'Remover passkey', exact: true }).click();
  await expect(bloco2.getByText('Nenhuma passkey cadastrada.')).toBeVisible();
});
