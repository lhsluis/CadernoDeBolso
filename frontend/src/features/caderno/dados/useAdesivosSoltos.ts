// Adesivos soltos da página atual (dia, semana, mês ou ano). Escritas são otimistas: a tela muda na hora e,
// se o servidor recusar, volta ao valor anterior com a mensagem. Sem internet só se vê (nada é editado).
import { useCallback, useEffect, useRef, useState } from 'react';
import { adesivosSoltosApi, type AdesivoSolitoAjuste } from '../../../api/adesivosSoltos';
import type { AdesivoSolto, PaginaTipo, RegiaoAdesivo, TamanhoAdesivo } from '../../../api/types';
import { mensagemParaUsuario } from '../../../lib/apiErrors';
import { useSemInternet } from '../../../lib/conexao';
import { MAXIMO_ADESIVOS_PAGINA } from '../soltos/regras';
import { lugarParaColarNaTela } from '../soltos/lugar';

/** Até 30 ações desfeitas, só nesta página e só nesta sessão. */
const LIMITE_DESFAZER = 30;
const MSG_SEM_INTERNET = 'Sem internet: os adesivos ficam só para ver até a conexão voltar.';

type Desfazer =
  | { tipo: 'colado'; id: number }
  | { tipo: 'ajustado'; id: number; anterior: AdesivoSolitoAjuste }
  | { tipo: 'removido'; item: AdesivoSolto };

export interface ResultadoAdesivosSoltos {
  itens: AdesivoSolto[] | undefined;
  erro: string | null;
  aviso: string | null;
  semInternet: boolean;
  lotada: boolean;
  modo: boolean;
  selecionado: number | null;
  podeDesfazer: boolean;
  setModo: (ligado: boolean) => void;
  selecionar: (id: number | null) => void;
  colar: (regiao: RegiaoAdesivo, x: number, y: number, emoji: string, tamanho?: TamanhoAdesivo) => Promise<AdesivoSolto | null>;
  mover: (id: number, x: number, y: number, regiao?: RegiaoAdesivo) => void;
  escolhendo: boolean;
  abrirEscolha: () => void;
  fecharEscolha: () => void;
  colarEscolhido: (emoji: string) => Promise<void>;
  ajustar: (id: number, campos: AdesivoSolitoAjuste) => void;
  remover: (id: number) => void;
  desfazer: () => void;
  limparErro: () => void;
}

/** Valores que os campos mudados tinham antes (para o desfazer e para reverter uma falha). */
function valoresAnteriores(atual: AdesivoSolto, campos: AdesivoSolitoAjuste): AdesivoSolitoAjuste {
  const anterior: Record<string, unknown> = {};
  for (const chave of Object.keys(campos)) anterior[chave] = (atual as unknown as Record<string, unknown>)[chave];
  return anterior as AdesivoSolitoAjuste;
}

export function useAdesivosSoltos(tipo: PaginaTipo, data: string): ResultadoAdesivosSoltos {
  const semInternet = useSemInternet();
  const [itens, setItens] = useState<AdesivoSolto[] | undefined>(undefined);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [modo, setModoEstado] = useState(false);
  const [selecionado, setSelecionado] = useState<number | null>(null);
  const [temDesfazer, setTemDesfazer] = useState(false);
  const [escolhendo, setEscolhendo] = useState(false);
  const pilha = useRef<Desfazer[]>([]);
  /** Id antigo -> id novo, quando um adesivo removido é colado de volta pelo desfazer. */
  const remapa = useRef(new Map<number, number>());
  const pagina = `${tipo}|${data}`;
  const paginaAtual = useRef(pagina);

  // Ao trocar de página: carrega a nova e esquece a seleção e o desfazer da anterior.
  useEffect(() => {
    paginaAtual.current = pagina;
    pilha.current = [];
    remapa.current = new Map();
    setTemDesfazer(false);
    setSelecionado(null);
    setErro(null);
    setAviso(null);
    setItens(undefined);
    let vivo = true;
    adesivosSoltosApi
      .listar(tipo, data)
      .then((lista) => {
        if (vivo) setItens(lista);
      })
      .catch((falha: unknown) => {
        if (vivo) setErro(mensagemParaUsuario(falha));
      });
    return () => {
      vivo = false;
    };
  }, [pagina, tipo, data]);

  const empurrar = useCallback((acao: Desfazer) => {
    pilha.current = [...pilha.current, acao].slice(-LIMITE_DESFAZER);
    setTemDesfazer(true);
  }, []);

  const resolver = useCallback((id: number) => remapa.current.get(id) ?? id, []);

  const setModo = useCallback(
    (ligado: boolean) => {
      if (ligado && semInternet) {
        setAviso(MSG_SEM_INTERNET);
        return;
      }
      setModoEstado(ligado);
      if (!ligado) setSelecionado(null);
    },
    [semInternet],
  );

  const bloqueadoOffline = useCallback((): boolean => {
    if (!semInternet) return false;
    setAviso(MSG_SEM_INTERNET);
    return true;
  }, [semInternet]);

  const lotada = (itens?.length ?? 0) >= MAXIMO_ADESIVOS_PAGINA;

  const colar = useCallback(
    async (regiao: RegiaoAdesivo, x: number, y: number, emoji: string, tamanho: TamanhoAdesivo = 'medio'): Promise<AdesivoSolto | null> => {
      if (bloqueadoOffline()) return null;
      if ((itens?.length ?? 0) >= MAXIMO_ADESIVOS_PAGINA) {
        setAviso(`Esta página já tem ${MAXIMO_ADESIVOS_PAGINA} adesivos. Tire um para colar outro.`);
        return null;
      }
      const paginaDoPedido = paginaAtual.current;
      try {
        const novo = await adesivosSoltosApi.criar({ tipo, data, emoji, regiao, x, y, tamanho });
        if (paginaAtual.current !== paginaDoPedido) return novo;
        setItens((atuais) => [...(atuais ?? []), novo]);
        setSelecionado(novo.id);
        empurrar({ tipo: 'colado', id: novo.id });
        return novo;
      } catch (falha) {
        setAviso(mensagemParaUsuario(falha));
        return null;
      }
    },
    [bloqueadoOffline, itens, tipo, data, empurrar],
  );

  /** Aplica campos na tela já e manda ao servidor; falha volta ao valor anterior. Devolve o anterior. */
  const aplicar = useCallback(
    (id: number, campos: AdesivoSolitoAjuste, guardarDesfazer: boolean) => {
      if (bloqueadoOffline()) return;
      const real = resolver(id);
      const atual = itens?.find((item) => item.id === id);
      if (!atual) return;
      const anterior = valoresAnteriores(atual, campos);
      setItens((lista) => lista?.map((item) => (item.id === id ? { ...item, ...campos } : item)));
      const paginaDoPedido = paginaAtual.current;
      adesivosSoltosApi
        .ajustar(real, campos)
        .then(() => {
          if (guardarDesfazer && paginaAtual.current === paginaDoPedido) empurrar({ tipo: 'ajustado', id: real, anterior });
        })
        .catch((falha: unknown) => {
          if (paginaAtual.current !== paginaDoPedido) return;
          setItens((lista) => lista?.map((item) => (item.id === id ? { ...item, ...anterior } : item)));
          setAviso(mensagemParaUsuario(falha));
        });
    },
    [bloqueadoOffline, empurrar, itens, resolver],
  );

  const mover = useCallback(
    (id: number, x: number, y: number, regiao?: RegiaoAdesivo) => aplicar(id, regiao ? { regiao, x, y } : { x, y }, true),
    [aplicar],
  );

  /** Escolheu um emoji: cai num lugar livre (sem texto) e a página entra no modo para ajustar. */
  const colarEscolhido = useCallback(
    async (emoji: string) => {
      setEscolhendo(false);
      // Liga o modo já: se "Pronto" for tocado enquanto o servidor responde, o modo não volta sozinho.
      setModoEstado(true);
      const lugar = lugarParaColarNaTela(itens ?? []) ?? { regiao: 'cabecalho', x: 0.5, y: 0.5 };
      await colar(lugar.regiao as RegiaoAdesivo, lugar.x, lugar.y, emoji);
    },
    [colar, itens],
  );
  const ajustar = useCallback((id: number, campos: AdesivoSolitoAjuste) => aplicar(id, campos, true), [aplicar]);

  const remover = useCallback(
    (id: number) => {
      if (bloqueadoOffline()) return;
      const real = resolver(id);
      const atual = itens?.find((item) => item.id === id);
      if (!atual) return;
      setItens((lista) => lista?.filter((item) => item.id !== id));
      setSelecionado((s) => (s === id ? null : s));
      const paginaDoPedido = paginaAtual.current;
      adesivosSoltosApi
        .excluir(real)
        .then(() => {
          if (paginaAtual.current === paginaDoPedido) empurrar({ tipo: 'removido', item: atual });
        })
        .catch((falha: unknown) => {
          if (paginaAtual.current !== paginaDoPedido) return;
          setItens((lista) => (lista ? [...lista, atual].sort((a, b) => a.ordem - b.ordem || a.id - b.id) : lista));
          setAviso(mensagemParaUsuario(falha));
        });
    },
    [bloqueadoOffline, empurrar, itens, resolver],
  );

  /** Desfaz a última ação desta página (colar, mover, girar, tamanho, frente ou remover). */
  const desfazer = useCallback(() => {
    if (bloqueadoOffline()) return;
    const acao = pilha.current[pilha.current.length - 1];
    if (!acao) return;
    pilha.current = pilha.current.slice(0, -1);
    setTemDesfazer(pilha.current.length > 0);
    const paginaDoPedido = paginaAtual.current;
    const naPagina = () => paginaAtual.current === paginaDoPedido;
    if (acao.tipo === 'colado') {
      const real = resolver(acao.id);
      setItens((lista) => lista?.filter((item) => item.id !== acao.id && item.id !== real));
      adesivosSoltosApi.excluir(real).catch((falha: unknown) => naPagina() && setAviso(mensagemParaUsuario(falha)));
    } else if (acao.tipo === 'ajustado') {
      const { id, anterior } = acao;
      setItens((lista) => lista?.map((item) => (item.id === id ? { ...item, ...anterior } : item)));
      adesivosSoltosApi.ajustar(resolver(id), anterior).catch((falha: unknown) => naPagina() && setAviso(mensagemParaUsuario(falha)));
    } else {
      const { item } = acao;
      adesivosSoltosApi
        .criar({ tipo: item.tipo, data, emoji: item.emoji, regiao: item.regiao, x: item.x, y: item.y, tamanho: item.tamanho, giro: item.giro })
        .then((novo) => {
          if (!naPagina()) return;
          remapa.current.set(item.id, novo.id);
          setItens((lista) => [...(lista ?? []), novo]);
        })
        .catch((falha: unknown) => naPagina() && setAviso(mensagemParaUsuario(falha)));
    }
  }, [bloqueadoOffline, data, resolver]);

  // Em modo de adesivos, Esc sai do modo; Delete remove o selecionado. Fora do modo, nada é interceptado.
  useEffect(() => {
    if (!modo) return;
    const aoApertar = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') setModo(false);
    };
    window.addEventListener('keydown', aoApertar);
    return () => window.removeEventListener('keydown', aoApertar);
  }, [modo, setModo]);

  return {
    itens,
    erro,
    aviso,
    semInternet,
    lotada,
    modo: modo && !semInternet,
    selecionado,
    podeDesfazer: temDesfazer && !semInternet,
    setModo,
    selecionar: setSelecionado,
    colar,
    mover,
    escolhendo,
    abrirEscolha: () => setEscolhendo(true),
    fecharEscolha: () => setEscolhendo(false),
    colarEscolhido,
    ajustar,
    remover,
    desfazer,
    limparErro: () => {
      setErro(null);
      setAviso(null);
    },
  };
}
