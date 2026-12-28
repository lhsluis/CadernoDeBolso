import { useState } from 'react';
import type { Estacao } from '../../lib/calendario';
import { caminhoCena, cenaDaSessao, posicaoCelular } from '../../lib/cenas';
import './caderno.css';

export interface IlustracaoEstacaoProps {
  estacao: Estacao;
  /** Página da direita: a metade direita do mesmo panorama, sem repetir o ponto de interesse. */
  continuacao?: boolean;
  /** Página da esquerda com a continuação ao lado (Semana em duas páginas): a borda da dobra não dissolve. */
  dobra?: boolean;
  /** Cena fixa (0 a 1). Sem ela, a cena vem da rotação por login e por dia. */
  cena?: number;
}

/**
 * Panorama decorativo da estação do mês: pintura em WebP (1560 x 240, duas páginas de 780 x 120).
 * A página da esquerda mostra a metade esquerda; a continuação, a direita. Não é lido por leitores de tela.
 */
export function IlustracaoEstacao({ estacao, continuacao = false, dobra = false, cena }: IlustracaoEstacaoProps) {
  // Uma leitura por montagem: a cena não muda enquanto o caderno estiver aberto.
  const [indiceSessao] = useState(() => cenaDaSessao());
  const indice = cena ?? indiceSessao;

  return (
    <div
      className={`ilustracao ilustracao--${estacao}${continuacao ? ' ilustracao--continuacao' : ''}${dobra ? ' ilustracao--dobra' : ''}`}
      aria-hidden="true"
    >
      <img className="ilustracao__imagem" src={caminhoCena(estacao, indice)} alt="" width={3120} height={240} decoding="async" draggable={false} style={{ objectPosition: posicaoCelular(estacao, indice) }} />
    </div>
  );
}
