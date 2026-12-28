import { useEffect, useRef, type CSSProperties } from 'react';
import { ABREVIACOES_MESES, NOMES_MESES } from '../../lib/calendario';
import { textColorFor } from '../../lib/color';
import { CORES_PRONTAS } from '../cor/paleta';
import './caderno.css';

export interface AbasMesesProps {
  /** Mês mostrado, 0 a 11. */
  mesSelecionado: number;
  /** Mês atual de verdade, ou null se o ano mostrado não é o atual. */
  mesAtual: number | null;
  onEscolher: (mes: number) => void;
}

/**
 * Doze abas de mês em pastéis. Ficam na lateral direita do caderno (computador e tablet)
 * e viram uma faixa rolável no topo (celular). A aba do mês atual sai mais para fora.
 */
export function AbasMeses({ mesSelecionado, mesAtual, onEscolher }: AbasMesesProps) {
  const lista = useRef<HTMLDivElement>(null);

  // No celular, a faixa rola até o mês escolhido. No computador a lista não rola.
  useEffect(() => {
    const botao = lista.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (!botao || !window.matchMedia('(max-width: 639px)').matches) return;
    botao.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [mesSelecionado]);

  return (
    <nav className="abas" aria-label="Meses" ref={lista}>
      {ABREVIACOES_MESES.map((abreviacao, mes) => {
        const cor = CORES_PRONTAS[mes].hex;
        const estilo = {
          '--cor-aba': cor,
          '--cor-texto-aba': textColorFor(cor),
          '--i': mes,
        } as CSSProperties;
        const selecionado = mes === mesSelecionado;
        const atual = mes === mesAtual;
        return (
          <button
            key={NOMES_MESES[mes]}
            type="button"
            className={`aba${atual ? ' aba--atual' : ''}`}
            style={estilo}
            aria-pressed={selecionado}
            aria-current={atual ? 'date' : undefined}
            aria-label={`${NOMES_MESES[mes]}${atual ? ', mês atual' : ''}`}
            onClick={() => onEscolher(mes)}
          >
            {abreviacao}
          </button>
        );
      })}
    </nav>
  );
}
