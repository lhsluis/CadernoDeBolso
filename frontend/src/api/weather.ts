import { getJson, sendJson } from './client';
import type { CidadeBusca, Previsao } from './types';

/** Cidade para a previsão do tempo no caderno. */
export const weatherApi = {
  buscarCidades: (q: string) => getJson<CidadeBusca[]>(`/weather/cities?${new URLSearchParams({ q })}`),
  definirCidade: (id: number) => sendJson<void>('PUT', '/weather/city', { id }),
  removerCidade: () => sendJson<void>('DELETE', '/weather/city'),
  previsao: () => getJson<Previsao>('/weather/forecast'),
};
