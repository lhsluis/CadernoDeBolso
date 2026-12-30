import { useMemo, useSyncExternalStore } from 'react';
import { ouvirRascunhosDiario, rascunhosNovosNoIntervalo, versaoRascunhosDiario } from '../../../components/caderno/diario/rascunho';

/** Rascunhos de notas novas da conta no intervalo (dias). Reage a cada gravação ou apagamento. */
export function useRascunhosNovos(usuarioId: number | null, from: string, to: string) {
  const versao = useSyncExternalStore(ouvirRascunhosDiario, versaoRascunhosDiario, () => 0);
  return useMemo(() => {
    void versao;
    return usuarioId === null ? [] : rascunhosNovosNoIntervalo(usuarioId, from, to);
  }, [usuarioId, from, to, versao]);
}
