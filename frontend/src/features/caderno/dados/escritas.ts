import { geracaoSessaoOffline } from '../../../lib/leituraOffline';

// Escritas otimistas em fila por alvo: uma de cada vez, na ordem. A reversão só acontece quando nada mais está
// pendente, e volta ao último valor confirmado pelo servidor (nunca desfaz uma escrita posterior).

export interface EscritaOtimista<C> {
  /** Alvo da fila (um item ou uma ocorrência). */
  chave: string;
  campos: C;
  /** Campos do item antes de qualquer escrita pendente; usado só quando a fila está vazia. */
  base: C;
  aplicar: (campos: C) => void;
  enviar: () => Promise<void>;
  /** Chamado quando a última escrita pendente termina (sucesso ou falha). */
  finalizar: () => void;
  /** Reversão própria; sem ela, volta ao último valor confirmado com `aplicar`. */
  reverter?: () => void;
}

interface Fila<C> {
  pendentes: number;
  cauda: Promise<void>;
  confirmado: C;
}

const filas = new Map<string, Fila<unknown>>();

/** Aplica já na tela, envia depois da escrita anterior do mesmo alvo. Resolve true se o servidor aceitou. */
export function escreverOtimista<C>(op: EscritaOtimista<C>): Promise<boolean> {
  // Fila por sessão: uma escrita de outra conta (ainda em voo) não segura a de quem entrou depois.
  const sessao = geracaoSessaoOffline();
  const chaveFila = `${sessao}|${op.chave}`;
  let fila = filas.get(chaveFila) as Fila<C> | undefined;
  if (!fila) {
    fila = { pendentes: 0, cauda: Promise.resolve(), confirmado: op.base };
    filas.set(chaveFila, fila as Fila<unknown>);
  }
  const f = fila;
  f.pendentes++;
  op.aplicar(op.campos);

  const resultado = f.cauda.then(async () => {
    let ok = true;
    try {
      // Sessão mudou enquanto a escrita esperava na fila: ela não sai com a conta nova.
      if (geracaoSessaoOffline() !== sessao) throw new Error('sessao trocada');
      await op.enviar();
      f.confirmado = op.campos;
    } catch {
      ok = false;
    }
    f.pendentes--;
    if (geracaoSessaoOffline() !== sessao) {
      // A sessão mudou: a tela agora é de outra conta. Esta escrita não reverte nem finaliza nada nela.
      if (f.pendentes === 0 && filas.get(chaveFila) === f) filas.delete(chaveFila);
      return ok;
    }
    if (f.pendentes === 0) {
      if (!ok) {
        if (op.reverter) op.reverter();
        else op.aplicar(f.confirmado);
      }
      if (filas.get(chaveFila) === f) filas.delete(chaveFila);
      op.finalizar();
    }
    return ok;
  });
  f.cauda = resultado.then(
    () => undefined,
    () => undefined,
  );
  return resultado;
}
