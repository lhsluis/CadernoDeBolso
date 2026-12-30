// Tipos da API. Formato de erro: {"error": {code, message, fields}}.

export interface User {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  is_admin: boolean;
  /** 0 = domingo, 1 = segunda (padrão do calendário). */
  week_start: number;
  /** Cidade da previsão do tempo (nula quando não escolhida). */
  city: CidadeUsuario | null;
  two_factor_enabled: boolean;
  passkey_count: number;
  /** Senha temporária (redefinida pelo administrador pelo CLI): o app só mostra a troca de senha até trocar. */
  must_change_password?: boolean;
}

export type InviteStatus = 'used' | 'revoked' | 'pending' | 'expired';

/** Quem usou o convite (só dados de cadastro, sem hash). */
export interface InviteUsuario {
  id: number;
  email: string;
  first_name: string;
  last_name: string | null;
}

export interface Invite {
  id: number;
  code: string;
  status: InviteStatus;
  created_at: string;
  expires_at: string | null;
  used_at: string | null;
  revoked_at: string | null;
  used_by: InviteUsuario | null;
}

export interface CsrfResponse {
  csrf_token: string;
}

export interface ApiErrorFields {
  [field: string]: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    fields?: ApiErrorFields;
  };
}

export interface RegisterPayload {
  email: string;
  password: string;
  invite_code: string;
  first_name: string;
  last_name?: string;
}

/** Login com 2FA: resposta de /auth/login quando a senha está certa mas falta o código. */
export interface TwoFactorChallenge {
  two_factor_required: true;
}

export function isTwoFactorChallenge(value: User | TwoFactorChallenge): value is TwoFactorChallenge {
  return 'two_factor_required' in value;
}

/** Prova do 2FA: código de 6 dígitos do app OU código de recuperação. */
export type TwoFactorProof = { code: string } | { recovery_code: string };

export type TwoFactorDisablePayload = TwoFactorProof & { password: string };

/** POST /auth/2fa/setup: segredo (para digitar à mão) e URI otpauth (para o QR code). */
export interface TwoFactorSetup {
  secret: string;
  otpauth_uri: string;
}

/** Recursos que o servidor oferece agora (GET /auth/capabilities). */
export interface Capabilities {
  passkeys: boolean;
  weather: boolean;
}

/** Aparelho cadastrado como passkey. */
export interface Passkey {
  id: number;
  name: string;
  created_at: string;
  last_used_at: string | null;
}

/** Opções WebAuthn em JSON (base64url), como o servidor envia. */
export type WebAuthnOptions = Record<string, unknown>;

export interface PasskeyListResponse {
  passkeys: Passkey[];
}

export interface LoginPayload {
  email: string;
  password: string;
}

export type UpdateMePayload = Partial<Pick<User, 'email' | 'first_name' | 'last_name' | 'week_start'>>;

export interface ChangePasswordPayload {
  current_password: string;
  new_password: string;
}

export interface CreateInvitesPayload {
  count?: number;
  minutes?: number;
}

/** Admin gera o link de redefinição: e-mail do usuário e a senha do próprio admin (confirmação). */
export interface GerarLinkRedefinicaoPayload {
  email: string;
  admin_password: string;
}

/** Resposta do link: o token aparece só nesta resposta. */
export interface LinkRedefinicao {
  email: string;
  first_name: string;
  token: string;
  expires_at: string;
}

/** Pessoa usa o link e escolhe a senha nova. */
export interface UsarLinkRedefinicaoPayload {
  token: string;
  new_password: string;
}

// ----- Caderno -----

/** Frequência da repetição, como a API envia. */
export type Frequencia = 'daily' | 'weekly' | 'monthly' | 'yearly';

/** Repetição como a API devolve (weekdays vazio = dia de date). */
export interface Recorrencia {
  freq: Frequencia;
  interval: number;
  weekdays: number[];
  until: string | null;
}

/** Ocorrência devolvida por GET /activities. occurrence_date é nulo quando a atividade não repete. */
export interface Atividade {
  id: number;
  occurrence_date: string | null;
  title: string;
  note: string;
  date: string;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
  category_id: number | null;
  /** Cor efetiva (própria ou herdada da categoria). */
  color: string;
  /** Cor própria; nulo quando herda. */
  own_color: string | null;
  /** Adesivo (um emoji) efetivo: da ocorrência ou da série. Opcional: cópias offline antigas não o têm. */
  sticker?: string | null;
  done: boolean;
  position: number;
  recurrence: Recorrencia | null;
}

export interface RecorrenciaCorpo {
  freq: Frequencia;
  interval: number;
  weekdays: number[];
  until: string | null;
}

/** Corpo de POST /activities e PATCH (campos enviados). */
export interface AtividadeCorpo {
  title: string;
  note: string;
  date: string;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
  category_id: number | null;
  color: string | null;
  /** Adesivo (um emoji). Nulo = sem adesivo; em ocorrência, nulo herda o da série. */
  sticker?: string | null;
  recurrence: RecorrenciaCorpo | null;
}

export type AtividadeCorpoParcial = Partial<AtividadeCorpo>;

export interface Categoria {
  id: number;
  name: string;
  color: string;
  position: number;
}

export type EscopoNota = 'day' | 'week';

/** Adesivo colado num post-it. x e y são frações (0 a 1) da área do papel. */
export interface AdesivoPostIt {
  emoji: string;
  x: number;
  y: number;
}

/** Página do caderno que guarda adesivos soltos: a visão atual (dia, semana, mês ou ano). */
export type PaginaTipo = 'dia' | 'semana' | 'mes' | 'ano';
/** Região da página: a da esquerda (calendário) ou a da direita (dia e post-its). */
/** Bloco pequeno da página onde o adesivo fica (existe no computador e no celular). */
export type RegiaoAdesivo =
  | 'cabecalho'
  | 'cabecalho-direita'
  | 'pagina-direita'
  | 'horas'
  | 'postits'
  | 'mes-grade'
  | 'ano-mes-0'
  | 'ano-mes-1'
  | 'ano-mes-2'
  | 'ano-mes-3'
  | 'ano-mes-4'
  | 'ano-mes-5'
  | 'ano-mes-6'
  | 'ano-mes-7'
  | 'ano-mes-8'
  | 'ano-mes-9'
  | 'ano-mes-10'
  | 'ano-mes-11'
  | 'semana-dia-0'
  | 'semana-dia-1'
  | 'semana-dia-2'
  | 'semana-dia-3'
  | 'semana-dia-4'
  | 'semana-dia-5'
  | 'semana-dia-6';
export type TamanhoAdesivo = 'pequeno' | 'medio' | 'grande';

/** Adesivo solto. x e y são frações (0 a 1) da região; giro em graus (-180 a 180). */
export interface AdesivoSolto {
  id: number;
  tipo: PaginaTipo;
  data: string;
  regiao: RegiaoAdesivo;
  x: number;
  y: number;
  tamanho: TamanhoAdesivo;
  giro: number;
  ordem: number;
  emoji: string;
}

/** Nota do dia ou da semana. Nota de semana tem date na segunda-feira da semana. */
export interface Nota {
  id: number;
  scope: EscopoNota;
  date: string;
  text: string;
  color: string | null;
  position: number;
  /** Até 3 adesivos. Opcional: cópias offline antigas não o têm. */
  stickers?: AdesivoPostIt[];
}

export interface NotaCorpo {
  scope: EscopoNota;
  date: string;
  text: string;
  color?: string | null;
  stickers?: AdesivoPostIt[];
}

export type NotaCorpoParcial = Partial<Pick<Nota, 'date' | 'text' | 'color' | 'position' | 'stickers'>>;

export interface CoresResposta {
  colors: string[];
}

export interface CidadeUsuario {
  name: string;
  region: string;
  country: string;
}

/** Resultado de GET /weather/cities. */
export interface CidadeBusca extends CidadeUsuario {
  id: number;
}

export interface PrevisaoDia {
  date: string;
  min: number;
  max: number;
  rain_probability: number;
  code: number;
  summary: string;
  /** Campos novos: opcionais, porque cópias offline antigas não os têm. null quando a fonte não traz. */
  apparent_max?: number | null;
  apparent_min?: number | null;
  humidity_mean?: number | null;
  humidity_min?: number | null;
  uv_max?: number | null;
  precipitation_sum?: number | null;
  wind_gust_max?: number | null;
  /** AAAA-MM-DDTHH:MM no fuso da cidade. */
  sunrise?: string | null;
  sunset?: string | null;
}

export interface Previsao {
  city: CidadeUsuario | null;
  updated_at: string;
  stale: boolean;
  days: PrevisaoDia[];
}

/** Nota do diário sem o corpo (lista, links e Notas do Perfil). `excerpt` é um trecho do corpo. */
export interface ResumoDiario {
  id: number;
  /** AAAA-MM-DD: o dia ao qual a nota pertence. */
  date: string;
  title: string;
  excerpt: string;
  created_at: string;
  updated_at: string;
}

/** Nota completa (leitura e edição). */
export interface DiarioCompleto extends ResumoDiario {
  body: string;
}

export interface DiarioCorpo {
  date: string;
  title: string;
  body: string;
}

export type DiarioCorpoParcial = Partial<DiarioCorpo>;
