// Contagem de caracteres igual à do servidor (Python len = code points), não a do JavaScript (UTF-16).
// Um emoji composto (família, bandeira, tom de pele) conta vários code points; corte nunca parte um grafema.

const segmentador: Intl.Segmenter | null =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('pt-BR', { granularity: 'grapheme' }) : null;

/** Quantos code points tem o texto (a conta que a API faz). */
export function contarCaracteres(texto: string): number {
  return [...texto].length;
}

/** Grafemas do texto (um emoji composto é um grafema). Sem Intl.Segmenter, cai nos code points. */
export function grafemas(texto: string): string[] {
  return segmentador ? Array.from(segmentador.segment(texto), (parte) => parte.segment) : [...texto];
}

/** Corta para no máximo `max` code points sem partir um emoji composto. */
export function limitarCaracteres(texto: string, max: number): string {
  if (contarCaracteres(texto) <= max) return texto;
  let saida = '';
  let total = 0;
  for (const parte of grafemas(texto)) {
    const tamanho = contarCaracteres(parte);
    if (total + tamanho > max) break;
    saida += parte;
    total += tamanho;
  }
  return saida;
}
