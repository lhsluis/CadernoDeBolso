import { useEffect, useState, type CSSProperties } from 'react';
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
  NOTA_AMOSTRA,
  NOTA_SEMANA,
  ordenarTarefas,
  postItsDeExemploHoje,
  previsaoDeAmostra,
  tarefasDeExemploHoje,
  type Tarefa,
  type TarefasPorDia,
} from './dados';
import '../../components/caderno/mesa.css';

// Domingo como início da semana. A função aceita segunda (1) também.
const INICIO_SEMANA: InicioSemana = 0;
/** Hora de abertura da visão do dia quando não há hora atual nem tarefa com horário. */
const MINUTO_PADRAO_DO_DIA = 7 * 60;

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
          <button type="button" className="pagina__seta" aria-label={rotulosSetas.anterior} onClick={() => navegar(-1)}>
            ‹
          </button>
          <button type="button" className="pagina__seta" aria-label={rotulosSetas.proxima} onClick={() => navegar(1)}>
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
            escolherMes(indice);
            setVisao('mes');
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
          onEscolherDia={escolherDia}
        />
      )}

      {visao === 'semana' && (
        <SemanaColunas
          dias={semanaEsquerda}
          tarefasPorDia={tarefas}
          chaveSelecionada={chaveSelecionada}
          chaveHoje={chaveHoje}
          onEscolherDia={escolherDia}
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
        <SemanaColunas
          dias={semanaDireita}
          tarefasPorDia={tarefas}
          chaveSelecionada={chaveSelecionada}
          chaveHoje={chaveHoje}
          onEscolherDia={escolherDia}
        />
        <PostIts notas={notasVisiveis} onCriar={criarPostIt} onEditar={editarPostIt} onExcluir={excluirPostIt} />
        <NotaWashi corFita="#f2de9b">{NOTA_SEMANA}</NotaWashi>
      </div>
    ) : (
      <div className="pagina-direita">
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

        <div className="pagina-direita__extras">
          <PostIts notas={notasVisiveis} onCriar={criarPostIt} onEditar={editarPostIt} onExcluir={excluirPostIt} />
          <PostItTempo cidade={CIDADE_AMOSTRA} dia={previsaoDeAmostra(chaveSelecionada)} desatualizado={false} />
        </div>

        <NotaWashi corFita="#c5d8f0">{NOTA_AMOSTRA}</NotaWashi>
      </div>
    );

  return (
    <main className="amostra">
      <div className="amostra__conteudo">
        <div className="amostra__barra entra" style={{ '--i': 0 } as CSSProperties}>
          <header className="amostra__topo">
            <Raminho />
            <h1 className="amostra__titulo">Caderno de Bolso</h1>
            <p className="amostra__selo">Amostra com dados fictícios, para aprovar o visual</p>
            <BotaoHoje className="amostra__hoje" onIr={irParaHoje} desabilitado={hojeDesabilitado} />
          </header>
          <BarraVisoes
            visao={visao}
            onMudar={setVisao}
            onAdicionar={abrirNova}
            onHoje={irParaHoje}
            hojeDesabilitado={hojeDesabilitado}
          />
        </div>

        <div className="amostra__mesa entra" style={{ '--i': 2 } as CSSProperties}>
          <Caderno
            paginaEsquerda={paginaEsquerda}
            paginaDireita={paginaDireita}
            abas={<AbasMeses mesSelecionado={mes} mesAtual={mesAtual} onEscolher={escolherMes} />}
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
    </main>
  );
}
