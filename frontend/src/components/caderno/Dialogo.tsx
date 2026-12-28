import { useEffect, useRef, type ReactNode } from 'react';
import './caderno.css';

export interface DialogoProps {
  /** Nome acessível do diálogo. */
  rotulo: string;
  /** Chamado quando o diálogo fecha por qualquer motivo (Esc, clique fora, botão). */
  onFechar: () => void;
  className?: string;
  children: ReactNode;
}

/**
 * Diálogo modal nativo (showModal): prende o foco, fecha com Esc e devolve o foco a quem o abriu.
 * Monte o componente só quando o diálogo deve estar aberto; ao desmontar, ele fecha.
 * Clique no fundo (fora do papel) também fecha.
 */
export function Dialogo({ rotulo, onFechar, className = '', children }: DialogoProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const fecharRef = useRef(onFechar);
  useEffect(() => {
    fecharRef.current = onFechar;
  }, [onFechar]);

  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return;
    const retorno = document.activeElement as HTMLElement | null;
    if (!dialogo.open) dialogo.showModal();

    // StrictMode monta duas vezes: o 'close' atrasado da primeira montagem chega com o diálogo já reaberto.
    const aoFechar = () => { if (!dialogo.open) fecharRef.current(); };
    dialogo.addEventListener('close', aoFechar);
    return () => {
      dialogo.removeEventListener('close', aoFechar);
      if (dialogo.open) dialogo.close();
      retorno?.focus?.({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={`caderno-dialogo ${className}`.trim()}
      aria-label={rotulo}
      onClick={(evento) => {
        // Clique direto no próprio <dialog> (fora do papel) é clique no fundo.
        if (evento.target === evento.currentTarget) evento.currentTarget.close();
      }}
    >
      {children}
    </dialog>
  );
}
