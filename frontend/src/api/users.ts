import { sendJson } from './client';
import type { GerarLinkRedefinicaoPayload, LinkRedefinicao } from './types';

/** Usuários. Só o admin tem acesso; o back responde 403 para os demais. */
export const usersApi = {
  /** Gera um link de redefinição de uso único (24 h) para a conta do e-mail. Não muda a senha até ser usado. */
  gerarLinkRedefinicao: (payload: GerarLinkRedefinicaoPayload) =>
    sendJson<LinkRedefinicao>('POST', '/users/password-reset-link', payload),
};
