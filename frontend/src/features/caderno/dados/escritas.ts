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
  let fila = filas.get(op.chave) as Fila<C> | undefined;
  if (!fila) {
    fila = { pendentes: 0, cauda: Promise.resolve(), confirmado: op.base };
    filas.set(op.chave, fila as Fila<unknown>);
  }
  const f = fila;
  f.pendentes++;
  op.aplicar(op.campos);

  const resultado = f.cauda.then(async () => {
    let ok = true;
    try {
      await op.enviar();
      f.confirmado = op.campos;
    } catch {
      ok = false;
    }
    f.pendentes--;
    if (f.pendentes === 0) {
      if (!ok) {
        if (op.reverter) op.reverter();
        else op.aplicar(f.confirmado);
      }
      if (filas.get(op.chave) === f) filas.delete(op.chave);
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
