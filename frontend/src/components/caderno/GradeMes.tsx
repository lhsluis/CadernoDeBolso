import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { gradeDoMes, letrasDaSemana, NOMES_MESES, type DataCivil, type InicioSemana } from '../../lib/calendario';
import { EtiquetaTarefa } from './EtiquetaTarefa';
import type { ItemCaderno, ItensPorDia } from './tipos';
import { nomeCurtoFeriado, rotuloFeriados, type Feriado } from '../../features/feriados/feriados';
import './caderno.css';

/** Etiquetas que cabem numa célula antes de medir a altura real. */
const ETIQUETAS_PADRAO = 3;
/** Altura do número do dia com folga, em px (a medida real vem da tela). */
const ALTURA_NUMERO = 34;
/** Altura de uma etiqueta com o espaço entre elas, em px. */
const ALTURA_ETIQUETA = 19;

export interface GradeMesProps<T extends ItemCaderno> {
  ano: number;
  /** Mês, 0 a 11. */
  mes: number;
  inicio: InicioSemana;
  /** Dia do mês que está selecionado. */
  diaSelecionado: number;
  /** Chave AAAA-MM-DD de hoje, ou null. */
  chaveHoje: string | null;
  tarefasPorDia: ItensPorDia<T>;
  onEscolherDia: (data: DataCivil) => void;
  /** Arrastar um item para outro dia (computador). Recebe o item, o dia de origem e o de destino. */
  onMover?: (item: T, diaOrigem: string, diaDestino: string) => void;
  /** Feriados e pontos facultativos por dia (vazio quando desligados). */
  feriados?: Record<string, Feriado[]>;
}

/**
 * Grade do mês. As linhas ocupam toda a altura disponível e cada dia mostra as etiquetas que cabem
 * nessa altura; o restante vira "+N". Hoje é um círculo a lápis em volta do número; o dia selecionado
 * ganha um fundo de marca-texto. No celular, só pontos de cor.
 */
export function GradeMes<T extends ItemCaderno>({
  ano,
  mes,
  inicio,
  diaSelecionado,
  chaveHoje,
  tarefasPorDia,
  onEscolherDia,
  onMover,
  feriados = {},
}: GradeMesProps<T>) {
  const arrastando = useRef<{ item: T; dia: string } | null>(null);
  const celulas = gradeDoMes(ano, mes, inicio);
  const letras = letrasDaSemana(inicio);
  const linhas = celulas.length / 7;
  const area = useRef<HTMLDivElement>(null);
  const [alturaCelula, setAlturaCelula] = useState(0);

  useLayoutEffect(() => {
    const elemento = area.current;
    if (!elemento) return;
    const medir = () => setAlturaCelula(elemento.clientHeight / linhas);
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(elemento);
    return () => observador.disconnect();
  }, [linhas]);

  // Quantas etiquetas cabem numa célula, pela altura medida (3 até a primeira medição).
  const cabem = alturaCelula > 0 ? Math.max(0, Math.floor((alturaCelula - ALTURA_NUMERO) / ALTURA_ETIQUETA)) : ETIQUETAS_PADRAO;

  return (
    <div className="grade" role="group" aria-label={`Dias de ${NOMES_MESES[mes]} de ${ano}`}>
      <div className="grade__cabecalho" aria-hidden="true">
        {letras.map((letra, indice) => (
          <span key={indice}>{letra}</span>
        ))}
      </div>
      <div className="grade__dias" data-soltos-regiao="mes-grade" ref={area} style={{ '--linhas': linhas } as CSSProperties}>
        {celulas.map((celula) => {
          const tarefas = tarefasPorDia[celula.chave] ?? [];
          // Se não cabem todas, uma vaga fica para o "+N". Com espaço para uma linha só, o título e o "+N" dividem a linha.
          const comMais = tarefas.length > cabem;
          const quantos = comMais ? Math.max(cabem > 0 ? 1 : 0, cabem - 1) : tarefas.length;
          const visiveis = tarefas.slice(0, quantos);
          const extras = tarefas.length - visiveis.length;
          const maisNaLinha = comMais && quantos === 1 && cabem < 2;
          const pontos = tarefas.slice(0, ETIQUETAS_PADRAO);
          const selecionado = celula.doMes && celula.dia === diaSelecionado;
          const eHoje = celula.chave === chaveHoje;
          const classes = ['grade__dia'];
          if (!celula.doMes) classes.push('grade__dia--fora');
          if (eHoje) classes.push('grade__dia--hoje');

          const quantidade = tarefas.length === 1 ? '1 tarefa' : `${tarefas.length} tarefas`;
          const feriadosDia = feriados[celula.chave] ?? [];
          if (feriadosDia.length && celula.doMes) classes.push('grade__dia--feriado');
          const rotulo = `${celula.dia} de ${NOMES_MESES[celula.mes].toLowerCase()}${tarefas.length ? `, ${quantidade}` : ''}${feriadosDia.length ? `, ${feriadosDia.some((f) => f.tipo === 'feriado') ? 'feriado' : 'ponto facultativo'}: ${rotuloFeriados(feriadosDia)}` : ''}`;

          const renderizarEtiqueta = (tarefa: T) => (
            <span
              key={tarefa.id}
              className={onMover ? 'grade__arrasto' : undefined}
              draggable={onMover ? true : undefined}
              onDragStart={onMover ? () => (arrastando.current = { item: tarefa, dia: celula.chave }) : undefined}
            >
              <EtiquetaTarefa titulo={tarefa.titulo} cor={tarefa.cor} adesivo={tarefa.adesivo} chave={tarefa.id} />
            </span>
          );

          return (
            <button
              key={celula.chave}
              type="button"
              className={classes.join(' ')}
              aria-label={rotulo}
              aria-pressed={selecionado}
              aria-current={eHoje ? 'date' : undefined}
              onClick={() => onEscolherDia(celula)}
              onDragOver={onMover ? (evento) => evento.preventDefault() : undefined}
              onDrop={
                onMover
                  ? (evento) => {
                      evento.preventDefault();
                      const origem = arrastando.current;
                      arrastando.current = null;
                      if (origem && origem.dia !== celula.chave) onMover(origem.item, origem.dia, celula.chave);
                    }
                  : undefined
              }
            >
              <span className="grade__numero">{celula.dia}</span>
              {feriadosDia.length > 0 && celula.doMes && (
                <span className="grade__feriado" aria-hidden="true">{nomeCurtoFeriado(feriadosDia[0])}</span>
              )}
              {tarefas.length > 0 && (
                <>
                  <span className="grade__etiquetas" aria-hidden="true">
                    {maisNaLinha ? (
                      <span className="grade__linha">
                        {visiveis.map((tarefa) => renderizarEtiqueta(tarefa))}
                        <span className="grade__mais">+{extras}</span>
                      </span>
                    ) : (
                      <>
                        {visiveis.map((tarefa) => renderizarEtiqueta(tarefa))}
                        {extras > 0 && <span className="grade__mais">+{extras}</span>}
                      </>
                    )}
                  </span>
                  <span className="grade__pontos" aria-hidden="true">
                    {pontos.map((tarefa) => (
                      <span key={tarefa.id} className="grade__ponto" style={{ backgroundColor: tarefa.cor }} />
                    ))}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
