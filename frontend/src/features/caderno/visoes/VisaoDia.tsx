import { LinhaDoDia } from '../../../components/caderno/LinhaDoDia';
import type { ItemDia } from '../periodos';
import { rotuloFeriados, type Feriado } from '../../feriados/feriados';

export interface VisaoDiaProps {
  /** Atividades do dia (com e sem hora). */
  itens: ItemDia[];
  onAlternarFeita: (item: ItemDia) => void;
  onAbrirDetalhe: (item: ItemDia) => void;
  minutoFoco: number;
  minutoAtual: number | null;
  /** Feriados e pontos facultativos do dia (vazio quando desligados). */
  feriados?: Feriado[];
}

/** Linha das 24 horas do dia. As atividades sem hora ficam na lista da página da direita. */
export function VisaoDia({ itens, onAlternarFeita, onAbrirDetalhe, minutoFoco, minutoAtual, feriados = [] }: VisaoDiaProps) {
  return (
    <>
    {feriados.length > 0 && (
      <p className="dia-feriado">
        {feriados.some((f) => f.tipo === 'feriado') ? 'Feriado' : 'Ponto facultativo'}: {rotuloFeriados(feriados)}
      </p>
    )}
    <LinhaDoDia
      tarefas={itens}
      onAlternarFeita={(id) => {
        const item = itens.find((i) => i.id === id);
        if (item) onAlternarFeita(item);
      }}
      onAbrirDetalhe={onAbrirDetalhe}
      minutoFoco={minutoFoco}
      minutoAtual={minutoAtual}
    />
    </>
  );
}
