import { gradeDoMes, NOMES_MESES, ABREVIACOES_MESES, type DiaCalendario, type InicioSemana } from '../../lib/calendario';
import type { ItemCaderno, ItensPorDia } from './tipos';
import { rotuloFeriados, type Feriado } from '../../features/feriados/feriados';
import './caderno.css';

export interface MinicalendarioAnoProps {
  ano: number;
  inicio: InicioSemana;
  /** Mês selecionado, 0 a 11. */
  mesSelecionado: number;
  tarefasPorDia: ItensPorDia<ItemCaderno>;
  onEscolherMes: (mes: number) => void;
  /** Quando informado, cada dia vira um botão (leva ao dia). */
  onEscolherDia?: (dia: DiaCalendario) => void;
  /** Chave AAAA-MM-DD de hoje: ganha o círculo a lápis. */
  chaveHoje?: string | null;
  /** Feriados e pontos facultativos por dia (vazio quando desligados). */
  feriados?: Record<string, Feriado[]>;
  /** Chave AAAA-MM-DD do dia escolhido na página da direita: ganha fundo e aria-pressed. */
  chaveSelecionada?: string | null;
}

/** Doze minicalendários do ano, com um ponto de cor nos dias que têm atividade. */
export function MinicalendarioAno({ ano, inicio, mesSelecionado, tarefasPorDia, onEscolherMes, onEscolherDia, chaveHoje = null, feriados = {}, chaveSelecionada = null }: MinicalendarioAnoProps) {
  return (
    <ul className="ano-minis">
      {NOMES_MESES.map((nome, mes) => {
        const celulas = gradeDoMes(ano, mes, inicio);
        const total = celulas
          .filter((celula) => celula.doMes)
          .reduce((soma, celula) => soma + (tarefasPorDia[celula.chave]?.length ?? 0), 0);
        const rotulo = `${nome} de ${ano}, ${total === 1 ? '1 tarefa' : `${total} tarefas`}`;
        const grade = (
          <span className="mini__grade" aria-hidden={onEscolherDia ? undefined : true}>
            {celulas.map((celula) => {
              const tarefas = tarefasPorDia[celula.chave] ?? [];
              const feriadosDia = celula.doMes ? (feriados[celula.chave] ?? []) : [];
              const selecionado = celula.doMes && celula.chave === chaveSelecionada;
              const classes = `mini__dia${celula.doMes ? '' : ' mini__dia--fora'}${celula.doMes && celula.chave === chaveHoje ? ' mini__dia--hoje' : ''}${feriadosDia.length ? ' mini__dia--feriado' : ''}${selecionado ? ' mini__dia--selecionado' : ''}`;
              const textoFeriado = feriadosDia.length ? `, ${rotuloFeriados(feriadosDia)}` : '';
              const conteudo = (
                <>
                  {celula.doMes ? celula.dia : ''}
                  {celula.doMes && tarefas.length > 0 && <span className="mini__ponto" style={{ backgroundColor: tarefas[0].cor }} />}
                  {feriadosDia.length > 0 && <span className="mini__feriado" aria-hidden="true" />}
                </>
              );
              if (!onEscolherDia || !celula.doMes) {
                return (
                  <span key={celula.chave} className={classes}>
                    {conteudo}
                  </span>
                );
              }
              return (
                <button
                  key={celula.chave}
                  type="button"
                  className={`${classes} mini__dia--botao`}
                  aria-pressed={selecionado}
                  aria-current={celula.chave === chaveHoje ? 'date' : undefined}
                  aria-label={`${celula.dia} de ${NOMES_MESES[mes].toLowerCase()}, ${tarefas.length === 1 ? '1 tarefa' : `${tarefas.length} tarefas`}${textoFeriado}`}
                  onClick={() => onEscolherDia(celula)}
                >
                  {conteudo}
                </button>
              );
            })}
          </span>
        );

        if (onEscolherDia) {
          return (
            <li key={nome} className="mini mini--com-dias" data-soltos-regiao={`ano-mes-${mes}`} aria-pressed={mes === mesSelecionado}>
              <button type="button" className="mini__titulo" aria-label={rotulo} onClick={() => onEscolherMes(mes)}>
                <span className="mini__nome" aria-hidden="true">
                  {ABREVIACOES_MESES[mes]}
                </span>
              </button>
              {grade}
            </li>
          );
        }

        return (
          <li key={nome} data-soltos-regiao={`ano-mes-${mes}`}>
            <button type="button" className="mini" aria-pressed={mes === mesSelecionado} aria-label={rotulo} onClick={() => onEscolherMes(mes)}>
              <span className="mini__nome" aria-hidden="true">
                {ABREVIACOES_MESES[mes]}
              </span>
              {grade}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
