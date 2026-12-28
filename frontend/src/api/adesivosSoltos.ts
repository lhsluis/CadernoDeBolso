import { getJson, sendJson } from './client';
import type { AdesivoSolto, PaginaTipo, RegiaoAdesivo, TamanhoAdesivo } from './types';

export interface AdesivoSolitoCorpo {
  tipo: PaginaTipo;
  data: string;
  emoji: string;
  regiao: RegiaoAdesivo;
  x: number;
  y: number;
  tamanho?: TamanhoAdesivo;
  giro?: number;
}

export interface AdesivoSolitoAjuste {
  regiao?: RegiaoAdesivo;
  x?: number;
  y?: number;
  tamanho?: TamanhoAdesivo;
  giro?: number;
  ordem?: number;
  emoji?: string;
}

/** Adesivos soltos de uma página (tipo + qualquer dia dela). O servidor acha a data-âncora. */
export const adesivosSoltosApi = {
  listar: (tipo: PaginaTipo, data: string) =>
    getJson<AdesivoSolto[]>(`/page-stickers?${new URLSearchParams({ tipo, data })}`),
  criar: (corpo: AdesivoSolitoCorpo) => sendJson<AdesivoSolto>('POST', '/page-stickers', corpo),
  ajustar: (id: number, corpo: AdesivoSolitoAjuste) => sendJson<AdesivoSolto>('PATCH', `/page-stickers/${id}`, corpo),
  excluir: (id: number) => sendJson<void>('DELETE', `/page-stickers/${id}`),
};
