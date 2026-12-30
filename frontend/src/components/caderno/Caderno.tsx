import type { ReactNode } from 'react';
import './caderno.css';

export interface CadernoProps {
  /** Conteúdo da página da esquerda (no celular, vem primeiro). */
  paginaEsquerda: ReactNode;
  /** Conteúdo da página da direita. */
  paginaDireita: ReactNode;
  /** Abas laterais dos meses. */
  abas: ReactNode;
  /** Celular e tablet de uma coluna: esconde uma das páginas (ex.: a folha da nota ocupa a tela). */
  ocultarNoCelular?: 'esquerda' | 'direita';
}

/**
 * Caderno aberto: duas páginas com lombada no computador, uma página em tablet,
 * e uma página ocupando a tela no celular (as abas viram faixa no topo).
 */
export function Caderno({ paginaEsquerda, paginaDireita, abas, ocultarNoCelular }: CadernoProps) {
  const classe = ocultarNoCelular ? `livro livro--oculta-${ocultarNoCelular}` : 'livro';
  return (
    <div className={classe}>
      <div className="livro__paginas">
        <section className="livro__pagina livro__pagina--esquerda" aria-label="Mês">
          {paginaEsquerda}
        </section>
        <div className="livro__lombada" aria-hidden="true" />
        <section className="livro__pagina livro__pagina--direita" aria-label="Dia">
          {paginaDireita}
        </section>
        <span className="livro__fita" aria-hidden="true" />
      </div>
      {abas}
    </div>
  );
}
