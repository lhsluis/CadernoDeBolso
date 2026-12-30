import { ApiError } from '../api/client';

// Mensagens em português por código da API (contrato do backend em errors.py).
const MENSAGENS: Readonly<Record<string, string>> = {
  UNAUTHENTICATED: 'Sua sessão expirou. Entre de novo.',
  INVALID_CREDENTIALS: 'E-mail ou senha incorretos.',
  FORBIDDEN: 'Você não tem permissão para esta ação.',
  NOT_FOUND: 'Não encontramos o que você procurava.',
  DIARY_LIMIT_REACHED: 'Você chegou ao limite de notas do diário (20 por dia ou 5.000 no total). Apague alguma para escrever outra.',
  METHOD_NOT_ALLOWED: 'Ação não permitida.',
  CSRF_INVALID: 'Sua sessão de segurança expirou. Tente de novo.',
  VALIDATION_ERROR: 'Confira os dados informados.',
  WRONG_PASSWORD: 'A senha atual está incorreta.',
  INVITE_INVALID: 'Código de convite inválido ou expirado.',
  INVITE_NOT_PENDING: 'Este convite já foi usado, expirou ou foi revogado.',
  EMAIL_TAKEN: 'Não foi possível concluir o cadastro com este e-mail.',
  PAYLOAD_TOO_LARGE: 'Os dados enviados são grandes demais.',
  UNSUPPORTED_MEDIA_TYPE: 'Formato de envio não suportado.',
  RATE_LIMITED: 'Muitas tentativas. Aguarde um pouco e tente de novo.',
  INTERNAL_ERROR: 'Erro interno. Tente de novo mais tarde.',
  NETWORK_ERROR: 'Sem conexão com o servidor. Verifique sua internet.',
  SERVIDOR_INDISPONIVEL: 'Sem resposta do servidor. Tente de novo daqui a pouco.',
  OFFLINE: 'Sem internet: não dá para salvar agora. O que você digitou continua aqui; salve quando a conexão voltar.',
  TOTP_INVALID: 'Código do app incorreto. Confira o código atual e tente de novo.',
  TOTP_REUSED: 'Esse código já foi usado. Aguarde o próximo, que aparece em alguns segundos.',
  RECOVERY_CODE_INVALID: 'Código de recuperação incorreto ou já usado.',
  TWO_FACTOR_PENDING_EXPIRED: 'O tempo para confirmar o código expirou. Digite a senha de novo.',
  TWO_FACTOR_ALREADY_ENABLED: 'A verificação em duas etapas já está ativa.',
  TWO_FACTOR_NOT_ENABLED: 'A verificação em duas etapas não está ativa.',
  TWO_FACTOR_SETUP_REQUIRED: 'Comece a ativação de novo para gerar um código novo.',
  TWO_FACTOR_SECRET_UNREADABLE: 'Não foi possível usar a verificação em duas etapas desta conta. Peça ao administrador para desativá-la e ativar de novo.',
  PASSKEY_NOT_CONFIGURED: 'Passkeys não estão configuradas neste servidor.',
  PASSKEY_CHALLENGE_EXPIRED: 'A confirmação expirou ou já foi usada. Tente de novo.',
  PASSKEY_INVALID: 'Não foi possível confirmar esta passkey. Tente de novo.',
  PASSKEY_ALREADY_REGISTERED: 'Este aparelho já tem uma passkey cadastrada.',
  RESET_LINK_INVALID: 'Este link não vale mais. Peça outro a quem administra o caderno.',
};

// Motivos de campo (ApiError.fields[campo]) com texto próprio.
const MOTIVOS_DO_CAMPO: Readonly<Record<string, string>> = {
  weak_password: 'Use pelo menos 10 caracteres, com maiúscula, minúscula, número e símbolo.',
  invalid: 'Verifique este campo.',
};

const MENSAGEM_PADRAO = 'Algo deu errado. Tente de novo.';

/** Mensagem geral a partir do código do erro. Nunca mostra o texto cru da API. */
export function mensagemErro(erro: unknown): string {
  if (erro instanceof ApiError) {
    if (erro.status === 429) return MENSAGENS.RATE_LIMITED;
    return MENSAGENS[erro.code] ?? MENSAGEM_PADRAO;
  }
  return MENSAGEM_PADRAO;
}

/** Mensagem de um campo específico, quando a API marcou esse campo. */
export function erroDoCampo(erro: unknown, campo: string): string | undefined {
  if (!(erro instanceof ApiError)) return undefined;
  const motivo = erro.fields[campo];
  if (!motivo) return undefined;
  return MOTIVOS_DO_CAMPO[motivo] ?? MOTIVOS_DO_CAMPO.invalid;
}

// Códigos cuja mensagem vem da própria API, em português, e explica o limite ao usuário (ex.: 12 post-its por dia).
const CODIGOS_COM_MENSAGEM_DA_API: ReadonlySet<string> = new Set([
  'NOTE_LIMIT_REACHED',
  'PAGE_STICKER_LIMIT_REACHED',
  'ACTIVITY_LIMIT_REACHED',
  'CATEGORY_LIMIT_REACHED',
  'CATEGORY_EXISTS',
  'COLOR_LIMIT_REACHED',
]);

/**
 * Texto para mostrar ao usuário quando uma ação falha. Usa a mensagem da API nos limites e conflitos
 * (ela diz o que aconteceu); no resto, a mensagem genérica de mensagemErro.
 */
export function mensagemParaUsuario(erro: unknown): string {
  if (erro instanceof ApiError && CODIGOS_COM_MENSAGEM_DA_API.has(erro.code) && erro.message) return erro.message;
  return mensagemErro(erro);
}
