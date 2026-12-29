import type { Feriado } from '../feriados/feriados';
import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ListaDia } from '../../components/caderno/ListaDia';
import { PostIts, type DadosPostIt, type PostItNota } from '../../components/caderno/PostIts';
import { SemanaColunas } from '../../components/caderno/SemanaColunas';
import type { ItensPorDia } from '../../components/caderno/tipos';
import type { DiaCalendario } from '../../lib/calendario';
import type { ItemDia } from './periodos';
import { postItFeriado, type PostItFeriado } from '../feriados/postItFeriados';
import { IlustracaoEstacao } from '../../components/caderno/IlustracaoEstacao';
import type { Estacao } from '../../lib/calendario';

export interface PaginaDireitaProps {
  semana: boolean;
  /** Título da página: data por extenso do dia, ou faixa da semana (na semana, a esquerda já mostra a faixa). */
  titulo: string;
  /** Estação do mês: o espelho do cabeçalho da semana usa a mesma ilustração da esquerda. */
  estacao: Estacao;
  /** Visão do dia: atividades sem hora ficam aqui; nas outras, todas. */
  apenasSemHora: boolean;
  itensDoDia: ItemDia[];
  /** Metade da semana que fica nesta página. */
  diasDaSemana: DiaCalendario[];
  /** Os sete dias da semana (as duas metades): o post-it de feriado da Semana sai de todos. */
  semanaInteira?: DiaCalendario[];
  itensDaSemana: ItensPorDia<ItemDia>;
  /** Feriados por dia (vazio quando desligados). */
  feriados?: Record<string, Feriado[]>;
  chaveSelecionada: string;
  chaveHoje: string;
  onEscolherDia: (dia: DiaCalendario) => void;
  onMoverNaSemana: (item: ItemDia, diaOrigem: string, diaDestino: string) => void;
  notas: PostItNota[];
  onCriarPostIt: (dados: DadosPostIt) => Promise<void>;
  onEditarPostIt: (id: string, dados: DadosPostIt) => Promise<void>;
  onExcluirPostIt: (id: string) => Promise<void>;
  /** Tempo do dia: conteúdo pronto (PostItTempo) ou null quando não há o que mostrar. */
  tempo: ReactNode;
  onAlternarFeita: (item: ItemDia) => void;
  onMudarCor: (item: ItemDia, cor: string) => void;
  onAbrirDetalhe: (item: ItemDia) => void;
  minhasCores: string[];
  onSalvarCor: (cor: string) => void;
  onRemoverCor: (cor: string) => void;
  contagem: string;
  /** Entrada do modo de adesivos (no cabeçalho dos post-its). */
  entradaAdesivos?: ReactNode;
  /** Lista do dia ainda não chegou: mostra "Carregando…" em vez de uma lista vazia. */
  carregandoDia: boolean;
  /** Falha ao ler o dia: mensagem com "Tentar de novo". */
  erroDia: string | null;
  onTentarDia: () => void;
}

/** Post-its de feriado do período: na Semana, um por dia com feriado (com a data); no dia, mês e ano, o dia selecionado. */
function feriadosDoPeriodo(props: PaginaDireitaProps): PostItFeriado[] {
  const { feriados = {}, semana, semanaInteira = [], chaveSelecionada } = props;
  if (semana) {
    return semanaInteira.flatMap((dia) => {
      const post = postItFeriado(dia.chave, feriados[dia.chave] ?? [], true);
      return post ? [post] : [];
    });
  }
  const post = postItFeriado(chaveSelecionada, feriados[chaveSelecionada] ?? [], false);
  return post ? [post] : [];
}

/** Página da direita. No dia, no mês e no ano: lista do dia, post-its do dia e o tempo. Na semana: a outra metade e post-its da semana. */
export function PaginaDireita(props: PaginaDireitaProps) {
  const { semana, titulo, contagem } = props;
  const postItsFeriado = feriadosDoPeriodo(props);
  if (semana) {
    return (
      <div className="pagina-direita pagina-direita--semana">
        {/* Sem repetir a faixa da semana: a paisagem continua no alto, na mesma altura da esquerda, sem a casa.
            A linha do título fica invisível, só para ocupar o mesmo espaço e alinhar as colunas. */}
        <header className="pagina__cabecalho pagina__cabecalho--espelho" aria-hidden="true">
          <IlustracaoEstacao estacao={props.estacao} continuacao />
          <div className="pagina__linha-mes pagina__linha-mes--espelho">
            <span className="pagina__titulo">&nbsp;</span>
            <span className="pagina__ano">
              <span className="pagina__seta">‹</span>
              <span className="pagina__seta">›</span>
            </span>
          </div>
        </header>
        <SemanaColunas
          dias={props.diasDaSemana}
          tarefasPorDia={props.itensDaSemana}
          feriados={props.feriados}
          chaveSelecionada={props.chaveSelecionada}
          chaveHoje={props.chaveHoje}
          onEscolherDia={props.onEscolherDia}
          onMover={props.onMoverNaSemana}
        />
        <PostIts notas={props.notas} onCriar={props.onCriarPostIt} onEditar={props.onEditarPostIt} onExcluir={props.onExcluirPostIt} entradaAdesivos={props.entradaAdesivos} feriados={postItsFeriado} />
        {/* Área da página direita para os adesivos soltos: uma caixa real mesmo onde a página some na grade (deitado). */}
        <span className="pagina-direita__area" data-soltos-regiao="pagina-direita" aria-hidden="true" />
      </div>
    );
  }

  const lista = props.apenasSemHora ? props.itensDoDia.filter((item) => !item.horario) : props.itensDoDia;
  return (
    <div className="pagina-direita" data-soltos-regiao="pagina-direita">
      <header className="pagina__cabecalho" data-soltos-regiao="cabecalho-direita">
        <div className="pagina__bloco-titulo">
          <h2 className="pagina__titulo pagina__titulo--data">{titulo}</h2>
        </div>
        <p className="pagina__contagem">{contagem}</p>
      </header>

      {props.erroDia ? (
        <div className="caderno__estado caderno__estado--erro" role="alert">
          <p>{props.erroDia}</p>
          <button type="button" className="botao-tentar" onClick={props.onTentarDia}>
            Tentar de novo
          </button>
        </div>
      ) : props.carregandoDia ? (
        <p className="caderno__estado" aria-live="polite">
          Carregando…
        </p>
      ) : (
        <ListaDia
          tarefas={lista}
          onAlternarFeita={(id) => {
            const item = props.itensDoDia.find((i) => i.id === id);
            if (item) props.onAlternarFeita(item);
          }}
          onMudarCor={(id, cor) => {
            const item = props.itensDoDia.find((i) => i.id === id);
            if (item) props.onMudarCor(item, cor);
          }}
          onAbrirDetalhe={props.onAbrirDetalhe}
          minhasCores={props.minhasCores}
          onSalvarCor={props.onSalvarCor}
          onRemoverCor={props.onRemoverCor}
          textoVazio={
            props.itensDoDia.length > 0 ? 'Todas as atividades deste dia têm horário e estão na linha do dia.' : undefined
          }
        />
      )}
      {!props.carregandoDia && !props.erroDia && props.itensDoDia.length === 0 && (
        <Link to="/ajuda" className="dia__ajuda">
          Precisa de ajuda?
        </Link>
      )}

      <div className="pagina-direita__extras" style={{ '--i': 1 } as CSSProperties}>
        <PostIts notas={props.notas} onCriar={props.onCriarPostIt} onEditar={props.onEditarPostIt} onExcluir={props.onExcluirPostIt} entradaAdesivos={props.entradaAdesivos} feriados={postItsFeriado} />
        {props.tempo}
      </div>
    </div>
  );
}
