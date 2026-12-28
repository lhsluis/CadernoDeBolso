import { useState } from 'react';

/**
 * Guarda o último valor recebido. Enquanto um novo período carrega, a tela continua com o que já tinha
 * (em vez de piscar vazia).
 */
export function useUltimo<T>(valor: T | undefined): T | undefined {
  const [guardado, setGuardado] = useState<T | undefined>(valor);
  if (valor !== undefined && valor !== guardado) setGuardado(valor);
  return valor ?? guardado;
}
