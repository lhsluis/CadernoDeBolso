import type { ReactNode } from 'react';
import './caderno.css';

export interface NotaWashiProps {
  children: ReactNode;
  /** Cor da fita washi, em hex. */
  corFita?: string;
}

/** Nota manuscrita (Klee One) presa por uma fita washi. */
export function NotaWashi({ children, corFita = '#f2de9b' }: NotaWashiProps) {
  return (
    <aside className="nota" aria-label="Nota">
      <span className="nota__fita" aria-hidden="true" style={{ backgroundColor: corFita }} />
      <p className="nota__texto">{children}</p>
    </aside>
  );
}
