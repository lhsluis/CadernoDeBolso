// Regras da busca de cidade: funções puras.
import type { CidadeUsuario } from '../../api/types';

export const ATRASO_BUSCA_MS = 300;
export const MINIMO_LETRAS_BUSCA = 2;

/** Busca só com pelo menos 2 letras (sem contar espaços). */
export function deveBuscar(termo: string): boolean {
  return termo.trim().length >= MINIMO_LETRAS_BUSCA;
}

/** "Nome, Estado, País". Campos vazios não entram. */
export function rotuloCidade(cidade: CidadeUsuario): string {
  return [cidade.name, cidade.region, cidade.country].filter((parte) => parte && parte.trim() !== '').join(', ');
}

/**
 * Próximo item ativo da lista (-1 = nenhum). Devolve -1 se a tecla não move a lista.
 * ArrowDown/ArrowUp circulam; Home/End vão às pontas.
 */
export function proximoIndice(atual: number, total: number, tecla: string): number {
  if (total <= 0) return -1;
  switch (tecla) {
    case 'ArrowDown':
      return atual < 0 || atual >= total - 1 ? 0 : atual + 1;
    case 'ArrowUp':
      return atual <= 0 ? total - 1 : atual - 1;
    case 'Home':
      return 0;
    case 'End':
      return total - 1;
    default:
      return -1;
  }
}
