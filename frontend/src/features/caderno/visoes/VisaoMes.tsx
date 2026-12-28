import { GradeMes } from '../../../components/caderno/GradeMes';
import type { DataCivil, InicioSemana } from '../../../lib/calendario';
import type { ItensPorDia } from '../../../components/caderno/tipos';
import type { ItemDia } from '../periodos';
import type { Feriado } from '../../feriados/feriados';

export interface VisaoMesProps {
  ano: number;
  /** Mês, 0 a 11. */
  mes: number;
  inicio: InicioSemana;
  diaSelecionado: number;
  chaveHoje: string;
  itens: ItensPorDia<ItemDia>;
  onEscolherDia: (dia: DataCivil) => void;
  onMover: (item: ItemDia, diaOrigem: string, diaDestino: string) => void;
  feriados?: Record<string, Feriado[]>;
}

/** Grade do mês. Arrastar uma atividade para outro dia a move (computador). */
export function VisaoMes({ ano, mes, inicio, diaSelecionado, chaveHoje, itens, onEscolherDia, onMover, feriados }: VisaoMesProps) {
  return (
    <GradeMes
      ano={ano}
      mes={mes}
      inicio={inicio}
      diaSelecionado={diaSelecionado}
      chaveHoje={chaveHoje}
      tarefasPorDia={itens}
      onEscolherDia={onEscolherDia}
      onMover={onMover}
      feriados={feriados}
    />
  );
}
