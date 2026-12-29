// Sino de notificações dos lembretes, no cabeçalho do caderno. Funciona com ou sem push.
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { notificacoesApi, type ItemNotificacao } from '../../api/notificacoes';
import { useAuth } from '../auth/AuthContext';
import { agruparPorDia, nomeAcessivel, ROTULO_GRUPO, rotuloDiaHora, rotuloHaQuanto, textoContador, type GrupoSino } from './tempo';
import { abrirSessaoDeNotificacoes, geracaoDaSessao, guardarNotificacoes, lerNotificacoesGuardadas } from './cache';
import { aplicarBadge } from './icone';
import './Sino.css';

const INTERVALO_CONTAGEM_MS = 60_000;
const TAMANHO_PAGINA = 20;

/** Hoje no fuso do aparelho, AAAA-MM-DD. */
function hojeLocal(): string {
  const agora = new Date();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return `${agora.getFullYear()}-${mes}-${dia}`;
}

export function SinoNotificacoes() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const usuarioId = user?.id ?? null;
  const idPainel = useId();
  const [aberto, setAberto] = useState(false);
  const [naoLidas, setNaoLidas] = useState(0);
  const [itens, setItens] = useState<ItemNotificacao[]>([]);
  const [proximo, setProximo] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [semConexao, setSemConexao] = useState(false);
  const [confirmandoLimpeza, setConfirmandoLimpeza] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const painel = useRef<HTMLDivElement>(null);

  // Sessão da conta: o cache é desta conta, e respostas de outra sessão não são gravadas.
  useEffect(() => {
    if (usuarioId !== null) abrirSessaoDeNotificacoes(usuarioId);
  }, [usuarioId]);

  const atualizarContagem = useCallback(async () => {
    try {
      const { nao_lidas } = await notificacoesApi.contagem();
      setNaoLidas(nao_lidas);
      void aplicarBadge(navigator as Navigator & Parameters<typeof aplicarBadge>[0], nao_lidas);
    } catch {
      // sem conexão ou sem sessão: o contador fica como estava
    }
  }, []);

  // Contador ao abrir o caderno, ao voltar para a aba, ao chegar um lembrete (mensagem do service worker)
  // e por uma consulta leve a cada minuto, só com a aba visível.
  useEffect(() => {
    void atualizarContagem();
    const aoVoltar = () => {
      if (document.visibilityState === 'visible') void atualizarContagem();
    };
    const aoChegar = (evento: MessageEvent) => {
      if (evento.data?.type === 'LEMBRETE_CHEGOU') void atualizarContagem();
    };
    const intervalo = window.setInterval(() => {
      if (document.visibilityState === 'visible') void atualizarContagem();
    }, INTERVALO_CONTAGEM_MS);
    document.addEventListener('visibilitychange', aoVoltar);
    navigator.serviceWorker?.addEventListener('message', aoChegar);
    return () => {
      window.clearInterval(intervalo);
      document.removeEventListener('visibilitychange', aoVoltar);
      navigator.serviceWorker?.removeEventListener('message', aoChegar);
    };
  }, [atualizarContagem]);

  const carregar = useCallback(async (primeiraPagina: boolean) => {
    if (usuarioId === null) return;
    setCarregando(true);
    const geracao = geracaoDaSessao();
    try {
      const pagina = await notificacoesApi.listar(TAMANHO_PAGINA, primeiraPagina ? undefined : proximo ?? undefined);
      setSemConexao(false);
      setNaoLidas(pagina.nao_lidas);
      void aplicarBadge(navigator as Navigator & Parameters<typeof aplicarBadge>[0], pagina.nao_lidas);
      setProximo(pagina.proximo);
      setItens((anteriores) => (primeiraPagina ? pagina.items : [...anteriores, ...pagina.items]));
      if (primeiraPagina) guardarNotificacoes(usuarioId, geracao, pagina.items);
    } catch (falha) {
      const guardados = primeiraPagina ? lerNotificacoesGuardadas(usuarioId) : null;
      if (guardados) {
        setItens(guardados);
        setProximo(null);
        setSemConexao(true);
      } else if (falha instanceof ApiError) {
        setAviso('Não consegui carregar as notificações. Tente de novo.');
      } else {
        setAviso('Sem conexão. Tente de novo quando a internet voltar.');
      }
    } finally {
      setCarregando(false);
    }
  }, [proximo, usuarioId]);

  // Abre: carrega a primeira página e leva o foco para o painel (o Tab percorre as ações e os itens a partir dele).
  useEffect(() => {
    if (!aberto) return;
    setAviso(null);
    void carregar(true);
    painel.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  // Fecha ao clicar fora e com Esc; ao fechar, o foco volta para o botão do sino.
  useEffect(() => {
    if (!aberto) return;
    const aoClicar = (evento: MouseEvent) => {
      const alvo = evento.target as Node;
      if (painel.current?.contains(alvo) || botao.current?.contains(alvo)) return;
      setAberto(false);
    };
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') {
        setAberto(false);
        botao.current?.focus();
      }
    };
    document.addEventListener('mousedown', aoClicar);
    document.addEventListener('keydown', aoTeclar);
    return () => {
      document.removeEventListener('mousedown', aoClicar);
      document.removeEventListener('keydown', aoTeclar);
    };
  }, [aberto]);

  const abrirItem = async (item: ItemNotificacao) => {
    setAberto(false);
    if (!semConexao) {
      try {
        await notificacoesApi.marcarLida(item.id);
        setItens((lista) => lista.map((i) => (i.id === item.id ? { ...i, read: true } : i)));
        setNaoLidas((n) => Math.max(0, n - (item.read ? 0 : 1)));
      } catch {
        // a leitura marca quando a conexão voltar; abrir o dia não depende disso
      }
    }
    const occ = item.serie ? item.occurrence_date : '';
    const chave = `${item.activity_id}|${occ}|${item.day}`;
    navigate(`/?visao=dia&data=${encodeURIComponent(item.day)}&lembrete=${encodeURIComponent(chave)}`);
  };

  const remover = async (item: ItemNotificacao) => {
    try {
      await notificacoesApi.apagar(item.id);
      setItens((lista) => lista.filter((i) => i.id !== item.id));
      if (!item.read) setNaoLidas((n) => Math.max(0, n - 1));
    } catch {
      setAviso('Não consegui remover este aviso. Tente de novo.');
    }
  };

  const marcarTodas = async () => {
    try {
      await notificacoesApi.marcarTodas();
      setItens((lista) => lista.map((i) => ({ ...i, read: true })));
      setNaoLidas(0);
      void aplicarBadge(navigator as Navigator & Parameters<typeof aplicarBadge>[0], 0);
    } catch {
      setAviso('Não consegui marcar as notificações. Tente de novo.');
    }
  };

  const limpar = async () => {
    try {
      await notificacoesApi.limpar();
      setItens([]);
      setProximo(null);
      setNaoLidas(0);
      void aplicarBadge(navigator as Navigator & Parameters<typeof aplicarBadge>[0], 0);
      setConfirmandoLimpeza(false);
    } catch {
      setAviso('Não consegui limpar as notificações. Tente de novo.');
    }
  };

  const grupos = agruparPorDia(itens, hojeLocal());
  const texto = textoContador(naoLidas);
  const apenasLeitura = semConexao;
  const temItens = itens.length > 0;

  return (
    <div className="sino">
      <button
        ref={botao}
        type="button"
        className="sino__botao"
        aria-label={nomeAcessivel(naoLidas)}
        aria-haspopup="dialog"
        aria-expanded={aberto}
        aria-controls={idPainel}
        onClick={() => setAberto((valor) => !valor)}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
          <path
            d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z M10 20.5a2 2 0 0 0 4 0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </svg>
        {texto !== null && (
          <span className="sino__contador" aria-hidden="true">
            {texto}
          </span>
        )}
      </button>

      {aberto && (
        <div id={idPainel} ref={painel} className="sino__painel" role="dialog" aria-label="Notificações" aria-modal="false" tabIndex={-1}>
          <header className="sino__cabecalho">
            <h2 className="sino__titulo">Notificações</h2>
            {temItens && (
              <div className="sino__acoes-topo">
                <button type="button" className="sino__acao" onClick={() => void marcarTodas()} disabled={apenasLeitura || naoLidas === 0}>
                  Marcar todas como lidas
                </button>
                {!confirmandoLimpeza ? (
                  <button type="button" className="sino__acao" onClick={() => setConfirmandoLimpeza(true)} disabled={apenasLeitura}>
                    Limpar
                  </button>
                ) : (
                  <button type="button" className="sino__acao sino__acao--perigo" onClick={() => void limpar()}>
                    Confirmar limpeza
                  </button>
                )}
              </div>
            )}
          </header>

          {semConexao && <p className="sino__aviso">Sem conexão: esta é a última lista guardada. Só leitura por enquanto.</p>}
          {aviso && (
            <p className="sino__aviso" role="alert">
              {aviso}
            </p>
          )}

          {!carregando && !temItens && !aviso && (
            <div className="sino__vazio">
              <p>Nenhum lembrete ainda.</p>
              <button type="button" className="sino__acao" onClick={() => { setAberto(false); navigate('/perfil'); }}>
                Ligar os lembretes
              </button>
            </div>
          )}

          {(Object.keys(ROTULO_GRUPO) as GrupoSino[]).map((grupo) =>
            grupos[grupo].length === 0 ? null : (
              <section key={grupo} className="sino__grupo" aria-labelledby={`${idPainel}-${grupo}`}>
                <h3 id={`${idPainel}-${grupo}`} className="sino__grupo-titulo">
                  {ROTULO_GRUPO[grupo]}
                </h3>
                <ul className="sino__lista">
                  {grupos[grupo].map((item) => (
                    <li key={item.id} className={`sino__item${item.read ? '' : ' sino__item--nova'}`}>
                      <button type="button" className="sino__abrir" onClick={() => void abrirItem(item)}>
                        <span className="sino__cor" style={{ background: item.color }} aria-hidden="true" />
                        <span className="sino__texto">
                          <span className="sino__titulo-item">{item.title}</span>
                          <span className="sino__quando">
                            {rotuloDiaHora(item.day, item.start_time)} · {rotuloHaQuanto(item.minutes_ago)}
                          </span>
                        </span>
                        {!item.read && <span className="sino__ponto" aria-hidden="true" />}
                        <span className="sr-only">{item.read ? 'lida' : 'não lida'}</span>
                      </button>
                      <button
                        type="button"
                        className="sino__remover"
                        aria-label={`Remover o aviso de ${item.title}`}
                        onClick={() => void remover(item)}
                        disabled={apenasLeitura}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ),
          )}

          {proximo !== null && !semConexao && (
            <button type="button" className="sino__acao sino__mais" onClick={() => void carregar(false)} disabled={carregando}>
              {carregando ? 'Carregando…' : 'Carregar mais'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
