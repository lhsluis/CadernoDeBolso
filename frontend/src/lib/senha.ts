// Regras de senha espelhadas do backend (schemas.py): mínimo 10 e as quatro classes de caracteres.
export const SENHA_MINIMA = 10;

/** Devolve a mensagem do primeiro problema, ou undefined se a senha passa. */
export function validarSenha(senha: string): string | undefined {
  if (senha.length < SENHA_MINIMA) return `Use pelo menos ${SENHA_MINIMA} caracteres.`;
  const falta = !/[a-z]/.test(senha) || !/[A-Z]/.test(senha) || !/[0-9]/.test(senha) || !/[^A-Za-z0-9\s]/.test(senha);
  if (falta) return 'Use maiúscula, minúscula, número e símbolo.';
  return undefined;
}
