// Ambiente compartilhado dos testes e2e: caminhos, Python do backend e chamadas da CLI do Flask.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PORTA = Number(process.env.E2E_PORT ?? 5055);
export const BASE_URL = `http://127.0.0.1:${PORTA}`;
export const RAIZ_FRONT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const RAIZ_BACKEND = path.resolve(RAIZ_FRONT, '..', 'backend');

/** Python do backend: backend/.venv (Windows ou Linux), ou E2E_PYTHON. */
export function pythonDoBackend(): string {
  if (process.env.E2E_PYTHON) return process.env.E2E_PYTHON;
  const candidatos = [
    path.join(RAIZ_BACKEND, '.venv', 'Scripts', 'python.exe'),
    path.join(RAIZ_BACKEND, '.venv', 'bin', 'python'),
  ];
  const achado = candidatos.find((c) => fs.existsSync(c));
  if (!achado) throw new Error('Python do backend não encontrado: crie backend/.venv ou defina E2E_PYTHON.');
  return achado;
}

/** Roda um comando `flask` do backend com o ambiente de teste (banco temporário). Lança se falhar. */
export function cli(args: string[]): string {
  const resultado = spawnSync(pythonDoBackend(), ['-m', 'flask', '--app', 'app', ...args], {
    cwd: RAIZ_BACKEND,
    env: process.env,
    encoding: 'utf-8',
  });
  if (resultado.status !== 0) {
    throw new Error(`flask ${args.join(' ')} falhou: ${resultado.stderr || resultado.stdout}`);
  }
  return resultado.stdout;
}

/** Pasta onde o coordenador quer as capturas (opcional). Sem a variável, nada é salvo. */
export const PASTA_CAPTURAS = process.env.CAPTURAS_DIR;
