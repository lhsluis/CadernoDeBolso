import { getJson, sendJson } from './client';
import type { Atividade, AtividadeCorpo, AtividadeCorpoParcial } from './types';

/** Atividades e ocorrências. Ocorrência usa a data original (AAAA-MM-DD) no caminho. */
export const activitiesApi = {
  /** Ocorrências que tocam o intervalo (até 372 dias). */
  listar: (from: string, to: string) => getJson<Atividade[]>(`/activities?${new URLSearchParams({ from, to })}`),

  /** Dados da série (data = início da série, não a ocorrência). */
  obter: (id: number) => getJson<Atividade>(`/activities/${id}`),

  criar: (corpo: AtividadeCorpo) => sendJson<Atividade>('POST', '/activities', corpo),

  /** Edita a série inteira. */
  editarSerie: (id: number, corpo: AtividadeCorpoParcial) => sendJson<void>('PATCH', `/activities/${id}`, corpo),

  /** Exclui a série inteira. */
  excluirSerie: (id: number) => sendJson<void>('DELETE', `/activities/${id}`),

  /** Edita só uma ocorrência (campos nulos voltam a herdar da série). */
  editarOcorrencia: (id: number, dataOriginal: string, corpo: AtividadeCorpoParcial) =>
    sendJson<void>('PATCH', `/activities/${id}/occurrences/${dataOriginal}`, corpo),

  /** Cancela só uma ocorrência. */
  cancelarOcorrencia: (id: number, dataOriginal: string) => sendJson<void>('DELETE', `/activities/${id}/occurrences/${dataOriginal}`),

  /** Conclui ou desfaz. occurrence_date é obrigatório em série. */
  concluir: (id: number, feito: boolean, dataOriginal?: string) =>
    sendJson<void>('PUT', `/activities/${id}/done`, dataOriginal ? { done: feito, occurrence_date: dataOriginal } : { done: feito }),

  /** Busca em título e nota (2 a 60 caracteres). Devolve atividades, não ocorrências. */
  buscar: (q: string) => getJson<Atividade[]>(`/activities/search?${new URLSearchParams({ q })}`),
};
