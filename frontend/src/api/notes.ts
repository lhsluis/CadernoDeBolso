import { getJson, sendJson } from './client';
import type { Nota, NotaCorpo, NotaCorpoParcial } from './types';

/** Notas do dia e da semana. */
export const notesApi = {
  listar: (from: string, to: string) => getJson<Nota[]>(`/notes?${new URLSearchParams({ from, to })}`),
  criar: (corpo: NotaCorpo) => sendJson<Nota>('POST', '/notes', corpo),
  editar: (id: number, corpo: NotaCorpoParcial) => sendJson<void>('PATCH', `/notes/${id}`, corpo),
  excluir: (id: number) => sendJson<void>('DELETE', `/notes/${id}`),
};
