// Trava entre processos do e2e para `lembretes processar`, que é global no servidor da execução.
// Arquivo criado com flag 'wx' na pasta temporária da execução (E2E_TMP, criada pelo global-setup).
// Quem não consegue criar espera. Trava órfã (processo morto sem liberar) é retirada depois de
// VALIDADE_ORFA_MS sem mudança no arquivo, e a espera total tem limite (ESPERA_MAX_MS).
import fs from 'node:fs';
import path from 'node:path';

const NOME = 'processar.trava';
/** Um teste de sino ou lembrete leva bem menos que isso; passou disso, a trava é de quem morreu. */
export const VALIDADE_ORFA_MS = 180_000;
const ESPERA_MAX_MS = 540_000;
const INTERVALO_MS = 150;

function arquivo(): string {
  const pasta = process.env.E2E_TMP;
  if (!pasta) throw new Error('E2E_TMP não definido: a trava precisa da pasta temporária do global-setup.');
  return path.join(pasta, NOME);
}

/** Retira a trava se ela ficou parada além da validade (processo que morreu sem liberar). */
function retirarSeOrfa(caminho: string, agora: number): boolean {
  try {
    const { mtimeMs } = fs.statSync(caminho);
    if (agora - mtimeMs > VALIDADE_ORFA_MS) {
      fs.rmSync(caminho, { force: true });
      return true;
    }
  } catch {
    // Sumiu entre a checagem e a leitura: outro processo liberou. Nada a fazer.
  }
  return false;
}

/** Espera até conseguir a trava deste processo. Lança erro se a espera passar de ESPERA_MAX_MS. */
export async function adquirirTravaDoProcessar(): Promise<void> {
  const caminho = arquivo();
  const inicio = Date.now();
  for (;;) {
    try {
      fs.writeFileSync(caminho, JSON.stringify({ pid: process.pid, criada: Date.now() }), { flag: 'wx' });
      return;
    } catch (erro) {
      // No Windows, criar um arquivo que outro processo acaba de apagar dá EPERM/EBUSY: é disputa, espera-se de novo.
      const codigo = (erro as NodeJS.ErrnoException).code;
      if (codigo !== 'EEXIST' && codigo !== 'EPERM' && codigo !== 'EBUSY') throw erro;
    }
    retirarSeOrfa(caminho, Date.now());
    if (Date.now() - inicio > ESPERA_MAX_MS) throw new Error(`trava do processar: espera de ${ESPERA_MAX_MS} ms esgotada`);
    await new Promise((resolve) => setTimeout(resolve, INTERVALO_MS));
  }
}

/** Apaga o arquivo; no Windows, um arquivo aberto por outro processo dá EPERM por um instante: tenta de novo. */
function apagarComEspera(caminho: string): void {
  for (let tentativa = 0; tentativa < 20; tentativa += 1) {
    try {
      fs.rmSync(caminho, { force: true });
      return;
    } catch {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

/** Libera a trava só se ela é deste processo (nunca a de outro). */
export function liberarTravaDoProcessar(): void {
  const caminho = arquivo();
  try {
    const dono = JSON.parse(fs.readFileSync(caminho, 'utf8')) as { pid?: number };
    if (dono.pid === process.pid) apagarComEspera(caminho);
  } catch {
    // Sem permissão para apagar agora (Windows, arquivo aberto): a trava segue e a validade a retira depois.
    // Já não existe, ou está sendo escrita por outro: não é desta execução.
  }
}
