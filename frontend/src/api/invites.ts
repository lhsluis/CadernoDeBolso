import { getJson, sendJson } from './client';
import type { CreateInvitesPayload, Invite } from './types';

/** Convites de cadastro. Só o admin tem acesso; o back responde 403 para os demais. */
export const invitesApi = {
  list: () => getJson<Invite[]>('/invites'),

  /** Gera convites de uso único. minutes = validade a partir de agora. */
  create: (payload: CreateInvitesPayload = {}) => sendJson<Invite[]>('POST', '/invites', payload),

  revoke: (id: number) => sendJson<void>('DELETE', `/invites/${id}`),
};
