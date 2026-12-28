// Funções puras dos adesivos: validação no cliente (o servidor decide), giro estável e busca sem acento.

const RECENTES_MAX = 16;
const BYTES_MAX = 64;
const CHAVE_RECENTES = 'caderno-adesivos-recentes';

/** Um emoji só: um grafema, pictográfico (ou bandeira/keycap), sem letras e dentro do limite de bytes. */
export function ehUmEmoji(texto: string): boolean {
  if (texto === '' || /\p{L}/u.test(texto)) return false;
  if (!/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(texto)) return false;
  if (new TextEncoder().encode(texto).length > BYTES_MAX) return false;
  const segmentador = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('pt-BR', { granularity: 'grapheme' }) : null;
  const partes = segmentador ? Array.from(segmentador.segment(texto)) : [{ segment: texto }];
  return partes.length === 1;
}

/** Inclinação pequena e estável (-4 a 4 graus) derivada do id: o mesmo adesivo sempre sai igual. */
export function giroDoId(id: string | number): number {
  let hash = 2166136261;
  for (const ch of String(id)) {
    hash ^= ch.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 9) - 4;
}

/** Texto para comparar na busca: sem acento e sem caixa. */
export function normalizarBusca(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

function chaveDaConta(chaveConta: string): string {
  return `${CHAVE_RECENTES}:${chaveConta}`;
}

/** Recentes da conta (localStorage). Falha de armazenamento vira lista vazia. */
export function lerRecentes(chaveConta: string): string[] {
  try {
    const bruto = globalThis.localStorage.getItem(chaveDaConta(chaveConta));
    const lista: unknown = bruto ? JSON.parse(bruto) : [];
    return Array.isArray(lista) ? lista.filter((item): item is string => typeof item === 'string').slice(0, RECENTES_MAX) : [];
  } catch {
    return [];
  }
}

/** Põe o emoji no início dos recentes, sem repetir. */
export function guardarRecente(chaveConta: string, emoji: string): string[] {
  const lista = [emoji, ...lerRecentes(chaveConta).filter((item) => item !== emoji)].slice(0, RECENTES_MAX);
  try {
    globalThis.localStorage.setItem(chaveDaConta(chaveConta), JSON.stringify(lista));
  } catch {
    // Armazenamento cheio ou bloqueado: o adesivo continua colado, só não entra nos recentes.
  }
  return lista;
}
