import { useEffect } from 'react';
import { aoVoltarARede } from '../../../lib/conexao';
import { relerAteVoltar } from '../../../lib/recuperacao';
import { usoOffline } from '../../../lib/leituraOffline';
import { invalidarDadosDoCaderno } from './revalidacao';

/** Intervalo entre tentativas automáticas enquanto a tela mostra cópia guardada e está visível. */
export const INTERVALO_TENTATIVA_MS = 30_000;

/**
 * Relê os dados sem recarregar a página: quando a internet volta, e de tempos em tempos (só com a aba visível
 * e só se a tela estiver usando cópia guardada). `releráUsuario` relê /auth/me.
 */
export function useRecuperacaoDeRede(usuarioId: number | null, releráUsuario: () => Promise<void>): void {
  useEffect(() => {
    const reler = () => {
      invalidarDadosDoCaderno(usuarioId);
      releráUsuario().catch(() => undefined);
    };
    const tentarDeNovo = () => {
      if (document.visibilityState !== 'visible' || usoOffline() === null) return;
      reler();
    };
    const intervalo = window.setInterval(tentarDeNovo, INTERVALO_TENTATIVA_MS);
    document.addEventListener('visibilitychange', tentarDeNovo);
    // Ao voltar a rede: relê já e tenta de novo em segundos se a primeira releitura falhar (não só em 30 s).
    let cancelarVolta: (() => void) | undefined;
    const soltarVolta = aoVoltarARede(() => {
      cancelarVolta?.();
      cancelarVolta = relerAteVoltar(reler, () => usoOffline() !== null);
    });
    return () => {
      window.clearInterval(intervalo);
      document.removeEventListener('visibilitychange', tentarDeNovo);
      cancelarVolta?.();
      soltarVolta();
    };
  }, [usuarioId, releráUsuario]);
}
