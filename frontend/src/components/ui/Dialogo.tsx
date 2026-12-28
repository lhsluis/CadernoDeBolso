import { useEffect, useId, useRef, type ReactNode } from 'react';

interface DialogoProps {
  aberto: boolean;
  titulo: string;
  /** Chamado com Esc ou com o fechamento pelo sistema. */
  onFechar: () => void;
  children: ReactNode;
  acoes?: ReactNode;
}

/** Diálogo nativo (<dialog>): foco preso dentro, Esc fecha, foco volta ao botão de origem. */
export function Dialogo({ aberto, titulo, onFechar, children, acoes }: DialogoProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();

  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return;
    if (aberto && !dialogo.open) dialogo.showModal();
    if (!aberto && dialogo.open) dialogo.close();
  }, [aberto]);

  return (
    <dialog
      ref={ref}
      className="dialogo papel"
      aria-labelledby={idTitulo}
      onCancel={(evento) => {
        evento.preventDefault();
        onFechar();
      }}
      onClose={() => {
        if (aberto) onFechar();
      }}
    >
      <h2 id={idTitulo} className="titulo-secao">
        {titulo}
      </h2>
      <div className="dialogo__corpo">{children}</div>
      {acoes ? <div className="dialogo__acoes">{acoes}</div> : null}
    </dialog>
  );
}
