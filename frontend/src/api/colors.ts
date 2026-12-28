import { getJson, sendJson } from './client';
import type { CoresResposta } from './types';

/** Cores salvas pelo usuário (máximo 24). Repetida é idempotente. */
export const colorsApi = {
  listar: () => getJson<CoresResposta>('/colors'),
  adicionar: (cor: string) => sendJson<CoresResposta>('POST', '/colors', { color: cor }),
  /** Recebe a cor sem "#". */
  remover: (rrggbb: string) => sendJson<void>('DELETE', `/colors/${rrggbb}`),
};
