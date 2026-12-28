// Chaves de cache e invalidação por intervalo. Funções puras, sem React.

export interface Faixa {
  /** AAAA-MM-DD, inclusive. */
  from: string;
  /** AAAA-MM-DD, inclusive. */
  to: string;
}

/** Chave de recurso sem intervalo (categorias, cores, previsão). */
export const CHAVE_UNICA = 'unica';

const SEPARADOR = '..';

export function chaveIntervalo(from: string, to: string): string {
  return `${from}${SEPARADOR}${to}`;
}

/** Faixa de uma chave de intervalo; nulo para chaves sem intervalo. */
export function faixaDaChave(chave: string): Faixa | null {
  const partes = chave.split(SEPARADOR);
  if (partes.length !== 2) return null;
  const [from, to] = partes;
  if (!from || !to) return null;
  return { from, to };
}

/** Dois intervalos se tocam quando um começa antes do fim do outro. Datas AAAA-MM-DD comparam como texto. */
export function faixasSeTocam(a: Faixa, b: Faixa): boolean {
  return a.from <= b.to && b.from <= a.to;
}

/** Faixa de um item com data e fim opcional (período). */
export function faixaDoItem(date: string, endDate: string | null): Faixa {
  return { from: date, to: endDate && endDate > date ? endDate : date };
}

/**
 * Predicado de invalidação: chaves de intervalo que tocam alguma das faixas afetadas.
 * 'todas' vale para séries repetidas, que ocorrem em datas espalhadas.
 */
export function predicadoAfetado(faixas: readonly Faixa[] | 'todas'): (chave: string) => boolean {
  if (faixas === 'todas') return (chave) => faixaDaChave(chave) !== null;
  return (chave) => {
    const faixa = faixaDaChave(chave);
    if (!faixa) return false;
    return faixas.some((afetada) => faixasSeTocam(faixa, afetada));
  };
}
