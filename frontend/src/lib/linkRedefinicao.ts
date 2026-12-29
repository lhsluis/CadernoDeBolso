/** Token do link de redefinição, lido do fragmento (#token=...): o fragmento não vai aos logs do servidor. */
export function lerTokenDoFragmento(hash: string): string | null {
  // Query string (?token=) não conta, para o token não ir ao servidor.
  if (hash.startsWith('?')) return null;
  const valor = new URLSearchParams(hash.replace(/^#/, '')).get('token')?.trim();
  return valor ? valor : null;
}

/** Endereço que a pessoa abre. O token vai no fragmento. */
export function linkDeRedefinicao(token: string): string {
  return `${window.location.origin}/redefinir-senha#token=${token}`;
}
