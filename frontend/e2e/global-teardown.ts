// Encerra o Flask de teste e apaga a pasta temporária (banco e log).
import type { ChildProcess } from 'node:child_process';
import fs from 'node:fs';

export default async function globalTeardown(): Promise<void> {
  const servidor = (globalThis as { __cadernoServidor?: ChildProcess }).__cadernoServidor;
  if (servidor && servidor.exitCode === null) {
    const saiu = new Promise<void>((resolve) => servidor.once('exit', () => resolve()));
    servidor.kill();
    await Promise.race([saiu, new Promise((r) => setTimeout(r, 5_000))]);
  }

  const tmp = process.env.E2E_TMP;
  if (tmp) {
    // No Windows o SQLite pode ficar preso por alguns instantes depois de encerrar o processo.
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  }
}
