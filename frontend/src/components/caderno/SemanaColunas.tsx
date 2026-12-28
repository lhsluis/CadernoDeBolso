import type { CSSProperties } from 'react';
import { NOMES_DIAS, type DiaCalendario } from '../../lib/calendario';
import { useRef } from 'react';
import { EtiquetaTarefa } from './EtiquetaTarefa';
import type { ItemCaderno, ItensPorDia } from './tipos';
import './caderno.css';

const MAXIMO_ETIQUETAS = 6;

export interface SemanaColunasProps<T extends ItemCaderno> {
  dias: DiaCalendario[];
  tarefasPorDia: ItensPorDia<T>;
  chaveSelecionada: string;
  chaveHoje: string;
  onEscolherDia: (dia: DiaCalendario) => void;
  /** Arrastar para outro dia (computador). */
  onMover?: (item: T, diaOrigem: string, diaDestino: string) => void;
}

/**
 * Colunas de dias da semana. Numa página do computador, quatro (ou três) colunas que vão até o pé
 * da página; no celular, uma lista. Cada coluna mostra o nome, o número e as tarefas com título (até duas linhas).
 */
export function SemanaColunas<T extends ItemCaderno>({
  dias,
  tarefasPorDia,
  chaveSelecionada,
  chaveHoje,
  onEscolherDia,
  onMover,
}: SemanaColunasProps<T>) {
  const arrastando = useRef<{ item: T; dia: string } | null>(null);
  const estilo = { '--colunas': dias.length } as CSSProperties;
  return (
    <ol className="semana" style={estilo}>
      {dias.map((dia) => {
        const lista = tarefasPorDia[dia.chave] ?? [];
        const visiveis = lista.slice(0, MAXIMO_ETIQUETAS);
        const extras = lista.length - visiveis.length;
        const classes = ['semana__dia'];
        if (dia.chave === chaveHoje) classes.push('semana__dia--hoje');
        const rotulo = `${NOMES_DIAS[dia.diaSemana]}, ${dia.dia}, ${lista.length === 1 ? '1 tarefa' : `${lista.length} tarefas`}`;
        return (
          <li key={dia.chave}>
            <button
              type="button"
              className={classes.join(' ')}
              aria-pressed={dia.chave === chaveSelecionada}
              aria-label={rotulo}
              onClick={() => onEscolherDia(dia)}
              onDragOver={onMover ? (evento) => evento.preventDefault() : undefined}
              onDrop={
                onMover
                  ? (evento) => {
                      evento.preventDefault();
                      const origem = arrastando.current;
                      arrastando.current = null;
                      if (origem && origem.dia !== dia.chave) onMover(origem.item, origem.dia, dia.chave);
                    }
                  : undefined
              }
            >
              <span className="semana__cabeca">
                <span className="semana__nome">{NOMES_DIAS[dia.diaSemana].slice(0, 3)}</span>
                <span className="semana__numero">{dia.dia}</span>
              </span>
              <span className="semana__etiquetas" aria-hidden="true">
                {visiveis.map((tarefa) => (
                  <span
                    key={tarefa.id}
                    className={onMover ? 'grade__arrasto' : undefined}
                    draggable={onMover ? true : undefined}
                    onDragStart={onMover ? () => (arrastando.current = { item: tarefa, dia: dia.chave }) : undefined}
                  >
                    <EtiquetaTarefa
                      titulo={tarefa.titulo}
                      cor={tarefa.cor}
                      duasLinhas
                      temNota={Boolean(tarefa.nota)}
                      adesivo={tarefa.adesivo}
                      chave={tarefa.id}
                    />
                  </span>
                ))}
                {extras > 0 && <span className="grade__mais">+{extras}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
