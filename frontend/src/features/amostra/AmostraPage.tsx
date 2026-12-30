import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { AbasMeses } from '../../components/caderno/AbasMeses';
import { BarraVisoes, BotaoHoje, type Visao } from '../../components/caderno/BarraVisoes';
import { Caderno } from '../../components/caderno/Caderno';
import { DetalheTarefa } from '../../components/caderno/DetalheTarefa';
import { FormularioTarefa } from '../../components/caderno/FormularioTarefa';
import { GradeMes } from '../../components/caderno/GradeMes';
import { IlustracaoEstacao } from '../../components/caderno/IlustracaoEstacao';
import { LinhaDoDia } from '../../components/caderno/LinhaDoDia';
import { ListaDia } from '../../components/caderno/ListaDia';
import { MinicalendarioAno } from '../../components/caderno/MinicalendarioAno';
import { NotaWashi } from '../../components/caderno/NotaWashi';
import { PostIts, type PostItNota } from '../../components/caderno/PostIts';
import { PostItTempo } from '../../components/caderno/PostItTempo';
import { SemanaColunas } from '../../components/caderno/SemanaColunas';
import { CORES_PRONTAS } from '../../components/cor/paleta';
import {
  ABREVIACOES_MESES,
  chaveData,
  dataPorExtenso,
  diasNoMes,
  diaDaSemana,
  estacaoDoMes,
  NOMES_DIAS,
  NOMES_MESES,
  semanaDe,
  semanaIso,
  somarDias,
  somarMeses,
  type DataCivil,
  type InicioSemana,
} from '../../lib/calendario';
import {
  CIDADE_AMOSTRA,
  gerarTarefasDeAmostra,
  notasDeExemplo,
  NOTA_AMOSTRA,
  NOTA_SEMANA,
  ordenarTarefas,
  postItsDeExemploHoje,
  previsaoDeAmostra,
  tarefasDeExemploHoje,
  type Tarefa,
  type TarefasPorDia,
} from './dados';
import type { NotaAmostra } from './dados';
import { BotaoNota } from '../../components/caderno/diario/BotaoNota';
import { ConfirmarDiario } from '../../components/caderno/diario/ConfirmarDiario';
import { EditorDiario } from '../../components/caderno/diario/EditorDiario';
import { LeituraDiario } from '../../components/caderno/diario/LeituraDiario';
import { LinksDiario } from '../../components/caderno/diario/LinksDiario';
import { ListaDiario } from '../../components/caderno/diario/ListaDiario';
import { ordenarRecentes, trechoDoCorpo } from '../../components/caderno/diario/paginacao';

const comTrecho = (nota: NotaAmostra): NotaDiario => ({ ...nota, trecho: trechoDoCorpo(nota.corpo) });
import type { NotaDiario } from '../../components/caderno/diario/tipos';
import { MenuContaAmostra, type TelaAmostraConta } from './MenuContaAmostra';
import '../../components/caderno/mesa.css';
import '../../components/caderno/diario/diario.css';
import '../../components/caderno/soltos/soltos.css';
import '../../styles/paginas.css';

// Domingo como início da semana. A função aceita segunda (1) também.
const INICIO_SEMANA: InicioSemana = 0;
/** Hora de abertura da visão do dia quando não há hora atual nem tarefa com horário. */
const MINUTO_PADRAO_DO_DIA = 7 * 60;

type TelaAmostra = 'caderno' | 'perfil' | 'notas';
/** Só para ver a barra de botões como no caderno: o modo de adesivos não existe na amostra. */
const ENTRADA_ADESIVOS_AMOSTRA = (
  <button type="button" className="soltos-entrada" disabled title="Adesivos: só no caderno">
    Adesivos
  </button>
);
type QuantidadeNotas = 'todas' | '5' | 'nenhuma';
type EditorNota = { modo: 'nova' } | { modo: 'editar'; id: string };

/** Post-it com a chave do dia a que pertence. */
interface PostItDaAmostra extends PostItNota {
  chave: string;
}

/** Referência a uma tarefa pelo id e pela chave AAAA-MM-DD do dia. */
interface ReferenciaTarefa {
  id: string;
  chave: string;
}

function hojeCivil(): DataCivil {
  const agora = new Date();
  return { ano: agora.getFullYear(), mes: agora.getMonth(), dia: agora.getDate() };
}

function dataDaChave(chave: string): DataCivil {
  const [ano, mes, dia] = chave.split('-').map(Number);
  return { ano, mes: mes - 1, dia };
}

function minutosDe(horario: string): number {
  const [hh, mm] = horario.split(':').map(Number);
  return hh * 60 + mm;
}

/** Tarefas de amostra de três anos (anterior, atual e próximo), com o dia de hoje preparado. */
function tarefasIniciais(hoje: DataCivil): TarefasPorDia {
  const chaveHoje = chaveData(hoje);
  return {
    ...gerarTarefasDeAmostra(hoje.ano - 1),
    ...gerarTarefasDeAmostra(hoje.ano),
    ...gerarTarefasDeAmostra(hoje.ano + 1),
    [chaveHoje]: tarefasDeExemploHoje(chaveHoje),
  };
}

/** Título do painel da esquerda para ano, mês e dia (a semana tem título próprio). */
function tituloDaVisao(visao: Exclude<Visao, 'semana'>, data: DataCivil): string {
  if (visao === 'ano') return String(data.ano);
  if (visao === 'mes') return NOMES_MESES[data.mes];
  return `${NOMES_DIAS[diaDaSemana(data)]}, ${data.dia} de ${NOMES_MESES[data.mes].toLowerCase()}`;
}

/** Faixa de datas da semana, no formato "27 dez a 2 jan". */
function faixaDaSemana(semana: DataCivil[]): string {
  const primeiro = semana[0];
  const ultimo = semana[semana.length - 1];
  return `${primeiro.dia} ${ABREVIACOES_MESES[primeiro.mes].toLowerCase()} a ${ultimo.dia} ${ABREVIACOES_MESES[ultimo.mes].toLowerCase()}`;
}

/** Rótulos das setas, na unidade da visão. */
const UNIDADE: Record<Visao, { anterior: string; proxima: string }> = {
  ano: { anterior: 'Ano anterior', proxima: 'Próximo ano' },
  mes: { anterior: 'Mês anterior', proxima: 'Próximo mês' },
  semana: { anterior: 'Semana anterior', proxima: 'Próxima semana' },
  dia: { anterior: 'Dia anterior', proxima: 'Próximo dia' },
};

function Raminho() {
  return (
    <svg className="raminho" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <path d="M20 36 C 20 26, 21 16, 26 6" fill="none" stroke="#86a47e" strokeWidth="1.6" strokeLinecap="round" />
      <ellipse cx="16" cy="22" rx="6" ry="3" transform="rotate(-35 16 22)" fill="#a9c5a0" />
      <ellipse cx="25" cy="16" rx="6" ry="3" transform="rotate(-50 25 16)" fill="#a9c5a0" />
      <ellipse cx="22" cy="28" rx="5" ry="2.6" transform="rotate(25 22 28)" fill="#bfd6b8" />
    </svg>
  );
}

export default function AmostraPage() {
  const [hoje] = useState(hojeCivil);
  const [agora, setAgora] = useState(() => new Date());
  const [ano, setAno] = useState(hoje.ano);
  const [mes, setMes] = useState(hoje.mes);
  const [dia, setDia] = useState(hoje.dia);
  const [visao, setVisao] = useState<Visao>('mes');
  const [tarefas, setTarefas] = useState<TarefasPorDia>(() => tarefasIniciais(hoje));
  const [postIts, setPostIts] = useState<PostItDaAmostra[]>(() => postItsDeExemploHoje(chaveData(hoje)));
  const [minhasCores, setMinhasCores] = useState<string[]>([]);
  const [formularioAberto, setFormularioAberto] = useState(false);
  const [editando, setEditando] = useState<ReferenciaTarefa | null>(null);
  const [detalhe, setDetalhe] = useState<ReferenciaTarefa | null>(null);
  // Para ver as 12 cenas: escolha a cena (1 a 3) e troque o mês. Vazio segue a rotação do caderno.
  const [cenaAmostra, setCenaAmostra] = useState('');
  // Telas da amostra: o caderno, o Perfil (cartão com o link Notas) e a lista de todas as notas.
  const [tela, setTela] = useState<TelaAmostra>('caderno');
  const [notas, setNotas] = useState<NotaAmostra[]>(() => notasDeExemplo(hoje));
  const [quantidadeNotas, setQuantidadeNotas] = useState<QuantidadeNotas>('todas');
  const [paginaLista, setPaginaLista] = useState(0);
  // Editor (nova ou editar) e leitura de uma nota: ocupam a página da direita.
  const [editor, setEditor] = useState<EditorNota | null>(null);
  const [leituraId, setLeituraId] = useState<string | null>(null);
  const [sujo, setSujo] = useState(false);
  // Ação parada à espera da confirmação de descarte do texto não salvo.
  const [descarte, setDescarte] = useState<(() => void) | null>(null);

  // A linha de "agora" acompanha o relógio, uma vez por minuto.
  useEffect(() => {
    const intervalo = window.setInterval(() => setAgora(new Date()), 60_000);
    return () => window.clearInterval(intervalo);
  }, []);

  const dataSelecionada: DataCivil = { ano, mes, dia };
  const chaveSelecionada = chaveData(dataSelecionada);
  const chaveHoje = chaveData(hoje);
  const hojeDesabilitado = chaveSelecionada === chaveHoje;
  const tarefasDoDia = tarefas[chaveSelecionada] ?? [];
  const feitasDoDia = tarefasDoDia.filter((tarefa) => tarefa.feita).length;
  const semana = semanaDe(dataSelecionada, INICIO_SEMANA);
  const semanaEsquerda = semana.slice(0, 4);
  const semanaDireita = semana.slice(4);
  const numeroDaSemana = semanaIso(dataSelecionada, INICIO_SEMANA);
  const estacao = estacaoDoMes(mes);
  const mesAtual = ano === hoje.ano ? hoje.mes : null;

  // Post-its: na visão Semana, os da semana toda; nas outras, os do dia selecionado.
  const chavesDaSemana = new Set(semana.map((celula) => celula.chave));
  const notasVisiveis = visao === 'semana'
    ? postIts.filter((nota) => chavesDaSemana.has(nota.chave))
    : postIts.filter((nota) => nota.chave === chaveSelecionada);

  // Notas do diário: no dia, ou nos sete dias da semana. A quantidade só afeta a lista e o Perfil.
  const diarioDoDia = notas.filter((nota) => nota.chave === chaveSelecionada);
  const diarioDaSemana = notas.filter((nota) => chavesDaSemana.has(nota.chave));
  const notasDaLista: NotaDiario[] =
    quantidadeNotas === 'todas' ? notas.map(comTrecho) : quantidadeNotas === '5' ? ordenarRecentes(notas.map(comTrecho)).slice(0, 5) : [];
  const notaLeitura = leituraId ? notas.find((nota) => nota.id === leituraId) : undefined;
  const notaEditada = editor?.modo === 'editar' ? notas.find((nota) => nota.id === editor.id) : undefined;

  // Dia: a rolagem abre perto da hora atual (se for hoje), da primeira tarefa com horário ou das 07:00.
  const minutoAtual = chaveSelecionada === chaveHoje ? agora.getHours() * 60 + agora.getMinutes() : null;
  const primeiraComHora = ordenarTarefas(tarefasDoDia).find((tarefa) => tarefa.horario);
  const minutoFoco =
    minutoAtual ?? (primeiraComHora?.horario ? minutosDe(primeiraComHora.horario) : MINUTO_PADRAO_DO_DIA);

  const tarefaDetalhe = detalhe ? (tarefas[detalhe.chave] ?? []).find((tarefa) => tarefa.id === detalhe.id) : undefined;
  const tarefaEditada = editando ? (tarefas[editando.chave] ?? []).find((tarefa) => tarefa.id === editando.id) : undefined;
  const formularioVisivel = formularioAberto || editando !== null;

  function escolherMes(novoMes: number) {
    setMes(novoMes);
    setDia(ano === hoje.ano && novoMes === hoje.mes ? hoje.dia : 1);
  }

  function escolherDia(data: DataCivil) {
    setAno(data.ano);
    setMes(data.mes);
    setDia(data.dia);
  }

  /** Hoje leva à data de hoje e mantém a visão atual. */
  function irParaHoje() {
    escolherDia(hoje);
  }

  /** As setas andam pela unidade da visão: ano, mês, semana ou dia. */
  function navegar(sentido: 1 | -1) {
    if (visao === 'ano') {
      setAno((anterior) => anterior + sentido);
      return;
    }
    if (visao === 'mes') {
      const proximo = somarMeses(ano, mes, sentido);
      setAno(proximo.ano);
      setMes(proximo.mes);
      setDia(Math.min(dia, diasNoMes(proximo.ano, proximo.mes)));
      return;
    }
    const passo = visao === 'semana' ? 7 * sentido : sentido;
    escolherDia(somarDias(dataSelecionada, passo));
  }

  /** Fecha a escrita. Com texto não salvo, pergunta antes (o descarte acontece em `acao`). */
  function sair(acao: () => void) {
    if (editor && sujo) {
      setDescarte(() => () => {
        setEditor(null);
        setSujo(false);
        acao();
      });
      return;
    }
    setEditor(null);
    setSujo(false);
    acao();
  }

  /** Troca de dia, visão ou mês: some com a nota aberta, depois de confirmar o descarte. */
  function trocar(acao: () => void) {
    sair(() => {
      setLeituraId(null);
      acao();
    });
  }

  function mudarTela(proxima: TelaAmostra) {
    sair(() => {
      setLeituraId(null);
      setTela(proxima);
    });
  }

  function abrirLeitura(id: string) {
    sair(() => setLeituraId(id));
  }

  function abrirNovaNota() {
    sair(() => {
      setLeituraId(null);
      setEditor({ modo: 'nova' });
    });
  }

  function cancelarEditor() {
    sair(() => {
      if (editor?.modo === 'editar') setLeituraId(editor.id);
    });
  }

  /** Guarda a nota nova no dia selecionado, ou a edição (que volta para a leitura). */
  function salvarEditor(dados: { titulo: string; corpo: string }) {
    if (editor?.modo === 'editar') {
      const { id } = editor;
      setNotas((anteriores) => anteriores.map((nota) => (nota.id === id ? { ...nota, ...dados } : nota)));
      setEditor(null);
      setSujo(false);
      setLeituraId(id);
      return;
    }
    const agora = Date.now();
    const nova: NotaAmostra = { id: `${chaveSelecionada}-nota-${agora}`, chave: chaveSelecionada, criadaEm: agora, ...dados };
    setNotas((anteriores) => [...anteriores, nova]);
    setEditor(null);
    setSujo(false);
    setLeituraId(null);
  }

  function editarLeitura() {
    if (!notaLeitura) return;
    setSujo(false);
    setEditor({ modo: 'editar', id: notaLeitura.id });
  }

  function excluirLeitura() {
    if (!notaLeitura) return;
    const { id } = notaLeitura;
    setNotas((anteriores) => anteriores.filter((nota) => nota.id !== id));
    setLeituraId(null);
    setEditor(null);
    setSujo(false);
  }

  /** Folha da escrita ou da leitura, quando há uma (vale para o dia e para a lista). */
  function folhaAberta(rotuloVoltar: string): ReactNode {
    if (editor && (editor.modo === 'nova' || notaEditada)) {
      const dataEditor = editor.modo === 'editar' && notaEditada ? dataDaChave(notaEditada.chave) : dataSelecionada;
      return (
        <EditorDiario
          key={editor.modo === 'editar' ? `editar-${editor.id}` : `nova-${chaveSelecionada}`}
          dataTexto={dataPorExtenso(dataEditor)}
          inicial={editor.modo === 'editar' && notaEditada ? { titulo: notaEditada.titulo, corpo: notaEditada.corpo } : undefined}
          onSalvar={salvarEditor}
          onCancelar={cancelarEditor}
          onSujo={setSujo}
        />
      );
    }
    if (notaLeitura) {
      return (
        <LeituraDiario
          key={notaLeitura.id}
          nota={comTrecho(notaLeitura)}
          dataTexto={dataPorExtenso(dataDaChave(notaLeitura.chave))}
          rotuloVoltar={rotuloVoltar}
          onVoltar={() => setLeituraId(null)}
          onEditar={editarLeitura}
          onExcluir={excluirLeitura}
        />
      );
    }
    return null;
  }

  function alterarTarefaEm(chave: string, id: string, alterar: (tarefa: Tarefa) => Tarefa) {
    setTarefas((anterior) => ({
      ...anterior,
      [chave]: (anterior[chave] ?? []).map((tarefa) => (tarefa.id === id ? alterar(tarefa) : tarefa)),
    }));
  }

  function alternarFeitaEm(chave: string, id: string) {
    alterarTarefaEm(chave, id, (tarefa) => ({ ...tarefa, feita: !tarefa.feita }));
  }

  function excluirTarefa(chave: string, id: string) {
    setTarefas((anterior) => ({
      ...anterior,
      [chave]: (anterior[chave] ?? []).filter((tarefa) => tarefa.id !== id),
    }));
  }

  function abrirNova() {
    setEditando(null);
    setFormularioAberto(true);
  }

  function fecharFormulario() {
    setFormularioAberto(false);
    setEditando(null);
  }

  /** Guarda uma tarefa nova, ou a edição de uma existente (que pode mudar de dia). */
  function guardarTarefa(dados: Omit<Tarefa, 'id' | 'feita'>, data: DataCivil) {
    const chave = chaveData(data);
    if (editando) {
      const { id, chave: chaveAntiga } = editando;
      setTarefas((anterior) => {
        const original = (anterior[chaveAntiga] ?? []).find((tarefa) => tarefa.id === id);
        if (!original) return anterior;
        const semAntiga = {
          ...anterior,
          [chaveAntiga]: (anterior[chaveAntiga] ?? []).filter((tarefa) => tarefa.id !== id),
        };
        const atualizada: Tarefa = { ...original, ...dados, id, feita: original.feita };
        return { ...semAntiga, [chave]: [...(semAntiga[chave] ?? []), atualizada] };
      });
      setEditando(null);
      escolherDia(data);
      setDetalhe({ id, chave });
      return;
    }
    const nova: Tarefa = { ...dados, id: `${chave}-nova-${Date.now()}`, feita: false };
    setTarefas((anterior) => ({ ...anterior, [chave]: [...(anterior[chave] ?? []), nova] }));
    escolherDia(data);
    setFormularioAberto(false);
  }

  function salvarCor(cor: string) {
    setMinhasCores((anteriores) => (anteriores.includes(cor) ? anteriores : [...anteriores, cor]));
  }

  function removerCor(cor: string) {
    setMinhasCores((anteriores) => anteriores.filter((salva) => salva !== cor));
  }

  function criarPostIt(dados: { texto: string; cor: string }) {
    const nota: PostItDaAmostra = { id: `${chaveSelecionada}-pi-${Date.now()}`, ...dados, chave: chaveSelecionada };
    setPostIts((anterior) => [...anterior, nota]);
  }

  function editarPostIt(id: string, dados: { texto: string; cor: string }) {
    setPostIts((anterior) => anterior.map((nota) => (nota.id === id ? { ...nota, ...dados } : nota)));
  }

  function excluirPostIt(id: string) {
    setPostIts((anterior) => anterior.filter((nota) => nota.id !== id));
  }

  const rotulosSetas = UNIDADE[visao];
  const folhaDoDia = folhaAberta('Voltar');
  const folhaDaLista = folhaAberta('Voltar às notas');

  const cabecalhoEsquerda = (
    <header className="pagina__cabecalho">
      <label className="ilustracao-seletor">
        Cena
        <select value={cenaAmostra} onChange={(evento) => setCenaAmostra(evento.target.value)}>
          <option value="">automática</option>
          <option value="0">1</option>
          <option value="1">2</option>
        </select>
      </label>
      <IlustracaoEstacao estacao={estacao} cena={cenaAmostra === '' ? undefined : Number(cenaAmostra)} />
      <div className="pagina__linha-mes">
        {visao === 'semana' ? (
          <h2 className="pagina__titulo">
            {faixaDaSemana(semana)}{' '}
            <span className="pagina__semana-numero">
              (<span className="semana-longa">semana </span>
              <span className="semana-curta">sem. </span>
              {numeroDaSemana})
            </span>
          </h2>
        ) : (
          <h2 className="pagina__titulo">{tituloDaVisao(visao, dataSelecionada)}</h2>
        )}
        <p className="pagina__ano">
          <button type="button" className="pagina__seta" aria-label={rotulosSetas.anterior} onClick={() => trocar(() => navegar(-1))}>
            ‹
          </button>
          <button type="button" className="pagina__seta" aria-label={rotulosSetas.proxima} onClick={() => trocar(() => navegar(1))}>
            ›
          </button>
        </p>
      </div>
    </header>
  );

  const paginaEsquerda = (
    <div key={`${ano}-${mes}-${dia}-${visao}`} className={`pagina-esquerda caderno-virar visao-${visao}`}>
      {cabecalhoEsquerda}

      {visao === 'ano' && (
        <MinicalendarioAno
          ano={ano}
          inicio={INICIO_SEMANA}
          mesSelecionado={mes}
          tarefasPorDia={tarefas}
          onEscolherMes={(indice) => {
            trocar(() => {
              escolherMes(indice);
              setVisao('mes');
            });
          }}
        />
      )}

      {visao === 'mes' && (
        <GradeMes
          ano={ano}
          mes={mes}
          inicio={INICIO_SEMANA}
          diaSelecionado={dia}
          chaveHoje={chaveHoje}
          tarefasPorDia={tarefas}
          onEscolherDia={(data) => trocar(() => escolherDia(data))}
        />
      )}

      {visao === 'semana' && (
        <SemanaColunas
          dias={semanaEsquerda}
          tarefasPorDia={tarefas}
          chaveSelecionada={chaveSelecionada}
          chaveHoje={chaveHoje}
          onEscolherDia={(data) => trocar(() => escolherDia(data))}
        />
      )}

      {visao === 'dia' && (
        <LinhaDoDia
          tarefas={tarefasDoDia}
          onAlternarFeita={(id) => alternarFeitaEm(chaveSelecionada, id)}
          onAbrirDetalhe={(tarefa) => setDetalhe({ id: tarefa.id, chave: chaveSelecionada })}
          minutoFoco={minutoFoco}
          minutoAtual={minutoAtual}
        />
      )}
    </div>
  );

  const textoDaData = dataPorExtenso(dataSelecionada);
  const separadorData = textoDaData.indexOf(', ');

  const paginaDireita =
    visao === 'semana' ? (
      <div className="pagina-direita pagina-direita--semana">
        {folhaDoDia ?? (
          <>
            <SemanaColunas
              dias={semanaDireita}
              tarefasPorDia={tarefas}
              chaveSelecionada={chaveSelecionada}
              chaveHoje={chaveHoje}
              onEscolherDia={(data) => trocar(() => escolherDia(data))}
            />
            <LinksDiario notas={diarioDaSemana.map(comTrecho)} onAbrir={abrirLeitura} />
            <PostIts
              notas={notasVisiveis}
              onCriar={criarPostIt}
              onEditar={editarPostIt}
              onExcluir={excluirPostIt}
              acaoNota={<BotaoNota onAbrir={abrirNovaNota} />}
                entradaAdesivos={ENTRADA_ADESIVOS_AMOSTRA}
            />
            <NotaWashi corFita="#f2de9b">{NOTA_SEMANA}</NotaWashi>
          </>
        )}
      </div>
    ) : (
      <div className="pagina-direita">
        {folhaDoDia ?? (
          <>
            <header className="pagina__cabecalho">
              <div className="pagina__bloco-titulo">
                <h2 className="pagina__titulo pagina__titulo--data">
                  <span className="pagina__data-semana">{textoDaData.slice(0, separadorData + 1)}</span>{' '}
                  <span className="pagina__data-resto">{textoDaData.slice(separadorData + 2)}</span>
                </h2>
              </div>
              <p className="pagina__contagem">
                {tarefasDoDia.length} {tarefasDoDia.length === 1 ? 'tarefa' : 'tarefas'}
                {tarefasDoDia.length > 0 && ` · ${feitasDoDia} feita${feitasDoDia === 1 ? '' : 's'}`}
              </p>
            </header>

            <ListaDia
              tarefas={visao === 'dia' ? tarefasDoDia.filter((tarefa) => !tarefa.horario) : tarefasDoDia}
              onAlternarFeita={(id) => alternarFeitaEm(chaveSelecionada, id)}
              onMudarCor={(id, cor) => alterarTarefaEm(chaveSelecionada, id, (tarefa) => ({ ...tarefa, cor }))}
              onAbrirDetalhe={(tarefa) => setDetalhe({ id: tarefa.id, chave: chaveSelecionada })}
              minhasCores={minhasCores}
              onSalvarCor={salvarCor}
              onRemoverCor={removerCor}
            />

            <LinksDiario notas={diarioDoDia.map(comTrecho)} onAbrir={abrirLeitura} />

            <div className="pagina-direita__extras">
              <PostIts
                notas={notasVisiveis}
                onCriar={criarPostIt}
                onEditar={editarPostIt}
                onExcluir={excluirPostIt}
                acaoNota={<BotaoNota onAbrir={abrirNovaNota} />}
                entradaAdesivos={ENTRADA_ADESIVOS_AMOSTRA}
              />
              <PostItTempo cidade={CIDADE_AMOSTRA} dia={previsaoDeAmostra(chaveSelecionada)} desatualizado={false} />
            </div>

            <NotaWashi corFita="#c5d8f0">{NOTA_AMOSTRA}</NotaWashi>
          </>
        )}
      </div>
    );

  const plural = (quantidade: number) => (quantidade === 1 ? '1 nota' : `${quantidade} notas`);

  const cabecalhoAmostra = (
    <>
      <header className="amostra__topo">
        <Raminho />
        <h1 className="amostra__titulo">Caderno de Bolso</h1>
        <p className="amostra__selo">Amostra com dados fictícios, para aprovar o visual</p>
        {tela === 'caderno' && <BotaoHoje className="amostra__hoje" onIr={() => trocar(irParaHoje)} desabilitado={hojeDesabilitado} />}
        <MenuContaAmostra onIr={(destino: TelaAmostraConta) => mudarTela(destino)} />
      </header>
      <div className="amostra-telas">
        <button type="button" className="amostra-telas__botao" aria-pressed={tela === 'caderno'} onClick={() => mudarTela('caderno')}>
          Caderno
        </button>
        <label className="amostra-telas__quantidade">
          Quantidade
          <select value={quantidadeNotas} onChange={(evento) => setQuantidadeNotas(evento.target.value as QuantidadeNotas)}>
            <option value="todas">todas</option>
            <option value="5">5</option>
            <option value="nenhuma">nenhuma</option>
          </select>
        </label>
      </div>
    </>
  );

  const confirmacaoDescarte = descarte && (
    <ConfirmarDiario
      rotulo="Descartar a nota"
      pergunta="Descartar o texto que ainda não foi salvo?"
      textoConfirmar="Descartar"
      perigo
      onConfirmar={() => {
        const acao = descarte;
        setDescarte(null);
        acao();
      }}
      onCancelar={() => setDescarte(null)}
    />
  );

  if (tela === 'perfil') {
    return (
      <main className="amostra">
        <div className="amostra__conteudo">
          <div className="amostra__barra entra" style={{ '--i': 0 } as CSSProperties}>
            {cabecalhoAmostra}
          </div>
          <div className="amostra__mesa entra" style={{ '--i': 2 } as CSSProperties}>
            <section className="papel folha amostra-perfil" aria-labelledby="amostra-perfil-titulo">
              <h2 id="amostra-perfil-titulo" className="titulo-secao">
                Perfil
              </h2>
              <p className="texto-suave">Conta de exemplo, com dados fictícios.</p>
              <button type="button" className="amostra-perfil__link" onClick={() => mudarTela('notas')}>
                <span>Notas</span>
                <span className="amostra-perfil__quantidade">{plural(notasDaLista.length)}</span>
              </button>
              <button type="button" className="diario-botao amostra-volta" onClick={() => mudarTela('caderno')}>
                Voltar ao caderno
              </button>
            </section>
          </div>
        </div>
      </main>
    );
  }

  if (tela === 'notas') {
    return (
      <main className="amostra">
        <div className="amostra__conteudo">
          <div className="amostra__barra entra" style={{ '--i': 0 } as CSSProperties}>
            {cabecalhoAmostra}
          </div>
          <div className="amostra__mesa entra" style={{ '--i': 2 } as CSSProperties}>
            <ListaDiario
              notas={notasDaLista}
              pagina={paginaLista}
              onMudarPagina={setPaginaLista}
              onAbrirNota={abrirLeitura}
              folhaAberta={folhaDaLista}
            />
          </div>
        </div>
        {confirmacaoDescarte}
      </main>
    );
  }

  return (
    <main className="amostra">
      <div className="amostra__conteudo">
        <div className="amostra__barra entra" style={{ '--i': 0 } as CSSProperties}>
          {cabecalhoAmostra}
          <BarraVisoes
            visao={visao}
            onMudar={(novaVisao) => trocar(() => setVisao(novaVisao))}
            onAdicionar={abrirNova}
            onHoje={() => trocar(irParaHoje)}
            hojeDesabilitado={hojeDesabilitado}
          />
        </div>

        <div className="amostra__mesa entra" style={{ '--i': 2 } as CSSProperties}>
          <Caderno
            paginaEsquerda={paginaEsquerda}
            paginaDireita={paginaDireita}
            abas={<AbasMeses mesSelecionado={mes} mesAtual={mesAtual} onEscolher={(novoMes) => trocar(() => escolherMes(novoMes))} />}
            ocultarNoCelular={folhaDoDia ? 'esquerda' : undefined}
          />
        </div>
      </div>

      {formularioVisivel && (
        <FormularioTarefa
          dataInicial={editando ? dataDaChave(editando.chave) : dataSelecionada}
          corInicial={CORES_PRONTAS[0].hex}
          minhasCores={minhasCores}
          onSalvarCor={salvarCor}
          onRemoverCor={removerCor}
          onGuardar={guardarTarefa}
          onFechar={fecharFormulario}
          tarefaEditada={tarefaEditada}
        />
      )}

      {detalhe && tarefaDetalhe && (
        <DetalheTarefa
          tarefa={tarefaDetalhe}
          dataTexto={dataPorExtenso(dataDaChave(detalhe.chave))}
          onEditar={() => {
            setEditando(detalhe);
            setDetalhe(null);
          }}
          onConcluir={() => alternarFeitaEm(detalhe.chave, detalhe.id)}
          onExcluir={() => {
            excluirTarefa(detalhe.chave, detalhe.id);
            setDetalhe(null);
          }}
          onFechar={() => setDetalhe(null)}
        />
      )}
      {confirmacaoDescarte}
    </main>
  );
}
