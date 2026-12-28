import type { CSSProperties } from 'react';
import { ROTULOS } from './rotulos';

/** Formas dos adesivos do desenho: traço próprio (não usa o componente de adesivo do app). */
const CORACAO = 'M12 20C5 15 3 12 3 8.5C3 6 5 4.5 7 4.5C9 4.5 11 6 12 7.5C13 6 15 4.5 17 4.5C19 4.5 21 6 21 8.5C21 12 19 15 12 20Z';
const ESTRELA = '12,2.5 14.8,8.6 21.4,9.3 16.5,13.7 17.9,20.3 12,17 6.1,20.3 7.5,13.7 2.6,9.3 9.2,8.6';

/** Adesivo de contorno branco recortado, com uma inclinação. Decorativo (aria-hidden). */
function Adesivo({ forma, cor, giro, className }: { forma: 'coracao' | 'estrela'; cor: string; giro: number; className: string }) {
  return (
    <span className={`adesivo-traco ${className}`} style={{ '--giro': `${giro}deg` } as CSSProperties} aria-hidden="true">
      <svg viewBox="0 0 24 24">
        {forma === 'coracao' ? (
          <>
            <path d={CORACAO} fill="none" stroke="#fff" strokeWidth="4" strokeLinejoin="round" />
            <path d={CORACAO} fill={cor} stroke="var(--tinta)" strokeWidth="1.2" strokeLinejoin="round" />
          </>
        ) : (
          <>
            <polygon points={ESTRELA} fill="none" stroke="#fff" strokeWidth="4" strokeLinejoin="round" />
            <polygon points={ESTRELA} fill={cor} stroke="var(--tinta)" strokeWidth="1.2" strokeLinejoin="round" />
          </>
        )}
      </svg>
    </span>
  );
}

/**
 * Adesivos: à esquerda, um post-it com dois adesivos nos cantos e o "+ adesivo" (até três);
 * à direita, uma atividade com o adesivo colado no canto superior.
 */
export function DiagramaAdesivos() {
  return (
    <figure className="figura adesivos-desenho">
      <div className="adesivos-desenho__par" aria-hidden="true">
        <div className="adesivos-desenho__postit">
          <Adesivo forma="estrela" cor="var(--rosa-cha)" giro={-12} className="adesivo-traco--postit-esq" />
          <Adesivo forma="coracao" cor="var(--salvia)" giro={10} className="adesivo-traco--postit-dir" />
          <p>Post-it</p>
          <span className="adesivos-desenho__linha" />
          <span className="adesivos-desenho__linha adesivos-desenho__linha--curta" />
          <span className="adesivos-desenho__mais">{ROTULOS.maisAdesivo}</span>
        </div>
        <div className="adesivos-desenho__cartao">
          <Adesivo forma="coracao" cor="var(--rosa-cha)" giro={8} className="adesivo-traco--canto" />
          <span className="adesivos-desenho__linha" />
          <span className="adesivos-desenho__linha adesivos-desenho__linha--curta" />
        </div>
      </div>
      <figcaption className="figura__legenda">Adesivos colados no post-it (até três) e na atividade, no canto.</figcaption>
    </figure>
  );
}
