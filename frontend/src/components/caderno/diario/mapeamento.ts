import type { DiarioCompleto, ResumoDiario } from '../../../api/types';
import type { NotaDiario, ResumoNota } from './tipos';

/** Converte o resumo da API para a nota usada na tela (id como texto, dia como chave). */
export function resumoDaApi(nota: ResumoDiario): ResumoNota {
  return {
    id: String(nota.id),
    chave: nota.date,
    titulo: nota.title,
    trecho: nota.excerpt,
    criadaEm: Date.parse(nota.created_at) || 0,
  };
}

/** Nota completa da API para a tela. */
export function notaDaApi(nota: DiarioCompleto): NotaDiario {
  return { ...resumoDaApi(nota), corpo: nota.body };
}
