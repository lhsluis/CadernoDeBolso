import { enderecoDeste } from '../features/lembretes/navegador';
import { encerrarSessaoDeNotificacoes } from '../features/notificacoes/cache';
import { clearCsrfToken, getJson, sendJson } from './client';
import type {
  Capabilities,
  ChangePasswordPayload,
  LoginPayload,
  Passkey,
  PasskeyListResponse,
  RegisterPayload,
  TwoFactorChallenge,
  TwoFactorDisablePayload,
  TwoFactorProof,
  TwoFactorSetup,
  UpdateMePayload,
  UsarLinkRedefinicaoPayload,
  User,
  WebAuthnOptions,
} from './types';

/** Autenticação. Login, cadastro e logout descartam o token CSRF ao terminar. */
export const authApi = {
  me: () => getJson<User>('/auth/me'),

  /** Pública: troca a senha pelo link de redefinição. Não abre sessão. */
  usarLinkRedefinicao: (payload: UsarLinkRedefinicaoPayload) => sendJson<void>('POST', '/auth/password-reset', payload),

  capabilities: () => getJson<Capabilities>('/auth/capabilities'),

  /** Com 2FA ativo, devolve o desafio (two_factor_required) e a sessão só abre em loginTwoFactor. */
  async login(payload: LoginPayload): Promise<User | TwoFactorChallenge> {
    try {
      return await sendJson<User | TwoFactorChallenge>('POST', '/auth/login', payload);
    } finally {
      clearCsrfToken();
    }
  },

  /** Etapa 2 do login: código do app ou de recuperação. Abre a sessão ao dar certo. */
  async loginTwoFactor(payload: TwoFactorProof): Promise<User> {
    try {
      return await sendJson<User>('POST', '/auth/login/2fa', payload);
    } finally {
      clearCsrfToken();
    }
  },

  async register(payload: RegisterPayload): Promise<User> {
    try {
      return await sendJson<User>('POST', '/auth/register', payload);
    } finally {
      clearCsrfToken();
    }
  },

  async logout(): Promise<void> {
    try {
      // Antes de sair, o servidor tira só o aparelho deste navegador da conta (sem ele, o lembrete iria para a conta anterior).
      const endereco = await enderecoDeste();
      await sendJson<void>('POST', '/auth/logout', endereco ? { endpoint: endereco } : undefined);
      encerrarSessaoDeNotificacoes(); // a lista do sino não fica no aparelho depois de sair
    } finally {
      clearCsrfToken();
    }
  },

  updateMe: (payload: UpdateMePayload) => sendJson<User>('PATCH', '/auth/me', payload),

  async changePassword(payload: ChangePasswordPayload): Promise<void> {
    try {
      await sendJson<void>('POST', '/auth/change-password', payload);
    } finally {
      clearCsrfToken();
    }
  },

  /** 2FA: gera o segredo pendente (pede a senha atual). Ainda não ativa nada. */
  twoFactorSetup: (password: string) => sendJson<TwoFactorSetup>('POST', '/auth/2fa/setup', { password }),

  /** 2FA: confirma com um código do app. Devolve os códigos de recuperação (só desta vez) e o usuário. */
  twoFactorEnable: (code: string) => sendJson<{ recovery_codes: string[]; user: User }>('POST', '/auth/2fa/enable', { code }),

  twoFactorDisable: (payload: TwoFactorDisablePayload) => sendJson<User>('POST', '/auth/2fa/disable', payload),

  twoFactorRegenerate: (payload: TwoFactorDisablePayload) => sendJson<{ recovery_codes: string[] }>('POST', '/auth/2fa/recovery-codes/regenerate', payload),

  /** Passkey: opções para cadastrar o aparelho atual (exige senha). */
  passkeyRegisterOptions: (password: string) => sendJson<WebAuthnOptions>('POST', '/auth/passkeys/register/options', { password }),

  /** Passkey: envia a credencial criada pelo aparelho. O nome é opcional. */
  async passkeyRegisterVerify(credential: unknown, name?: string): Promise<Passkey> {
    const { passkey } = await sendJson<{ passkey: Passkey }>('POST', '/auth/passkeys/register/verify', { credential, name });
    return passkey;
  },

  /** Passkeys cadastradas pelo usuário logado. */
  async listPasskeys(): Promise<Passkey[]> {
    const { passkeys } = await getJson<PasskeyListResponse>('/auth/passkeys');
    return passkeys;
  },

  /** Remove uma passkey (exige senha; a API responde 204). */
  deletePasskey: (id: number, password: string) => sendJson<void>('DELETE', `/auth/passkeys/${id}`, { password }),

  /** Login com passkey, etapa 1 (anônimo): opções de autenticação. */
  passkeyLoginOptions: () => sendJson<WebAuthnOptions>('POST', '/auth/login/passkey/options'),

  /** Login com passkey, etapa 2: valida a assertion e abre a sessão. */
  async passkeyLogin(credential: unknown): Promise<User> {
    try {
      const { user } = await sendJson<{ user: User }>('POST', '/auth/login/passkey/verify', { credential });
      return user;
    } finally {
      clearCsrfToken();
    }
  },
};
