// Código de convite: XXXX-XXXX-XXXX (12 caracteres alfanuméricos, em maiúsculas).

const TAMANHO = 12;

/** Formata enquanto digita: XXXX-XXXX-XXXX. Ignora o que não é letra ou número. */
export function formatInviteCode(raw: string): string {
  const limpo = normalizeInviteCode(raw).slice(0, TAMANHO);
  return limpo.match(/.{1,4}/g)?.join('-') ?? '';
}

/** Valor enviado à API: sem hífens e em maiúsculas. */
export function normalizeInviteCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Lê o código do fragmento #convite=CODIGO. Fragmento não vai aos logs do servidor. Devolve null se ausente. */
export function lerConviteDoFragmento(hash: string): string | null {
  // Só aceita fragmento: query string (?convite=) não conta, para o código não ir ao servidor.
  if (hash.startsWith('?')) return null;
  const parametros = new URLSearchParams(hash.replace(/^#/, ''));
  const valor = parametros.get('convite');
  if (!valor) return null;
  const formatado = formatInviteCode(valor);
  return formatado === '' ? null : formatado;
}
