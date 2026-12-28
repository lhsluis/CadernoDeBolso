import type { ReactNode } from 'react';

/**
 * Moldura dos exemplos: dados fictícios, sem interação. "inert" tira o foco e os cliques, e aria-hidden
 * esconde o exemplo do leitor de tela (o texto do guia ao lado já diz o mesmo).
 */
export function ExemploMoldura({ children }: { children: ReactNode }) {
  return (
    <div className="exemplo" inert aria-hidden="true">
      <p className="exemplo__etiqueta">Exemplo</p>
      {children}
    </div>
  );
}
