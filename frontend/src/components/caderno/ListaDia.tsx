import type { CSSProperties } from 'react';
import { textColorFor } from '../../lib/color';
import { PopoverCor } from '../cor/PopoverCor';
import { IconeNota } from './IconeNota';
import { Adesivo } from './adesivos/Adesivo';
import { ordenarItens, type ItemCaderno } from './tipos';
import './caderno.css';

export interface ListaDiaProps<T extends ItemCaderno> {
  tarefas: T[];
  onAlternarFeita: (id: string) => void;
  onMudarCor: (id: string, cor: string) => void;
  onAbrirDetalhe: (tarefa: T) => void;
  minhasCores: string[];
  onSalvarCor: (cor: string) => void;
  onRemoverCor: (cor: string) => void;
  /** Texto quando a lista está vazia. Padrão: o dia não tem nada. */
  textoVazio?: string;
}

/** Primeira linha não vazia da observação, para a prévia sob o título. */
function primeiraLinha(nota: string): string {
  return nota.split('\n').find((linha) => linha.trim() !== '')?.trim() ?? '';
}

/**
 * Tarefas do dia. As com horário vêm primeiro, em blocos coloridos; as sem hora
 * têm uma caixinha desenhada e uma faixa da cor. A caixinha conclui; o título abre o detalhe.
 */
export function ListaDia<T extends ItemCaderno>({
  tarefas,
  onAlternarFeita,
  onMudarCor,
  onAbrirDetalhe,
  minhasCores,
  onSalvarCor,
  onRemoverCor,
  textoVazio = 'Nenhuma tarefa neste dia. Use o + para planejar algo.',
}: ListaDiaProps<T>) {
  if (tarefas.length === 0) {
    return <p className="dia__vazio">{textoVazio}</p>;
  }

  return (
    <ul className="dia__lista">
      {ordenarItens(tarefas).map((tarefa, indice) => {
        const classes = ['dia__item'];
        if (tarefa.horario) classes.push('dia__item--hora');
        if (tarefa.feita) classes.push('dia__item--feita');

        const estilo = {
          '--cor-tarefa': tarefa.cor,
          '--cor-texto-tarefa': textColorFor(tarefa.cor),
          '--i': indice,
        } as CSSProperties;

        return (
          <li key={tarefa.id} className={classes.join(' ')} style={estilo} data-item-id={tarefa.id}>
            {tarefa.horario && <span className="dia__hora">{tarefa.horario}</span>}
            <div className="dia__tarefa">
              <label className="dia__marca">
                <input
                  type="checkbox"
                  className="dia__check"
                  checked={tarefa.feita}
                  aria-label={`Concluída: ${tarefa.titulo}`}
                  onChange={() => onAlternarFeita(tarefa.id)}
                />
                <span className="dia__caixa" aria-hidden="true" />
              </label>
              <button type="button" className="dia__texto" aria-haspopup="dialog" onClick={() => onAbrirDetalhe(tarefa)}>
                <span className="dia__titulo">
                  <span className="dia__palavras">{tarefa.titulo}</span>
                </span>
                {tarefa.nota && <span className="dia__previa-nota">{primeiraLinha(tarefa.nota)}</span>}
              </button>
              {tarefa.nota && <IconeNota />}
              {tarefa.adesivo && <Adesivo emoji={tarefa.adesivo} chave={tarefa.id} tamanho="medio" className="adesivo-canto" />}
            </div>
            <PopoverCor
              nomeTarefa={tarefa.titulo}
              value={tarefa.cor}
              onChange={(cor) => onMudarCor(tarefa.id, cor)}
              minhasCores={minhasCores}
              onSalvarCor={onSalvarCor}
              onRemoverCor={onRemoverCor}
            />
          </li>
        );
      })}
    </ul>
  );
}
