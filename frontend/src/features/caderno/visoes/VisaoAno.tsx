import { MinicalendarioAno } from '../../../components/caderno/MinicalendarioAno';
import type { DiaCalendario, InicioSemana } from '../../../lib/calendario';
import type { ItensPorDia } from '../../../components/caderno/tipos';
import type { ItemDia } from '../periodos';
import type { Feriado } from '../../feriados/feriados';

export interface VisaoAnoProps {
  ano: number;
  inicio: InicioSemana;
  mesSelecionado: number;
  itens: ItensPorDia<ItemDia>;
  onEscolherMes: (mes: number) => void;
  onEscolherDia: (dia: DiaCalendario) => void;
  chaveHoje: string;
  feriados?: Record<string, Feriado[]>;
}

/** Os doze meses com uma marca de cor nos dias que têm atividade. Clicar num dia abre o dia. */
export function VisaoAno({ ano, inicio, mesSelecionado, itens, onEscolherMes, onEscolherDia, chaveHoje, feriados }: VisaoAnoProps) {
  return (
    <MinicalendarioAno
      ano={ano}
      inicio={inicio}
      mesSelecionado={mesSelecionado}
      tarefasPorDia={itens}
      onEscolherMes={onEscolherMes}
      onEscolherDia={onEscolherDia}
      chaveHoje={chaveHoje}
      feriados={feriados}
    />
  );
}
