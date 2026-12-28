import { textColorFor } from '../../lib/color';
import { IconeNota } from './IconeNota';
import { Adesivo } from './adesivos/Adesivo';
import './caderno.css';

export interface EtiquetaTarefaProps {
  titulo: string;
  /** Cor de fundo em hex. */
  cor: string;
  /** Permite até duas linhas (usado nas colunas da semana). */
  duasLinhas?: boolean;
  /** Mostra o ícone de papel quando a tarefa tem observação. */
  temNota?: boolean;
  /** Adesivo colado ao lado do título (pequeno). */
  adesivo?: string | null;
  /** Chave estável da tarefa, para a inclinação do adesivo. */
  chave?: string;
}

/**
 * Etiqueta colorida com o título da tarefa, em uma linha com reticências.
 * Em células estreitas, o CSS esconde o texto e deixa só a cor.
 */
export function EtiquetaTarefa({ titulo, cor, duasLinhas = false, temNota = false, adesivo = null, chave }: EtiquetaTarefaProps) {
  return (
    <span
      className={duasLinhas ? 'etiqueta etiqueta--duas' : 'etiqueta'}
      style={{ backgroundColor: cor, color: textColorFor(cor) }}
      title={titulo}
    >
      <span className="etiqueta__conteudo">
        {adesivo && <Adesivo emoji={adesivo} chave={chave ?? titulo} tamanho="pequeno" className="etiqueta__adesivo" />}
        <span className="etiqueta__texto">{titulo}</span>
        {temNota && <IconeNota tamanho={12} />}
      </span>
    </span>
  );
}
