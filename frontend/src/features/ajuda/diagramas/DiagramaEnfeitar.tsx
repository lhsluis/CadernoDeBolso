import type { CSSProperties } from 'react';
import { ROTULOS } from './rotulos';
import './DiagramaEnfeitar.css';

const ESTRELA = '12,2.5 14.8,8.6 21.4,9.3 16.5,13.7 17.9,20.3 12,17 6.1,20.3 7.5,13.7 2.6,9.3 9.2,8.6';

/** Adesivo solto de traço (não usa o componente do app). Decorativo. */
function AdesivoSolto({ cor, giro, className, selecionado = false }: { cor: string; giro: number; className: string; selecionado?: boolean }) {
  return (
    <span
      className={`enfeitar__adesivo ${className}${selecionado ? ' enfeitar__adesivo--selecionado' : ''}`}
      style={{ '--giro': `${giro}deg` } as CSSProperties}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24">
        <polygon points={ESTRELA} fill="none" stroke="#fff" strokeWidth="4" strokeLinejoin="round" />
        <polygon points={ESTRELA} fill={cor} stroke="var(--tinta)" strokeWidth="1.2" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/**
 * Adesivos soltos: uma página com texto e dois adesivos. Fora do modo, eles ficam atrás do texto;
 * no Modo adesivos, o selecionado ganha a moldura tracejada e a barra mostra as ferramentas.
 */
export function DiagramaEnfeitar() {
  return (
    <figure className="figura enfeitar">
      <div className="enfeitar__barra" aria-hidden="true">
        <span className="enfeitar__botao">{ROTULOS.colarAdesivo}</span>
        <span className="enfeitar__botao enfeitar__botao--ligado">{ROTULOS.modoAdesivos}</span>
      </div>
      <div className="enfeitar__pagina" aria-hidden="true">
        <span className="enfeitar__linha" />
        <span className="enfeitar__linha enfeitar__linha--curta" />
        <span className="enfeitar__linha" />
        <span className="enfeitar__linha enfeitar__linha--curta" />
        <AdesivoSolto cor="var(--rosa-cha)" giro={-14} className="enfeitar__adesivo--canto" />
        <AdesivoSolto cor="var(--salvia)" giro={9} className="enfeitar__adesivo--meio" selecionado />
      </div>
      <figcaption className="figura__legenda">
        Adesivos ficam atrás do texto. No modo de adesivos, o selecionado tem a moldura tracejada.
      </figcaption>
    </figure>
  );
}
