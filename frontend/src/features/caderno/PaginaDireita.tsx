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
import { BotaoNota } from '../../components/caderno/diario/BotaoNota';
import { LinksDiario } from '../../components/caderno/diario/LinksDiario';
import { dataDaChave, rotuloDiaCurto } from '../../components/caderno/diario/paginacao';
import type { ResumoNota } from '../../components/caderno/diario/tipos';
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
  /** Folha de escrita, leitura ou edição de nota: substitui a página (sem adesivos por cima). */
  folha?: ReactNode;
  /** Notas do diário do período: o dia (Dia, Mês e Ano) ou os sete dias (Semana). */
  notasDiario: ResumoNota[];
  onAbrirNota: (id: string) => void;
  onNovaNota: () => void;
  /** Falha ao carregar as notas: mensagem com "Tentar de novo" no lugar dos links. */
  erroNotas?: string | null;
  onTentarNotas?: () => void;
  /** Rascunhos de notas novas ainda não salvas do período (dia de cada um). */
  rascunhos?: Array<{ chave: string; titulo: string }>;
  onAbrirRascunho?: (chave: string) => void;
}

/** Links das notas e, junto, os rascunhos não salvos (um item discreto que reabre a folha). */
function NotasDoPeriodo(props: PaginaDireitaProps) {
  const rascunhos = props.rascunhos ?? [];
  const itensRascunho = rascunhos.length > 0 && props.onAbrirRascunho && (
    <ul className="diario-rascunhos" aria-label="Rascunhos não salvos">
      {rascunhos.map((rascunho) => (
        <li key={rascunho.chave}>
          <button type="button" className="diario-rascunho" onClick={() => props.onAbrirRascunho?.(rascunho.chave)}>
            <span className="diario-rascunho__dia">{rotuloDiaCurto(dataDaChave(rascunho.chave))}</span>
            <span>Rascunho não salvo</span>
            <span className="diario-rascunho__titulo">{rascunho.titulo}</span>
          </button>
        </li>
      ))}
    </ul>
  );
  if (props.erroNotas) {
    return (
      <div className="diario-links diario-links--erro" role="alert">
        <p>{props.erroNotas}</p>
        {props.onTentarNotas && (
          <button type="button" className="botao-tentar" onClick={props.onTentarNotas}>
            Tentar de novo
          </button>
        )}
      </div>
    );
  }
  return (
    <>
      <LinksDiario notas={props.notasDiario} onAbrir={props.onAbrirNota} />
      {itensRascunho}
    </>
  );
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
        {props.folha ? (
          props.folha
        ) : (
          <>
            <SemanaColunas
              dias={props.diasDaSemana}
              tarefasPorDia={props.itensDaSemana}
              feriados={props.feriados}
              chaveSelecionada={props.chaveSelecionada}
              chaveHoje={props.chaveHoje}
              onEscolherDia={props.onEscolherDia}
              onMover={props.onMoverNaSemana}
            />
            <NotasDoPeriodo {...props} />
            <PostIts
              notas={props.notas}
              onCriar={props.onCriarPostIt}
              onEditar={props.onEditarPostIt}
              onExcluir={props.onExcluirPostIt}
              entradaAdesivos={props.entradaAdesivos}
              feriados={postItsFeriado}
              acaoNota={<BotaoNota onAbrir={props.onNovaNota} />}
            />
            {/* Área da página direita para os adesivos soltos: uma caixa real mesmo onde a página some na grade (deitado). */}
            <span className="pagina-direita__area" data-soltos-regiao="pagina-direita" aria-hidden="true" />
          </>
        )}
      </div>
    );
  }

  const lista = props.apenasSemHora ? props.itensDoDia.filter((item) => !item.horario) : props.itensDoDia;
  // Com a folha aberta, a página deixa de ser região de adesivos soltos (nada aparece por cima do texto).
  if (props.folha) {
    return <div className="pagina-direita pagina-direita--folha">{props.folha}</div>;
  }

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

      <NotasDoPeriodo {...props} />

      <div className="pagina-direita__extras" style={{ '--i': 1 } as CSSProperties}>
        <PostIts
          notas={props.notas}
          onCriar={props.onCriarPostIt}
          onEditar={props.onEditarPostIt}
          onExcluir={props.onExcluirPostIt}
          entradaAdesivos={props.entradaAdesivos}
          feriados={postItsFeriado}
          acaoNota={<BotaoNota onAbrir={props.onNovaNota} />}
        />
        {props.tempo}
      </div>
    </div>
  );
}
