import type { CSSProperties } from 'react';
import { ExemploMoldura } from './ExemploMoldura';

/** Atividade com cor, caixinha para marcar e o ícone de observação, como aparece na lista do dia. */
export function ExemploCartao() {
  return (
    <ExemploMoldura>
      <div className="exemplo__cartao" style={{ '--cor-cartao': 'var(--salvia)' } as CSSProperties}>
        <span className="exemplo__caixa" />
        <span className="exemplo__corpo">
          <span className="exemplo__titulo">Consulta no dentista</span>
          <span className="exemplo__subtitulo">Levar a carteirinha e os exames.</span>
        </span>
        <svg className="exemplo__nota" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path d="M4 1.5h5.5L13 5v9.5H4z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M6.5 8h4M6.5 11h4" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      </div>
      <div className="exemplo__cartao exemplo__cartao--feita" style={{ '--cor-cartao': 'var(--ceu)' } as CSSProperties}>
        <span className="exemplo__caixa exemplo__caixa--marcada" />
        <span className="exemplo__corpo">
          <span className="exemplo__titulo">Pagar a conta de luz</span>
        </span>
      </div>
    </ExemploMoldura>
  );
}
