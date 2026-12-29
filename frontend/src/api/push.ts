import { getJson, sendJson } from './client';

/** Lembretes por push: configuração, aparelhos deste navegador e avisos de cada atividade. */
export interface ConfigPush {
  /** Lembretes (campo "Lembrar" e sino): ligados no servidor. */
  lembretes_enabled: boolean;
  /** Envio por push (aparelhos): precisa de VAPID_SUBJECT. */
  enabled: boolean;
  public_key: string | null;
  hide_content: boolean;
  max_devices: number;
  max_leads: number;
}

export interface Aparelho {
  id: number;
  device_name: string;
  created_at: string | null;
  /** Marca curta do endereço de push (SHA-256 truncado): só para reconhecer "este aparelho". */
  marca: string;
}

export interface InscricaoAparelho {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  timezone: string;
  device_name: string;
}

export const pushApi = {
  configuracao: () => getJson<ConfigPush>('/push/config'),

  ocultarConteudo: (ocultar: boolean) => sendJson<ConfigPush>('PUT', '/push/settings', { hide_content: ocultar }),

  aparelhos: () => getJson<Aparelho[]>('/push/devices'),

  inscrever: (corpo: InscricaoAparelho) => sendJson<Aparelho>('POST', '/push/devices', corpo),

  remover: (id: number) => sendJson<void>('DELETE', `/push/devices/${id}`),

  /** Antes de sair: tira o aparelho deste navegador da conta. */
  desinscreverEndereco: (endpoint: string) => sendJson<void>('POST', '/push/unsubscribe', { endpoint }),

  enviarTeste: () => sendJson<{ enviados: number; falhas: number }>('POST', '/push/test'),

  lembretesDaAtividade: (id: number) => getJson<{ leads: string[] }>(`/push/activities/${id}/reminders`),

  definirLembretes: (id: number, leads: string[], fuso: string) =>
    sendJson<{ leads: string[] }>('PUT', `/push/activities/${id}/reminders`, { leads, timezone: fuso }),
};
