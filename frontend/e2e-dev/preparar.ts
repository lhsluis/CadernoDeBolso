// Prepara o ambiente de desenvolvimento de teste: portas livres, banco novo em pasta temporária, o Flask
// (só em 127.0.0.1, o Vite encaminha /api para ele), o Vite em modo dev e um usuário. Os processos e a pasta
// são encerrados em e2e-dev/desligar.ts.
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { request } from '@playwright/test';
import { cli, pythonDoBackend } from '../e2e/ambiente';

export const EMAIL_DEV = 'ana.dev@example.com';
export const SENHA_DEV = 'Caderno#Teste2027';
const RAIZ_FRONT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAIZ_BACKEND = path.resolve(RAIZ_FRONT, '..', 'backend');
const PADRAO_CODIGO = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

/** Porta TCP livre neste computador (o sistema escolhe). */
function portaLivre(): Promise<number> {
  return new Promise((resolve, reject) => {
    const servidor = net.createServer();
    servidor.unref();
    servidor.on('error', reject);
    servidor.listen(0, '127.0.0.1', () => {
      const porta = (servidor.address() as net.AddressInfo).port;
      servidor.close(() => resolve(porta));
    });
  });
}

/** Espera uma URL responder 2xx (ou 4xx, que já mostra que o servidor escuta). */
async function esperarResposta(url: string, processo: ChildProcess, nome: string): Promise<void> {
  const inicio = Date.now();
  while (Date.now() - inicio < 60_000) {
    if (processo.exitCode !== null) throw new Error(`${nome} saiu antes de subir (código ${processo.exitCode}).`);
    try {
      await fetch(url);
      return;
    } catch {
      // ainda não escuta
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`${nome} não respondeu em ${url}.`);
}

export default async function globalSetup(): Promise<void> {
  const portaFlask = await portaLivre();
  let portaVite = await portaLivre();
  while (portaVite === portaFlask) portaVite = await portaLivre();

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'caderno-dev-'));
  const log = fs.openSync(path.join(tmp, 'processos.log'), 'a');
  // Variáveis lidas pelo Flask, pela CLI e pelos testes (herdadas pelos workers).
  Object.assign(process.env, {
    DEV_TMP: tmp,
    DEV_PORTA_FLASK: String(portaFlask),
    DEV_PORTA_VITE: String(portaVite),
    DEV_BASE_URL: `http://127.0.0.1:${portaVite}`,
    DATABASE_URL: `sqlite:///${path.join(tmp, 'app.db').replace(/\\/g, '/')}`,
    API_PORT: String(portaFlask),
  });

  cli(['db', 'upgrade']);
  const saida = cli(['invite', 'create', '--count', '1', '--minutes', '60']);
  const codigo = saida.split(/\r?\n/).map((l) => l.trim()).find((l) => PADRAO_CODIGO.test(l));
  if (!codigo) throw new Error(`A CLI não devolveu um convite: ${saida}`);

  const flask = spawn(pythonDoBackend(), ['-m', 'flask', '--app', 'app', 'run', '--host', '127.0.0.1', '--port', String(portaFlask), '--no-reload', '--no-debugger'], {
    cwd: RAIZ_BACKEND,
    env: process.env,
    stdio: ['ignore', log, log],
  });
  const vite = spawn(process.execPath, [path.join(RAIZ_FRONT, 'node_modules', 'vite', 'bin', 'vite.js'), '--port', String(portaVite), '--strictPort'], {
    cwd: RAIZ_FRONT,
    env: process.env,
    stdio: ['ignore', log, log],
  });
  (globalThis as { __devProcessos?: ChildProcess[] }).__devProcessos = [flask, vite];

  await esperarResposta(`http://127.0.0.1:${portaFlask}/api/v1/auth/csrf`, flask, 'O Flask de desenvolvimento');
  await esperarResposta(`http://127.0.0.1:${portaVite}/`, vite, 'O Vite de desenvolvimento');

  const api = await request.newContext({ baseURL: `http://127.0.0.1:${portaFlask}` });
  const csrf = (await (await api.get('/api/v1/auth/csrf')).json()) as { csrf_token: string };
  const resposta = await api.post('/api/v1/auth/register', {
    data: { first_name: 'Ana', email: EMAIL_DEV, password: SENHA_DEV, invite_code: codigo },
    headers: { 'X-CSRFToken': csrf.csrf_token },
  });
  if (!resposta.ok()) throw new Error(`cadastro de teste falhou: ${resposta.status()} ${await resposta.text()}`);
  await api.dispose();
}
