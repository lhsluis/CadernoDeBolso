import { SemanaColunas } from '../../../components/caderno/SemanaColunas';
import type { DiaCalendario } from '../../../lib/calendario';
import type { ItensPorDia } from '../../../components/caderno/tipos';
import type { ItemDia } from '../periodos';
import type { Feriado } from '../../feriados/feriados';

export interface VisaoSemanaProps {
  /** Primeira metade da semana (página da esquerda). */
  dias: DiaCalendario[];
  chaveSelecionada: string;
  chaveHoje: string;
  itens: ItensPorDia<ItemDia>;
  onEscolherDia: (dia: DiaCalendario) => void;
  onMover: (item: ItemDia, diaOrigem: string, diaDestino: string) => void;
  feriados?: Record<string, Feriado[]>;
}

/** Quatro dias da semana em colunas; a outra metade fica na página da direita. */
export function VisaoSemana({ dias, chaveSelecionada, chaveHoje, itens, onEscolherDia, onMover, feriados }: VisaoSemanaProps) {
  return (
    <SemanaColunas
      dias={dias}
      tarefasPorDia={itens}
      chaveSelecionada={chaveSelecionada}
      chaveHoje={chaveHoje}
      onEscolherDia={onEscolherDia}
      onMover={onMover}
      feriados={feriados}
    />
  );
}
