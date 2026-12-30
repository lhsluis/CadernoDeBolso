import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { AbasMeses } from '../../components/caderno/AbasMeses';
import { Caderno } from '../../components/caderno/Caderno';
import { IlustracaoEstacao } from '../../components/caderno/IlustracaoEstacao';
import { PostItTempo } from '../../components/caderno/PostItTempo';
import { CamadasSoltos } from '../../components/caderno/soltos/CamadasSoltos';
import { BarraAdesivosSoltos, EntradaAdesivos, EscolhaAdesivo } from '../../components/caderno/soltos/BarraAdesivosSoltos';
import { useSairDaConta } from '../../components/conta/useSairDaConta';
import { AvisoOffline } from '../../components/conexao/AvisoOffline';
import { pushApi } from '../../api/push';
import { notificacoesApi } from '../../api/notificacoes';
import { fusoDoNavegador } from '../lembretes/navegador';
import type { AtividadeCorpo, Nota } from '../../api/types';
import { mensagemParaUsuario } from '../../lib/apiErrors';
import { chaveData, dataPorExtenso, estacaoDoMes, NOMES_MESES, semanaDe, type DataCivil, type DiaCalendario, type InicioSemana } from '../../lib/calendario';
import { useAtividades } from './dados/useAtividades';
import { useRecuperacaoDeRede } from './dados/useRecuperacaoDeRede';
import { useCategorias } from './dados/useCategorias';
import { useCores } from './dados/useCores';
import { useNotas } from './dados/useNotas';
import { useDiarioIntervalo, useEscritasDiario } from './dados/useDiario';
import { resumoDaApi } from '../../components/caderno/diario/mapeamento';
import type { ResumoNota } from '../../components/caderno/diario/tipos';
import { useDescarteDiario } from './useDescarteDiario';
import { alvoDoModo, FolhaDiario, type ModoFolha } from './FolhaDiario';
import { encerrarRascunhoDiario } from '../../components/caderno/diario/rascunho';
import { useRascunhosNovos } from './dados/useRascunhosDiario';
import { useAdesivosSoltos } from './dados/useAdesivosSoltos';
import { usePrevisao } from './dados/usePrevisao';
import { diferencaEmDias, ehDataValida, somarDias } from './dados/rascunhoAtividade';
import { estadoDaUrl, paramsDoEstado, type EstadoCaderno, type Visao } from './estadoUrl';
import {
  chaveDe,
  dataDeChave,
  faixaDaSemana,
  faixaDoAno,
  faixaDoDia,
  faixaDoMes,
  itensPorDia,
  notasDaSemana,
  notasDoDia,
  previsaoDoDia,
  segundaDaSemana,
  type ItemDia,
} from './periodos';
import { diaAoEscolherMes, faixaDaSemanaTexto, numeroDaSemana, passoDaVisao, tituloDaVisao, UNIDADE_DAS_SETAS } from './titulos';
import { useUltimo } from './useUltimo';
import { VisaoAno } from './visoes/VisaoAno';
import { feriadosDoAno, indiceFeriados } from '../feriados/feriados';
import { usePreferenciaFeriados } from '../feriados/usePreferenciaFeriados';
import { VisaoDia } from './visoes/VisaoDia';
import { useCentralizarItem, type AlvoBusca } from './useCentralizarItem';
import { VisaoMes } from './visoes/VisaoMes';
import { VisaoSemana } from './visoes/VisaoSemana';
import { PaginaDireita } from './PaginaDireita';
import { CabecalhoCaderno } from './CabecalhoCaderno';
import { CategoriasDialogo } from './dialogos/CategoriasDialogo';
import { DetalheAtividade } from './dialogos/DetalheAtividade';
import { EscolhaEscopo } from './dialogos/EscolhaEscopo';
import { FormularioAtividade } from './dialogos/FormularioAtividade';
import type { DadosPostIt } from '../../components/caderno/PostIts';
import type { ModoEdicao } from './dialogos/regrasFormulario';
import '../../components/caderno/mesa.css';
import './CadernoPage.css';

const INICIO_PADRAO: InicioSemana = 0;
const MINUTO_PADRAO_DO_DIA = 7 * 60;

/** O que está aberto por cima da página. */
type Janela =
  | { tipo: 'detalhe'; id: string }
  | { tipo: 'escopo-editar'; id: string }
  | { tipo: 'escopo-excluir'; id: string }
  | { tipo: 'formulario'; modo: ModoEdicao; dataInicial: string }
  | { tipo: 'categorias' }
  | null;

function minutosDe(horario: string): number {
  const [hh, mm] = horario.split(':').map(Number);
  return hh * 60 + mm;
}

/** Converte a semana (7 dias) em duas metades, como na amostra: quatro à esquerda e três à direita. */
function metadesDaSemana(dias: DiaCalendario[]): [DiaCalendario[], DiaCalendario[]] {
  return [dias.slice(0, 4), dias.slice(4)];
}

/** Mensagem curta para o aviso no topo; o erro nunca mostra o texto cru da API. */
function erroParaTexto(erro: unknown): string {
  return mensagemParaUsuario(erro);
}

/**
 * Caderno real, na página inicial. A visão e a data ficam na URL (?visao=&data=), para recarregar e
 * voltar funcionarem. Os dados são carregados só para o intervalo visível.
 */
export function CadernoPage() {
  const { user, refreshUser } = useAuth();
  const { ligado: feriadosLigados, alternar: alternarFeriados } = usePreferenciaFeriados(user?.id ?? null);
  useRecuperacaoDeRede(user?.id ?? null, refreshUser);
  const [params, setParams] = useSearchParams();
  // "Agora" acompanha o relógio, uma vez por minuto: a linha do dia e o "hoje" viram sozinhos na virada.
  const [agora, setAgora] = useState(() => new Date());
  const hoje = chaveDe({ ano: agora.getFullYear(), mes: agora.getMonth(), dia: agora.getDate() });
  const estado = estadoDaUrl(params, hoje);
  const { visao, data } = estado;
  const inicio: InicioSemana = user?.week_start === 1 ? 1 : INICIO_PADRAO;
  const civil = dataDeChave(data);
  // Feriados do ano anterior ao seguinte, para a grade do mês e da semana que atravessam o ano.
  const feriadosPorDia = useMemo(
    () => (feriadosLigados ? indiceFeriados([-1, 0, 1].flatMap((d) => feriadosDoAno(civil.ano + d, user?.city ?? null))) : {}),
    [feriadosLigados, civil.ano, user?.city],
  );
  const hojeCivil = dataDeChave(hoje);
  const [janela, setJanela] = useState<Janela>(null);
  const [ocupado, setOcupado] = useState(false);
  const [avisoLocal, setAvisoLocal] = useState<string | null>(null);
  const [erroNotasFechado, setErroNotasFechado] = useState<string | null>(null);
  // Item escolhido na busca: ao chegar no dia, o caderno o centraliza.
  const [alvo, setAlvo] = useState<AlvoBusca | null>(null);
  const sairDaConta = useSairDaConta();
  // Adesivos soltos: a página é a própria visão (dia, semana, mês ou ano) e a data dela.
  const soltos = useAdesivosSoltos(visao, data);

  // ----- Notas do diário: folha de escrita, leitura ou edição -----
  const [folha, setFolha] = useState<ModoFolha | null>(null);
  // Descartar fecha a folha e encerra o rascunho da nota aberta (qualquer ação de saída passa por aqui).
  const folhaRef = useRef<ModoFolha | null>(null);
  folhaRef.current = folha;
  const { sujo, sujoRef, alterarSujo, guardarDescarte, dialogo: dialogoDescarte } = useDescarteDiario(() => {
    const aberta = folhaRef.current;
    const alvo = aberta ? alvoDoModo(aberta) : null;
    if (alvo && user) encerrarRascunhoDiario(user.id, alvo);
    setFolha(null);
  });
  const escritasDiario = useEscritasDiario();

  useEffect(() => {
    const intervalo = window.setInterval(() => setAgora(new Date()), 60_000);
    return () => window.clearInterval(intervalo);
  }, []);

  function irPara(parcial: Partial<EstadoCaderno>) {
    setParams(paramsDoEstado({ visao, data, ...parcial }));
  }

  // Toque numa notificação de lembrete: abre o dia e centraliza a atividade (mesmo caminho da busca).
  // A URL leva só o id, a ocorrência e o dia (nunca o título, que pode estar oculto na tela bloqueada).
  // Com um diálogo aberto (texto talvez não salvo), não fecha nada: mostra "Abrir lembrete".
  const chaveLembrete = params.get('lembrete');
  const [lembretePendente, setLembretePendente] = useState<string | null>(null);
  function abrirLembrete(chave: string) {
    const [idTexto, ocorrencia = '', dia = ''] = chave.split('|');
    setLembretePendente(null);
    if (idTexto && ehDataValida(dia)) {
      // Tocar no aviso marca o item do sino como lido (sem erro se não existir ou sem conexão).
      if (/^\d+$/.test(idTexto)) {
        notificacoesApi.marcarLidaPorOcorrencia(Number(idTexto), ocorrencia || dia).catch(() => undefined);
      }
      setAlvo({ id: `${idTexto}|${ocorrencia}|${dia}`, dia, titulo: '' });
      irPara({ visao: 'dia', data: dia });
    } else {
      irPara({});
    }
  }
  useEffect(() => {
    if (chaveLembrete === null) return;
    // Com diálogo aberto ou texto não salvo na folha, o lembrete espera (aviso "Abrir lembrete").
    if (janela !== null || sujoRef.current) {
      setLembretePendente(chaveLembrete);
      return;
    }
    abrirLembrete(chaveLembrete);
    // Dispara com a chegada de um lembrete na URL; o diálogo aberto é tratado pelo aviso acima.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveLembrete]);
  // Diálogo fechado com um lembrete pendente: abre o lembrete (o aviso só existe com o diálogo aberto).
  useEffect(() => {
    if (lembretePendente !== null && janela === null && !sujo) abrirLembrete(lembretePendente);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [janela, lembretePendente, sujo]);

  // Mudou o dia ou a visão (sem texto não salvo, que já foi confirmado): a folha fecha.
  useEffect(() => {
    if (!sujoRef.current) setFolha(null);
  }, [visao, data]);

  // Folha aberta no celular e tablet de uma coluna: a rolagem vai ao topo dela.
  const folhaChave = folha ? JSON.stringify(folha) : '';
  useEffect(() => {
    if (folhaChave) rolarParaPaginaDireita();
    // Só quando a folha abre; rolar a cada mudança de dia não é o caso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folhaChave]);

  // Adesivos soltos: com a folha aberta, o modo de adesivos sai e nada aparece por cima do texto.
  useEffect(() => {
    if (folha !== null && soltos.modo) soltos.setModo(false);
  }, [folha, soltos.modo, soltos.setModo]);

  // Intervalos: a visão de ano, mês ou semana carrega a faixa inteira; a página da direita carrega o dia.
  const faixaEsq = visao === 'ano' ? faixaDoAno(civil.ano) : visao === 'mes' ? faixaDoMes(civil.ano, civil.mes, inicio) : visao === 'semana' ? faixaDaSemana(data, inicio) : faixaDoDia(data);
  const faixaDir = visao === 'semana' ? faixaEsq : faixaDoDia(data);
  const segunda = segundaDaSemana(data, inicio);

  const atEsq = useAtividades(faixaEsq.from, faixaEsq.to);
  const atDir = useAtividades(faixaDir.from, faixaDir.to);
  const notas = useNotas(visao === 'semana' ? faixaEsq.from : data, visao === 'semana' ? faixaEsq.to : data);
  const categorias = useCategorias();
  const cores = useCores();
  const previsao = usePrevisao();

  // Mantém o que já foi carregado enquanto um novo período chega (sem tela vazia).
  const itensEsq = useUltimo(atEsq.itens);
  const itensDir = useUltimo(atDir.itens);
  const notasBrutas = useUltimo(notas.itens);

  const porDiaEsq = useMemo(() => itensPorDia(itensEsq ?? [], { from: faixaEsq.from, to: faixaEsq.to }), [itensEsq, faixaEsq.from, faixaEsq.to]);
  const porDiaDia = useMemo(() => itensPorDia(itensDir ?? [], { from: data, to: data }), [itensDir, data]);
  const itensDoDia: ItemDia[] = porDiaDia[data] ?? [];
  const notasLista: Nota[] = notasBrutas ?? [];
  // Notas do diário: o dia (Dia, Mês e Ano) ou os sete dias da semana (Semana), pela mesma faixa da página direita.
  const faixaDiario = visao === 'semana' ? faixaEsq : faixaDoDia(data);
  const diarioPeriodo = useDiarioIntervalo(faixaDiario.from, faixaDiario.to);
  const rascunhosNovos = useRascunhosNovos(user?.id ?? null, faixaDiario.from, faixaDiario.to);
  const diarioLido = useUltimo(diarioPeriodo.itens);
  const notasDiario: ResumoNota[] = (diarioLido ?? []).map(resumoDaApi);
  const erroNotasDiario = diarioPeriodo.erro && diarioLido === undefined ? diarioPeriodo.erro : null;
  const postIts = visao === 'semana' ? notasDaSemana(notasLista, segunda) : notasDoDia(notasLista, data);

  const semanaInteira = semanaDe(civil, inicio);
  const [metadeEsq, metadeDir] = metadesDaSemana(semanaInteira);
  const chaveHoje = hoje;
  const hojeDesabilitado = data === hoje;
  const feitas = itensDoDia.filter((item) => item.feita).length;
  // Dia ainda carregando não mostra "0 atividades"; se a leitura falhou, a página da direita mostra o erro.
  const carregandoDia = itensDir === undefined;
  const erroDia = atDir.erro && itensDir === undefined ? atDir.erro : null;
  const contagem = erroDia
    ? ''
    : carregandoDia
      ? 'Carregando…'
      : `${itensDoDia.length} ${itensDoDia.length === 1 ? 'atividade' : 'atividades'}${itensDoDia.length > 0 ? ` · ${feitas} feita${feitas === 1 ? '' : 's'}` : ''}`;

  // Linha de "agora" e rolagem do dia.
  const minutoAtual = data === hoje ? agora.getHours() * 60 + agora.getMinutes() : null;
  const primeiraComHora = itensDoDia.find((item) => item.horario);
  const minutoFoco = minutoAtual ?? (primeiraComHora?.horario ? minutosDe(primeiraComHora.horario) : MINUTO_PADRAO_DO_DIA);
  // Só centraliza com o dia lido e na tela; a troca de período mantém os itens antigos enquanto chega o novo.
  const prontoParaCentralizar = visao === 'dia' && itensDir !== undefined && !atDir.carregando && !atDir.atualizando;
  const anuncioBusca = useCentralizarItem({
    alvo,
    pronto: prontoParaCentralizar,
    dataAtual: data,
    visaoDia: visao === 'dia',
    onConcluido: () => setAlvo(null),
  });

  // Erro e aviso do topo. Um aviso por vez: local, saída da conta, ação falha, depois a leitura dos post-its.
  const erroPrincipal = atEsq.erro && itensEsq === undefined ? atEsq.erro : null;
  const avisoNotas = notas.erro && notas.erro !== erroNotasFechado ? notas.erro : null;
  const textoAviso = avisoLocal ?? sairDaConta.erro ?? atEsq.aviso ?? atDir.aviso ?? avisoNotas;
  const aviso = textoAviso ? { texto: textoAviso, tentar: !avisoLocal && !sairDaConta.erro && !atEsq.aviso && !atDir.aviso && avisoNotas ? () => void notas.recarregar() : null } : null;
  function fecharAviso() {
    setAvisoLocal(null);
    sairDaConta.limparErro();
    atEsq.limparAviso();
    atDir.limparAviso();
    setErroNotasFechado(notas.erro);
  }

  // Tempo: só com cidade; sem cidade, um convite; fora do alcance da previsão, nada.
  const cidadeDoPerfil = user?.city?.name ?? null;
  const diaPrevisao = previsaoDoDia(previsao.previsao, data);
  let tempo: ReactNode = null;
  if (!cidadeDoPerfil) {
    tempo = <PostItTempo cidade={null} dia={null} desatualizado={false} />;
  } else if (previsao.erro && previsao.previsao === undefined) {
    tempo = (
      <aside className="postit-tempo postit-tempo--vazio" aria-label="Previsão do tempo">
        <p className="postit-tempo__convite">Previsão indisponível agora.</p>
        <button type="button" className="postit-tempo__link" onClick={() => void previsao.recarregar()}>
          Tentar de novo
        </button>
      </aside>
    );
  } else if (diaPrevisao && previsao.previsao) {
    tempo = (
      <PostItTempo
        cidade={previsao.previsao.city?.name ?? cidadeDoPerfil}
        dia={diaPrevisao}
        desatualizado={previsao.previsao.stale}
      />
    );
  }

  // ----- Navegação -----
  // Clique com texto não salvo em qualquer controle do caderno: pergunta antes (ver useDescarteDiario).

  function escolherMes(mes: number) {
    irPara({ data: diaAoEscolherMes(civil.ano, mes, hojeCivil) });
  }

  function navegar(sentido: 1 | -1) {
    irPara({ data: passoDaVisao(visao, data, sentido) });
  }

  function escolherDiaCivil(dia: DataCivil) {
    irPara({ data: chaveDe(dia) });
  }

  // Ano: tocar num dia mantém a visão e mostra o dia na página da direita (como no Mês).
  const rolarAposDia = useRef(false);
  function escolherDiaNoAno(dia: DiaCalendario) {
    const chave = chaveData(dia);
    if (chave === data) {
      rolarParaPaginaDireita();
      return;
    }
    rolarAposDia.current = true;
    irPara({ data: chave });
  }

  // Coluna única (celular e tablet em pé): a página da direita fica abaixo; a rolagem leva ao topo dela.
  function rolarParaPaginaDireita() {
    if (!window.matchMedia('(max-width: 1023px)').matches) return;
    const suave = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.querySelector<HTMLElement>('.caderno-real .pagina-direita')?.scrollIntoView({ block: 'start', behavior: suave ? 'smooth' : 'auto' });
  }

  useEffect(() => {
    if (!rolarAposDia.current) return;
    rolarAposDia.current = false;
    rolarParaPaginaDireita();
    // Só quando o dia muda (o toque no Ano); a rolagem não depende de outras mudanças.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // ----- Ações sobre as atividades -----
  function abrirDetalhe(item: ItemDia) {
    setJanela({ tipo: 'detalhe', id: item.id });
  }

  function encontrarItem(id: string): ItemDia | undefined {
    return Object.values(porDiaEsq).flat().find((i) => i.id === id) ?? itensDoDia.find((i) => i.id === id);
  }

  async function acaoAtividade(acao: () => Promise<unknown>) {
    setAvisoLocal(null);
    setOcupado(true);
    try {
      await acao();
    } catch (falha) {
      setAvisoLocal(erroParaTexto(falha));
    } finally {
      setOcupado(false);
    }
  }

  function alternarFeita(item: ItemDia) {
    void atEsq.concluir(item.origem, !item.feita);
  }

  function mudarCor(item: ItemDia, cor: string) {
    void atEsq.mudarCor(item.origem, cor);
  }

  /** Move pelo dia de origem e de destino: o período acompanha o deslocamento. */
  function moverItem(item: ItemDia, diaOrigem: string, diaDestino: string) {
    if (diaOrigem === diaDestino) return;
    const deslocamento = diferencaEmDias(diaOrigem, diaDestino);
    const novaData = somarDias(item.origem.date, deslocamento);
    void atEsq.mover(item.origem, novaData);
  }

  function iniciarEdicao(item: ItemDia) {
    if (item.origem.occurrence_date === null) {
      setJanela({ tipo: 'formulario', modo: { tipo: 'serie', serie: item.origem }, dataInicial: data });
      return;
    }
    setJanela({ tipo: 'escopo-editar', id: item.id });
  }

  /** Só esta ocorrência: abre o formulário com os campos dela. */
  function editarSoEsta(item: ItemDia) {
    setJanela({ tipo: 'formulario', modo: { tipo: 'ocorrencia', item: item.origem }, dataInicial: item.dia });
  }

  /** Toda a série: lê a série inteira antes, para o rascunho não partir da ocorrência. */
  async function editarSerieToda(item: ItemDia) {
    setAvisoLocal(null);
    setOcupado(true);
    try {
      const serie = await atEsq.carregarSerie(item.origem);
      setJanela({ tipo: 'formulario', modo: { tipo: 'serie', serie }, dataInicial: item.dia });
    } catch (falha) {
      setAvisoLocal(erroParaTexto(falha));
      setJanela(null);
    } finally {
      setOcupado(false);
    }
  }

  async function excluirItem(item: ItemDia, todaASerie: boolean) {
    await acaoAtividade(async () => {
      if (todaASerie || item.origem.occurrence_date === null) await atEsq.excluirSerie(item.origem);
      else await atEsq.cancelarOcorrencia(item.origem);
      setJanela(null);
    });
  }

  async function guardarFormulario(corpo: AtividadeCorpo, lembretes?: string[]) {
    if (janela?.tipo !== 'formulario') return;
    const { modo } = janela;
    let idAtividade: number;
    if (modo.tipo === 'nova') idAtividade = await atEsq.criar(corpo);
    else if (modo.tipo === 'serie') {
      await atEsq.editarSerie(modo.serie, corpo);
      idAtividade = modo.serie.id;
    } else {
      await atEsq.editarOcorrencia(modo.item, corpo);
      idAtividade = modo.item.id;
    }
    // Atividade já salva: se o aviso falhar, a página avisa e não repete a criação.
    if (lembretes !== undefined) {
      try {
        await pushApi.definirLembretes(idAtividade, lembretes, fusoDoNavegador());
      } catch {
        setAvisoLocal('A atividade foi salva, mas os lembretes não. Abra a atividade e escolha o aviso de novo.');
      }
    }
    setJanela(null);
    if (modo.tipo === 'nova' && corpo.date !== data) irPara({ data: corpo.date });
  }

  // ----- Post-its (erros viram mensagem no papel) -----
  async function criarPostIt(dados: DadosPostIt) {
    try {
      await notas.criar(
        visao === 'semana'
          ? { scope: 'week', date: segunda, text: dados.texto, color: dados.cor, stickers: dados.adesivos }
          : { scope: 'day', date: data, text: dados.texto, color: dados.cor, stickers: dados.adesivos },
      );
    } catch (falha) {
      throw new Error(erroParaTexto(falha));
    }
  }

  async function editarPostIt(id: string, dados: DadosPostIt) {
    const nota = notasLista.find((n) => String(n.id) === id);
    if (!nota) throw new Error('Este post-it não está mais aqui. Atualize a página.');
    try {
      await notas.editar(nota, { text: dados.texto, color: dados.cor, stickers: dados.adesivos });
    } catch (falha) {
      throw new Error(erroParaTexto(falha));
    }
  }

  async function excluirPostIt(id: string) {
    const nota = notasLista.find((n) => String(n.id) === id);
    if (!nota) throw new Error('Este post-it não está mais aqui. Atualize a página.');
    try {
      await notas.excluir(nota);
    } catch (falha) {
      throw new Error(erroParaTexto(falha));
    }
  }

  // ----- Notas do diário (folha) -----
  function abrirNovaNota() {
    guardarDescarte(() => setFolha({ tipo: 'nova', chave: data }));
  }

  function abrirNota(id: string) {
    guardarDescarte(() => setFolha({ tipo: 'ler', id: Number(id) }));
  }

  function mudarFolha(novo: ModoFolha | null) {
    guardarDescarte(() => setFolha(novo));
  }

  // ----- Cores salvas -----
  async function salvarCor(cor: string) {
    try {
      await cores.adicionar(cor);
    } catch (falha) {
      setAvisoLocal(erroParaTexto(falha));
    }
  }

  async function removerCor(cor: string) {
    try {
      await cores.remover(cor);
    } catch (falha) {
      setAvisoLocal(erroParaTexto(falha));
    }
  }

  // ----- Cabeçalho da página da esquerda -----
  const textoDoTitulo =
    visao === 'mes' ? (
      <>
        {NOMES_MESES[civil.mes]} <span className="pagina__ano-discreto">{civil.ano}</span>
      </>
    ) : visao === 'semana' ? (
      <>
        {faixaDaSemanaTexto(civil, inicio)}{' '}
        <span className="pagina__semana-numero">
          (<span className="semana-longa">semana </span>
          <span className="semana-curta">sem. </span>
          {numeroDaSemana(civil, inicio)})
        </span>
      </>
    ) : (
      tituloDaVisao(visao, civil)
    );

  const setas = UNIDADE_DAS_SETAS[visao];
  const cabecalhoEsquerda = (
    <header className="pagina__cabecalho" data-soltos-regiao="cabecalho">
      <IlustracaoEstacao estacao={estacaoDoMes(civil.mes)} dobra={visao === 'semana'} />
      <div className="pagina__linha-mes">
        <h2 className="pagina__titulo">{textoDoTitulo}</h2>
        <p className="pagina__ano">
          <button type="button" className="pagina__seta" aria-label={setas.anterior} onClick={() => navegar(-1)}>
            ‹
          </button>
          <button type="button" className="pagina__seta" aria-label={setas.proxima} onClick={() => navegar(1)}>
            ›
          </button>
        </p>
      </div>
      {itensEsq === undefined && !erroPrincipal && (
        <p className="caderno__estado" aria-live="polite">
          Carregando…
        </p>
      )}
    </header>
  );

  let conteudoEsquerda: ReactNode;
  if (erroPrincipal) {
    conteudoEsquerda = (
      <div className="caderno__estado caderno__estado--erro" role="alert">
        <p>{erroPrincipal}</p>
        <button type="button" className="nova__principal" onClick={() => void atEsq.recarregar()}>
          Tentar de novo
        </button>
      </div>
    );
  } else if (visao === 'ano') {
    conteudoEsquerda = (
      <VisaoAno
        ano={civil.ano}
        inicio={inicio}
        mesSelecionado={civil.mes}
        itens={porDiaEsq}
        onEscolherMes={(mes) => {
          irPara({ visao: 'mes', data: diaAoEscolherMes(civil.ano, mes, hojeCivil) });
        }}
        onEscolherDia={escolherDiaNoAno}
        chaveHoje={chaveHoje}
        chaveSelecionada={data}
        feriados={feriadosPorDia}
      />
    );
  } else if (visao === 'mes') {
    conteudoEsquerda = (
      <VisaoMes
        ano={civil.ano}
        mes={civil.mes}
        inicio={inicio}
        diaSelecionado={civil.dia}
        chaveHoje={chaveHoje}
        itens={porDiaEsq}
        onEscolherDia={escolherDiaCivil}
        onMover={moverItem}
        feriados={feriadosPorDia}
      />
    );
  } else if (visao === 'semana') {
    conteudoEsquerda = (
      <VisaoSemana
        dias={metadeEsq}
        chaveSelecionada={data}
        chaveHoje={chaveHoje}
        itens={porDiaEsq}
        onEscolherDia={(dia) => escolherDiaCivil(dia)}
        onMover={moverItem}
        feriados={feriadosPorDia}
      />
    );
  } else {
    conteudoEsquerda = (
      <VisaoDia
        itens={itensDoDia}
        onAlternarFeita={alternarFeita}
        onAbrirDetalhe={abrirDetalhe}
        minutoFoco={minutoFoco}
        minutoAtual={minutoAtual}
      />
    );
  }

  // Remonta (e repete a virada) só quando muda o período mostrado; clicar num dia do mês não remonta.
  const periodo = visao === 'ano' ? `${civil.ano}` : visao === 'mes' ? `${civil.ano}-${civil.mes}` : visao === 'semana' ? segunda : data;
  const paginaEsquerda = (
    <div key={`${visao}|${periodo}`} className={`pagina-esquerda caderno-virar visao-${visao}`}>
      {cabecalhoEsquerda}
      {conteudoEsquerda}
    </div>
  );

  const titulosDireita = visao === 'semana' ? faixaDaSemanaTexto(civil, inicio) : dataPorExtenso(civil);

  const folhaNode: ReactNode = folha ? (
    <FolhaDiario
      modo={folha}
      rotuloVoltar="Voltar"
      escritas={escritasDiario}
      onSujo={alterarSujo}
      onMudar={mudarFolha}
    />
  ) : null;

  const paginaDireita = (
      <PaginaDireita
        entradaAdesivos={<EntradaAdesivos soltos={soltos} />}
      folha={folhaNode}
      rascunhos={rascunhosNovos.filter((r) => !(folha?.tipo === 'nova' && folha.chave === r.chave)).map((r) => ({ chave: r.chave, titulo: r.rascunho.titulo.trim() || 'Sem título' }))}
      onAbrirRascunho={(chave) => guardarDescarte(() => setFolha({ tipo: 'nova', chave }))}
      notasDiario={notasDiario}
      onAbrirNota={abrirNota}
      onNovaNota={abrirNovaNota}
      erroNotas={erroNotasDiario}
      onTentarNotas={() => void diarioPeriodo.recarregar()}
      semana={visao === 'semana'}
      titulo={titulosDireita}
      estacao={estacaoDoMes(civil.mes)}
      apenasSemHora={visao === 'dia'}
      itensDoDia={itensDoDia}
      diasDaSemana={metadeDir}
      semanaInteira={semanaInteira}
      itensDaSemana={porDiaEsq}
      feriados={feriadosPorDia}
      chaveSelecionada={data}
      chaveHoje={chaveHoje}
      onEscolherDia={(dia) => escolherDiaCivil(dia)}
      onMoverNaSemana={moverItem}
      notas={postIts}
      onCriarPostIt={criarPostIt}
      onEditarPostIt={editarPostIt}
      onExcluirPostIt={excluirPostIt}
      tempo={visao === 'semana' ? null : tempo}
      carregandoDia={carregandoDia}
      erroDia={erroDia}
      onTentarDia={() => void atDir.recarregar()}
      onAlternarFeita={alternarFeita}
      onMudarCor={mudarCor}
      onAbrirDetalhe={abrirDetalhe}
      minhasCores={cores.cores ?? []}
      onSalvarCor={(cor) => void salvarCor(cor)}
      onRemoverCor={(cor) => void removerCor(cor)}
      contagem={contagem}
      />
  );

  // ----- Diálogos -----
  const itemDaJanela = janela && 'id' in janela ? encontrarItem(janela.id) : undefined;

  return (
    <main className="amostra caderno-real">
      <div className="amostra__conteudo">
        <CabecalhoCaderno
          visao={visao}
          onMudar={(novo: Visao) => irPara({ visao: novo })}
          onAdicionar={() => setJanela({ tipo: 'formulario', modo: { tipo: 'nova' }, dataInicial: data })}
          onHoje={() => irPara({ data: hoje })}
          hojeDesabilitado={hojeDesabilitado}
          onAbrirDia={(novo) => {
            setAlvo(novo);
            irPara({ visao: 'dia', data: novo.dia });
          }}
          admin={Boolean(user?.is_admin)}
          feriadosLigados={feriadosLigados}
          onAlternarFeriados={alternarFeriados}
          hrefImprimir={`/imprimir?visao=${visao === 'ano' || visao === 'mes' || visao === 'semana' || visao === 'dia' ? visao : 'mes'}&data=${data}`}
          onCategorias={() => setJanela({ tipo: 'categorias' })}
          onSair={() => void sairDaConta.sair()}
        />

        <AvisoOffline />
        {!folha && <BarraAdesivosSoltos soltos={soltos} />}
        <p className="sr-only" aria-live="polite">{anuncioBusca}</p>

        {lembretePendente !== null && folha && (
          <div className="caderno__aviso" role="alert">
            <p>Chegou um lembrete. Abrir agora descarta o texto que ainda não foi salvo.</p>
            <div className="caderno__aviso-acoes">
              <button
                type="button"
                className="botao-tentar"
                onClick={() =>
                  guardarDescarte(() => {
                    setFolha(null);
                    setLembretePendente(null);
                    abrirLembrete(lembretePendente);
                  })
                }
              >
                Abrir lembrete
              </button>
            </div>
          </div>
        )}

        {aviso && (
          <div className="caderno__aviso" role="alert">
            <p>{aviso.texto}</p>
            <div className="caderno__aviso-acoes">
              {aviso.tentar && (
                <button type="button" className="botao-tentar" onClick={aviso.tentar}>
                  Tentar de novo
                </button>
              )}
              <button type="button" className="caderno__fechar-aviso" onClick={fecharAviso}>
                Fechar aviso
              </button>
            </div>
          </div>
        )}

        <div className="amostra__mesa entra" style={{ '--i': 2 } as CSSProperties}>
          <Caderno
            ocultarNoCelular={folha ? 'esquerda' : undefined}
            paginaEsquerda={paginaEsquerda}
            paginaDireita={paginaDireita}
            abas={<AbasMeses mesSelecionado={civil.mes} mesAtual={civil.ano === hojeCivil.ano ? hojeCivil.mes : null} onEscolher={escolherMes} />}
          />
        </div>
      </div>

      {!folha && <CamadasSoltos soltos={soltos} />}
      {!folha && <EscolhaAdesivo soltos={soltos} />}

      {dialogoDescarte}

      {janela?.tipo === 'formulario' && (
        <FormularioAtividade
          modo={janela.modo}
          dataInicial={janela.dataInicial}
          categorias={categorias.itens ?? []}
          cores={cores.cores ?? []}
          onSalvarCor={async (cor) => {
            await cores.adicionar(cor);
          }}
          onRemoverCor={async (cor) => {
            await cores.remover(cor);
          }}
          onGuardar={guardarFormulario}
          onFechar={() => setJanela(null)}
          avisoLembrete={
            lembretePendente === null
              ? undefined
              : {
                  aoAbrir: () => {
                    setJanela(null);
                    abrirLembrete(lembretePendente);
                  },
                }
          }
        />
      )}

      {janela?.tipo === 'detalhe' && itemDaJanela && (
        <DetalheAtividade
          item={itemDaJanela}
          categorias={categorias.itens ?? []}
          ocupado={ocupado}
          onConcluir={() => alternarFeita(itemDaJanela)}
          onEditar={() => iniciarEdicao(itemDaJanela)}
          onExcluir={() => setJanela({ tipo: 'escopo-excluir', id: itemDaJanela.id })}
          onMover={(novoDia) => moverItem(itemDaJanela, itemDaJanela.dia, novoDia)}
          onFechar={() => setJanela(null)}
        />
      )}

      {janela?.tipo === 'escopo-editar' && itemDaJanela && (
        <EscolhaEscopo
          titulo="Editar repetição"
          texto="Esta atividade se repete. Você quer mudar só esta ocorrência ou a série inteira?"
          ocupado={ocupado}
          opcoes={[
            { rotulo: 'Só esta', acao: () => editarSoEsta(itemDaJanela) },
            { rotulo: 'Toda a série', acao: () => void editarSerieToda(itemDaJanela) },
          ]}
          onFechar={() => setJanela(null)}
        />
      )}

      {janela?.tipo === 'escopo-excluir' && itemDaJanela && (
        <EscolhaEscopo
          titulo="Excluir atividade"
          texto={
            itemDaJanela.origem.occurrence_date === null
              ? 'Excluir esta atividade? Ela sai de todos os dias.'
              : 'Esta atividade se repete. Você quer excluir só esta ocorrência ou a série inteira?'
          }
          ocupado={ocupado}
          opcoes={
            itemDaJanela.origem.occurrence_date === null
              ? [{ rotulo: 'Excluir', perigo: true, acao: () => void excluirItem(itemDaJanela, true) }]
              : [
                  { rotulo: 'Só esta', perigo: true, acao: () => void excluirItem(itemDaJanela, false) },
                  { rotulo: 'Toda a série', perigo: true, acao: () => void excluirItem(itemDaJanela, true) },
                ]
          }
          onFechar={() => setJanela(null)}
        />
      )}

      {janela?.tipo === 'categorias' && (
        <CategoriasDialogo
          onFechar={() => setJanela(null)}
          cores={cores.cores ?? []}
          onSalvarCor={async (cor) => {
            await cores.adicionar(cor);
          }}
          onRemoverCor={async (cor) => {
            await cores.remover(cor);
          }}
        />
      )}
    </main>
  );
}
