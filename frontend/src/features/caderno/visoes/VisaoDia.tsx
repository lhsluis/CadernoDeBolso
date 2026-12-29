import { LinhaDoDia } from '../../../components/caderno/LinhaDoDia';
import type { ItemDia } from '../periodos';

export interface VisaoDiaProps {
  /** Atividades do dia (com e sem hora). */
  itens: ItemDia[];
  onAlternarFeita: (item: ItemDia) => void;
  onAbrirDetalhe: (item: ItemDia) => void;
  minutoFoco: number;
  minutoAtual: number | null;
}

/** Linha das 24 horas do dia. As atividades sem hora ficam na lista da página da direita. */
export function VisaoDia({ itens, onAlternarFeita, onAbrirDetalhe, minutoFoco, minutoAtual }: VisaoDiaProps) {
  return (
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
  );
}
