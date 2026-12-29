import { getJson, sendJson } from './client';

/** Sino de notificações dos lembretes: um item por ocorrência (dois avisos juntos num item). */
export interface ItemNotificacao {
  id: number;
  activity_id: number;
  occurrence_date: string;
  day: string;
  start_time: string | null;
  title: string;
  color: string;
  /** Atividade repetida: a ocorrência do item é a da série; avulso não usa ocorrência na URL. */
  serie: boolean;
  fire_at: string;
  minutes_ago: number;
  read: boolean;
}

export interface PaginaNotificacoes {
  items: ItemNotificacao[];
  /** Cursor composto para a página seguinte (texto opaco: devolva como veio). */
  proximo: string | null;
  nao_lidas: number;
}

export const notificacoesApi = {
  listar: (limite = 20, cursor?: string) =>
    getJson<PaginaNotificacoes>(`/notificacoes?limite=${limite}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`),

  contagem: () => getJson<{ nao_lidas: number }>('/notificacoes/contagem'),

  marcarLida: (id: number) => sendJson<void>('PUT', `/notificacoes/${id}/lida`),

  marcarLidaPorOcorrencia: (activityId: number, dataOriginal: string) =>
    sendJson<void>('POST', '/notificacoes/lida-por-ocorrencia', { activity_id: activityId, occurrence_date: dataOriginal }),

  marcarTodas: () => sendJson<void>('POST', '/notificacoes/marcar-todas-lidas'),

  apagar: (id: number) => sendJson<void>('DELETE', `/notificacoes/${id}`),

  limpar: () => sendJson<void>('DELETE', '/notificacoes'),
};
