// Sobe o Flask real para o e2e: SQLite NOVO em pasta temporária do sistema (nunca backend/instance/app.db).
import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BASE_URL, PORTA, RAIZ_BACKEND, RAIZ_FRONT, cli, pythonDoBackend } from './ambiente';
import { criarContasDoCaderno, QUANTIDADE_CONTAS } from './contas';

const TEMPO_MAXIMO_SERVIDOR_MS = 30_000;
const PADRAO_CODIGO = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

async function esperarServidor(servidor: ChildProcess): Promise<void> {
  const inicio = Date.now();
  while (Date.now() - inicio < TEMPO_MAXIMO_SERVIDOR_MS) {
    if (servidor.exitCode !== null) throw new Error(`O Flask de teste saiu antes de subir (código ${servidor.exitCode}).`);
    try {
      const resposta = await fetch(`${BASE_URL}/api/v1/auth/csrf`);
      if (resposta.ok) return;
    } catch {
      // ainda não está escutando
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`O Flask de teste não respondeu em ${BASE_URL} em ${TEMPO_MAXIMO_SERVIDOR_MS} ms.`);
}

export default async function globalSetup(): Promise<void> {
  // E2E_DIST permite build em pasta própria (padrão: frontend/dist).
  const dist = process.env.E2E_DIST ?? path.join(RAIZ_FRONT, 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) {
    throw new Error('frontend/dist não existe: rode npm run build antes do e2e (ou use npm run e2e).');
  }

  const python = pythonDoBackend();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'caderno-e2e-'));
  const banco = path.join(tmp, 'app.db');

  // Variáveis lidas pelo backend e pelos testes. TRUST_PROXY só no ambiente de teste (IP por projeto).
  Object.assign(process.env, {
    APP_ENV: 'development',
    // Passkeys no e2e: RP ID localhost, origem da própria porta de teste.
    WEBAUTHN_RP_ID: 'localhost',
    WEBAUTHN_ORIGINS: `http://localhost:${PORTA}`,
    DATABASE_URL: `sqlite:///${banco.replace(/\\/g, '/')}`,
    FRONTEND_DIST: dist,
    SECRET_KEY: crypto.randomBytes(32).toString('hex'),
    TRUST_PROXY: 'true',
    TRUST_PROXY_HOPS: '1',
    PYTHONIOENCODING: 'utf-8',
    E2E_TMP: tmp,
    E2E_PYTHON: python,
  });

  // Lembretes por push só no projeto lembretes (E2E_PUSH=1). Sem push real: o e2e simula a inscrição no navegador.
  if (process.env.E2E_PUSH === '1') {
    Object.assign(process.env, {
      PUSH_NOTIFICATIONS: 'true',
      VAPID_SUBJECT: 'mailto:e2e@example.com',
      VAPID_KEY_FILE: path.join(tmp, 'vapid.pem'),
    });
  }

  cli(['db', 'upgrade']);

  // Um convite para o admin do computador e um para o usuário do celular.
  // Dois para o admin e o celular, e um para cada conta do caderno (QUANTIDADE_CONTAS).
  const convitesNecessarios = 2 + QUANTIDADE_CONTAS;
  const saida = cli(['invite', 'create', '--count', String(convitesNecessarios), '--minutes', '60']);
  const codigos = saida
    .split(/\r?\n/)
    .map((linha) => linha.trim())
    .filter((linha) => PADRAO_CODIGO.test(linha));
  if (codigos.length < convitesNecessarios) throw new Error(`A CLI não devolveu ${convitesNecessarios} códigos de convite: ${saida}`);
  process.env.E2E_CONVITE_COMPUTADOR = codigos[0];
  process.env.E2E_CONVITE_CELULAR = codigos[1];
  // Os restantes são para as contas do caderno e das notificações (ver CONTA em contas.ts).
  process.env.E2E_CONVITES_CADERNO = codigos.slice(2).join(',');

  const servidor = spawn(python, ['-m', 'flask', '--app', 'app', 'run', '--host', '127.0.0.1', '--port', String(PORTA), '--no-reload', '--no-debugger'], {
    cwd: RAIZ_BACKEND,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const log = fs.createWriteStream(path.join(tmp, 'servidor.log'));
  servidor.stdout?.pipe(log);
  servidor.stderr?.pipe(log);
  (globalThis as { __cadernoServidor?: ChildProcess }).__cadernoServidor = servidor;

  await esperarServidor(servidor);

  // Contas do caderno (uma por worker e uma para o isolamento), criadas com convites reservados.
  await criarContasDoCaderno(codigos.slice(2), path.join(tmp, 'estados'));
  process.env.E2E_CONTAS_DIR = path.join(tmp, 'estados');
}
