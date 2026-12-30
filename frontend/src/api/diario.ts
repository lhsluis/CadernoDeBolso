import { getJson, sendJson } from './client';
import type { DiarioCompleto, DiarioCorpo, DiarioCorpoParcial, ResumoDiario } from './types';

/** Notas do diário. Lista e intervalo trazem resumos; a leitura e a edição trazem a nota completa. */
export const diarioApi = {
  listar: (from: string, to: string) => getJson<ResumoDiario[]>(`/diary?${new URLSearchParams({ from, to })}`),
  /** Todas as notas (resumos), mais recentes primeiro. */
  todas: () => getJson<ResumoDiario[]>('/diary'),
  ler: (id: number) => getJson<DiarioCompleto>(`/diary/${id}`),
  criar: (corpo: DiarioCorpo) => sendJson<DiarioCompleto>('POST', '/diary', corpo),
  editar: (id: number, corpo: DiarioCorpoParcial) => sendJson<DiarioCompleto>('PATCH', `/diary/${id}`, corpo),
  excluir: (id: number) => sendJson<void>('DELETE', `/diary/${id}`),
};
