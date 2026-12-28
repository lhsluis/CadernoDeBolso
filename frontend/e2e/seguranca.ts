// Ajudantes do e2e de segurança da conta: contas preparadas pela API, TOTP calculado no teste e capturas.
import { request, type APIRequestContext, type Page } from '@playwright/test';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { BASE_URL, cli } from './ambiente';

export const SENHA_SEGURA = 'Caderno#Seguro2027';
const PADRAO_CODIGO = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const ALFABETO_BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** IP de cliente próprio por teste: os limites por IP (login, cadastro, 2FA) não se misturam entre testes. */
export function ipDoTeste(): string {
  const aleatorio = () => 1 + Math.floor(Math.random() * 250);
  return `198.51.${aleatorio()}.${aleatorio()}`;
}

export function emailDoTeste(): string {
  return `seg.${Date.now()}.${Math.floor(Math.random() * 1_000_000)}@example.com`;
}

function base32Para(segredo: string): Buffer {
  const bytes: number[] = [];
  let bits = 0;
  let valor = 0;
  for (const letra of segredo.replace(/=+$/, '').toUpperCase()) {
    const indice = ALFABETO_BASE32.indexOf(letra);
    if (indice < 0) continue;
    valor = ((valor << 5) | indice) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      bytes.push((valor >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** Código TOTP de 6 dígitos (SHA-1, passo de 30 s) do segredo base32 mostrado ao usuário. */
export function totp(segredo: string, instante: number = Date.now()): string {
  const passo = Math.floor(instante / 1000 / 30);
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(passo));
  const hmac = crypto.createHmac('sha1', base32Para(segredo)).update(contador).digest();
  const deslocamento = hmac[hmac.length - 1] & 0x0f;
  const numero =
    ((hmac[deslocamento] & 0x7f) << 24) | (hmac[deslocamento + 1] << 16) | (hmac[deslocamento + 2] << 8) | hmac[deslocamento + 3];
  return String(numero % 1_000_000).padStart(6, '0');
}

/** Código de convite novo (CLI do Flask, banco de teste). */
export function conviteNovo(): string {
  const codigo = cli(['invite', 'create', '--count', '1', '--minutes', '60'])
    .split(/\r?\n/)
    .map((linha) => linha.trim())
    .find((linha) => PADRAO_CODIGO.test(linha));
  if (!codigo) throw new Error('A CLI não devolveu um código de convite.');
  return codigo;
}

async function tokenCsrf(api: APIRequestContext): Promise<string> {
  const resposta = (await (await api.get('/api/v1/auth/csrf')).json()) as { csrf_token: string };
  return resposta.csrf_token;
}

/** Escrita pela API com CSRF da sessão atual. Lança com a resposta se falhar. */
async function escrever<T>(api: APIRequestContext, caminho: string, dados: unknown): Promise<T> {
  const resposta = await api.post(`/api/v1/auth${caminho}`, { data: dados, headers: { 'X-CSRFToken': await tokenCsrf(api) } });
  if (!resposta.ok()) throw new Error(`${caminho} falhou: ${resposta.status()} ${await resposta.text()}`);
  return (resposta.status() === 204 ? undefined : await resposta.json()) as T;
}

/** Cria conta fictícia pela API (com convite novo e o IP do teste). Devolve e-mail e a senha padrão. */
export async function criarConta(ip: string): Promise<{ email: string; senha: string }> {
  const email = emailDoTeste();
  const api = await request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { 'X-Forwarded-For': ip } });
  try {
    await escrever(api, '/register', { first_name: 'Ana', email, password: SENHA_SEGURA, invite_code: conviteNovo() });
  } finally {
    await api.dispose();
  }
  return { email, senha: SENHA_SEGURA };
}

/** Conta com 2FA já ativo, preparada pela API. Devolve o segredo e os códigos de recuperação. */
export async function criarContaComDuasEtapas(ip: string): Promise<{ email: string; senha: string; segredo: string; codigos: string[] }> {
  const { email, senha } = await criarConta(ip);
  const api = await request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { 'X-Forwarded-For': ip } });
  try {
    await escrever(api, '/login', { email, password: senha });
    const { secret } = await escrever<{ secret: string }>(api, '/2fa/setup', { password: senha });
    const ativacao = await escrever<{ recovery_codes: string[] }>(api, '/2fa/enable', { code: totp(secret) });
    return { email, senha, segredo: secret, codigos: ativacao.recovery_codes };
  } finally {
    await api.dispose();
  }
}

/** Abre a tela de entrada e envia e-mail e senha. Não espera o destino (a segunda etapa pode aparecer). */
export async function enviarSenhaNaEntrada(page: Page, email: string, senha: string, base = ''): Promise<void> {
  await page.goto(`${base}/entrar`);
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(senha);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

/** Captura do passo atual, se CAPTURAS_SEGURANCA estiver definida. Nome: largura-passo.png. */
export async function foto(page: Page, nome: string): Promise<void> {
  const pasta = process.env.CAPTURAS_SEGURANCA;
  if (!pasta) return;
  fs.mkdirSync(pasta, { recursive: true });
  const largura = page.viewportSize()?.width ?? 0;
  await page.screenshot({ path: path.join(pasta, `${largura}-${nome}.png`), fullPage: true });
}

/** Sai da conta pelo botão do Perfil (o botão de sair fica só lá). */
export async function sairDaConta(page: Page, base = ''): Promise<void> {
  await page.goto(`${base}/perfil`);
  await page.getByRole('button', { name: 'Sair do caderno' }).click();
}
