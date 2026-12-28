// Encerra o Flask e o Vite de desenvolvimento de teste e apaga a pasta temporária (banco e log).
import type { ChildProcess } from 'node:child_process';
import fs from 'node:fs';

export default async function globalTeardown(): Promise<void> {
  const processos = (globalThis as { __devProcessos?: ChildProcess[] }).__devProcessos ?? [];
  await Promise.all(
    processos.map((processo) => {
      if (processo.exitCode !== null) return undefined;
      const saiu = new Promise<void>((resolve) => processo.once('exit', () => resolve()));
      processo.kill();
      return Promise.race([saiu, new Promise((r) => setTimeout(r, 5_000))]);
    }),
  );
  const tmp = process.env.DEV_TMP;
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}
