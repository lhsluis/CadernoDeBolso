import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Caderno } from '../Caderno';
import './diario.css';
import { ABREVIACOES_MESES, type DataCivil } from '../../../lib/calendario';
import { DURACAO_VIRADA_MS, LINHAS_MINIMAS, dataDaChave, linhasDaJanela, montarLinhas, paginarLinhas, PASSO_PAUTA, primeiraVisivel, type LinhaLista } from './paginacao';
import { useMediaQuery } from './useMediaQuery';
import type { ResumoNota } from './tipos';

export interface ListaDiarioProps {
  /** Todas as notas (a lista ordena e pagina). */
  notas: ResumoNota[];
  /** Primeira folha visível (guardada por quem usa, para voltar à mesma página). */
  pagina: number;
  onMudarPagina: (primeira: number) => void;
  onAbrirNota: (id: string) => void;
  /** Nota aberta ou escrita: ocupa a página da direita no lugar da lista. */
  folhaAberta?: ReactNode;
  /** Nível do título da lista (h1 na página de Notas, que não tem outro título). */
  titulo?: 'h1' | 'h2';
}


interface ViradaLista {
  chave: number;
  lado: 'esquerda' | 'direita';
  sentido: 1 | -1;
  frente: ReactNode;
  verso: ReactNode;
}

function dataCurta(data: DataCivil): string {
  return `${data.dia} ${ABREVIACOES_MESES[data.mes].toLowerCase()}`;
}

/**
 * Lista de todas as notas nas duas páginas (uma no celular e no tablet de uma coluna).
 * As folhas são paginadas pela altura medida: nada rola dentro da folha.
 */
export function ListaDiario({ notas, pagina, onMudarPagina, onAbrirNota, folhaAberta, titulo = 'h2' }: ListaDiarioProps) {
  const duasPaginas = useMediaQuery('(min-width: 1024px)');
  const [corpoEl, setCorpoEl] = useState<HTMLDivElement | null>(null);
  const [linhas, setLinhas] = useState(LINHAS_MINIMAS);
  const [virada, setVirada] = useState<ViradaLista | null>(null);
  const viradaRef = useRef<ViradaLista | null>(null);
  viradaRef.current = virada;
  const toque = useRef<{ x: number; y: number } | null>(null);

  // A altura sai da capacidade: o que cabe na janela define as linhas por folha (linhasDaJanela).
  // Mede ao montar (depois do layout e das fontes), ao girar ou mudar a janela. Não mede pelo conteúdo.
  const linhasRef = useRef(linhas);
  linhasRef.current = linhas;
  const janelaRef = useRef<{ largura: number; altura: number } | null>(null);
  const ancoraRef = useRef<string | null>(null);
  const folhasRef = useRef<LinhaLista[][]>([]);
  const primeiraRef = useRef(0);
  const calcularRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!corpoEl) return;
    const livro = corpoEl.closest<HTMLElement>('.livro');
    const calcular = () => {
      // Durante a virada há uma folha a mais na tela: o cálculo espera o fim.
      if (viradaRef.current || !livro) return;
      // Folha escondida (celular com nota aberta) não tem altura: mantém o último valor.
      if (livro.getBoundingClientRect().height === 0) return;
      const largura = window.innerWidth;
      const altura = window.innerHeight;
      // Celular: mudar só a altura (barra do navegador aparecendo ou sumindo) não repagina.
      const antes = janelaRef.current;
      if (antes && antes.largura === largura && Math.abs(antes.altura - altura) < 120) return;
      janelaRef.current = { largura, altura };
      const topoDoLivro = livro.getBoundingClientRect().top + window.scrollY;
      const nova = linhasDaJanela(altura, topoDoLivro);
      if (nova === linhasRef.current) return;
      // Ao mudar o número de linhas, a página segue a primeira nota que estava visível.
      const atual = folhasRef.current[primeiraRef.current] ?? [];
      const primeiraNota = atual.find((linha) => linha.tipo === 'nota');
      // Na primeira medição (antes === null) vale a página pedida na URL.
      ancoraRef.current = antes && primeiraNota?.tipo === 'nota' ? primeiraNota.nota.id : null;
      setLinhas(nova);
    };
    calcularRef.current = calcular;
    let quadro = 0;
    const agendar = () => {
      window.cancelAnimationFrame(quadro);
      quadro = window.requestAnimationFrame(calcular);
    };
    agendar();
    void document.fonts?.ready.then(agendar);
    window.addEventListener('resize', agendar);
    window.addEventListener('orientationchange', agendar);
    return () => {
      window.cancelAnimationFrame(quadro);
      window.removeEventListener('resize', agendar);
      window.removeEventListener('orientationchange', agendar);
    };
  }, [corpoEl]);

  const folhas = useMemo(() => paginarLinhas(montarLinhas(notas), linhas), [notas, linhas]);
  const total = folhas.length;
  const passo = duasPaginas ? 2 : 1;
  const primeira = primeiraVisivel(pagina, total, duasPaginas);
  const ultimaVisivel = duasPaginas && primeira + 1 < total ? primeira + 1 : primeira;
  folhasRef.current = folhas;
  primeiraRef.current = primeira;

  // Depois de mudar o número de linhas, a página que contém a nota de antes passa a ser a visível.
  useEffect(() => {
    const ancora = ancoraRef.current;
    if (!ancora) return;
    ancoraRef.current = null;
    const indice = folhas.findIndex((folha) => folha.some((linha) => linha.tipo === 'nota' && linha.nota.id === ancora));
    if (indice >= 0 && indice !== primeira) onMudarPagina(primeiraVisivel(indice, folhas.length, duasPaginas));
    // Só quando a divisão muda: o efeito olha a âncora guardada pelo cálculo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folhas]);

  // Fim da virada: se a janela mudou durante ela, o cálculo roda agora.
  useEffect(() => {
    if (!virada) calcularRef.current();
  }, [virada]);

  function conteudo(indice: number): ReactNode {
    return <FolhaLista linhas={folhas[indice] ?? []} altura={linhas} numero={indice + 1} total={notas.length} onAbrirNota={onAbrirNota} titulo={titulo} />;
  }

  function irPara(alvo: number) {
    const novaPrimeira = primeiraVisivel(alvo, total, duasPaginas);
    if (novaPrimeira === primeira || total === 0) return;
    const avancar = novaPrimeira > primeira;
    const reduzir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Duas páginas: a folha gira em torno da lombada. Uma página: a folha só entra com caderno-virar.
    if (duasPaginas && !reduzir) {
      setVirada({
        chave: Date.now(),
        lado: avancar ? 'direita' : 'esquerda',
        sentido: avancar ? 1 : -1,
        frente: avancar ? conteudo(primeira + 1) : conteudo(primeira),
        verso: avancar ? conteudo(novaPrimeira) : conteudo(novaPrimeira + 1),
      });
    }
    onMudarPagina(novaPrimeira);
  }

  // Fim da virada (ou tempo de segurança, se a animação não rodar).
  useEffect(() => {
    if (!virada) return;
    // Tempo de segurança: a animação termina antes; se ela não rodar, a virada some mesmo assim.
    const tempo = window.setTimeout(() => setVirada(null), DURACAO_VIRADA_MS + 200);
    return () => window.clearTimeout(tempo);
  }, [virada]);

  // Setas ← → do teclado, fora de campos de texto e com a folha da lista visível.
  useEffect(() => {
    if (folhaAberta) return;
    function aoTeclar(evento: globalThis.KeyboardEvent) {
      const alvo = evento.target as HTMLElement | null;
      if (alvo && (alvo.tagName === 'INPUT' || alvo.tagName === 'TEXTAREA' || alvo.isContentEditable)) return;
      if (document.querySelector('dialog[open]')) return;
      if (evento.key === 'ArrowRight') irPara(primeira + passo);
      if (evento.key === 'ArrowLeft') irPara(primeira - passo);
    }
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  });

  function comecarToque(evento: PointerEvent<HTMLDivElement>) {
    toque.current = { x: evento.clientX, y: evento.clientY };
  }

  function terminarToque(evento: PointerEvent<HTMLDivElement>) {
    const inicio = toque.current;
    toque.current = null;
    if (!inicio || folhaAberta || evento.pointerType === 'mouse') return;
    const dx = evento.clientX - inicio.x;
    const dy = evento.clientY - inicio.y;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) irPara(primeira + (dx < 0 ? passo : -passo));
  }

  const textoPaginas =
    total === 0
      ? 'Sem notas'
      : duasPaginas && ultimaVisivel > primeira
        ? `Páginas ${primeira + 1} e ${ultimaVisivel + 1} de ${total}`
        : `Página ${primeira + 1} de ${total}`;

  const controles = (
    <nav className="diario-controles" aria-label="Páginas da lista de notas">
      <button
        type="button"
        className="diario-controles__seta"
        aria-label={duasPaginas ? 'Páginas anteriores' : 'Página anterior'}
        disabled={primeira <= 0}
        onClick={() => irPara(primeira - passo)}
      >
        ←
      </button>
      <p className="diario-controles__texto" aria-live="polite">
        {textoPaginas}
      </p>
      <button
        type="button"
        className="diario-controles__seta"
        aria-label={duasPaginas ? 'Próximas páginas' : 'Próxima página'}
        disabled={ultimaVisivel >= total - 1}
        onClick={() => irPara(primeira + passo)}
      >
        →
      </button>
    </nav>
  );

  const vazia = total === 0;
  const lado = (nome: 'esquerda' | 'direita') => (virada?.lado === nome ? <Virada virada={virada} onFim={() => setVirada(null)} /> : null);

  return (
    <div className="diario-lista-tela" onPointerDown={comecarToque} onPointerUp={terminarToque} onPointerCancel={() => (toque.current = null)}>
      <Caderno
        ocultarNoCelular={folhaAberta ? 'esquerda' : 'direita'}
        abas={controles}
        paginaEsquerda={
          <>
            <div key={`esq-${primeira}`} className="diario-lista__lado caderno-virar">
              <FolhaLista
                linhas={vazia ? [] : (folhas[primeira] ?? [])}
                altura={linhas}
                numero={vazia ? null : primeira + 1}
                total={notas.length}
                medida={setCorpoEl}
                onAbrirNota={onAbrirNota}
                vazia={vazia}
                titulo={titulo}
              />
            </div>
            {lado('esquerda')}
          </>
        }
        paginaDireita={
          folhaAberta ?? (
            <>
              {duasPaginas && !vazia && primeira + 1 < total ? (
                <div key={`dir-${primeira}`} className="diario-lista__lado caderno-virar">
                  <FolhaLista linhas={folhas[primeira + 1]} altura={linhas} numero={primeira + 2} total={notas.length} onAbrirNota={onAbrirNota} titulo={titulo} />
                </div>
              ) : (
                duasPaginas && <FolhaVazia />
              )}
              {lado('direita')}
            </>
          )
        }
      />
    </div>
  );
}

interface FolhaListaProps {
  linhas: LinhaLista[];
  /** Linhas que cabem nesta folha: a altura do corpo é exatamente isso (sem medir o conteúdo). */
  altura: number;
  /** Número da folha (1 é a primeira; null na lista vazia). */
  numero: number | null;
  total?: number;
  vazia?: boolean;
  medida?: (elemento: HTMLDivElement | null) => void;
  onAbrirNota: (id: string) => void;
  titulo?: 'h1' | 'h2';
}

/** Uma folha da lista: cabeçalho de duas linhas, linhas da lista e número da página no pé. */
function FolhaLista({ linhas, altura, numero, total = 0, vazia = false, medida, onAbrirNota, titulo: nivel = 'h2' }: FolhaListaProps) {
  const Titulo = nivel;
  // Só a primeira folha tem o título e a quantidade; as outras continuam a lista na mesma altura.
  const titulo = numero === 1 || numero === null;
  return (
    <div className="diario-folha diario-folha--lista">
      <header className="diario-lista__cabecalho">
        {titulo ? (
          <>
            <Titulo className="diario-lista__titulo">Notas</Titulo>
            <p className="diario-lista__quantidade">{total === 0 ? 'Nenhuma nota' : total === 1 ? '1 nota' : `${total} notas`}</p>
          </>
        ) : (
          <p className="diario-lista__continua">Notas (continuação)</p>
        )}
      </header>
      <div ref={medida} className="diario-lista__corpo" style={{ height: `${altura * PASSO_PAUTA}px` }}>
        {vazia ? (
          <p className="diario-lista__vazio">Nenhuma nota ainda. Escreva a primeira pelo botão Nota, na página do dia.</p>
        ) : (
          <ul className="diario-lista__linhas">
            {linhas.map((linha, i) =>
              linha.tipo === 'mes' ? (
                <li key={`mes-${linha.chave}-${i}`} className="diario-lista__mes">
                  {linha.rotulo}
                </li>
              ) : (
                <li key={linha.nota.id}>
                  <button type="button" className="diario-lista__linha" onClick={() => onAbrirNota(linha.nota.id)}>
                    <span className="diario-lista__data">{dataCurta(dataDaChave(linha.nota.chave))}</span>
                    <span className="diario-lista__titulo-nota">{linha.nota.titulo}</span>
                    <span className="diario-lista__trecho">{linha.nota.trecho}</span>
                  </button>
                </li>
              ),
            )}
          </ul>
        )}
      </div>
      <p className="diario-folha__numero">{numero ?? ''}</p>
    </div>
  );
}

/** Folha em branco da página direita quando a lista acaba numa página ímpar. */
function FolhaVazia() {
  return <div className="diario-folha diario-folha--lista diario-folha--vazia" aria-hidden="true" />;
}

interface ViradaProps {
  virada: ViradaLista;
  onFim: () => void;
}

/** Folha que gira em torno da lombada: frente é a página que sai, verso é a que entra. */
function Virada({ virada, onFim }: ViradaProps) {
  return (
    <div className={`diario-virada diario-virada--${virada.lado}`} aria-hidden="true" inert>
      <div
        key={virada.chave}
        className={`diario-virada__folha diario-virada__folha--${virada.sentido > 0 ? 'avancar' : 'voltar'}`}
        onAnimationEnd={(evento) => {
          if (evento.target === evento.currentTarget) onFim();
        }}
      >
        <div className="diario-virada__face">{virada.frente}</div>
        <div className="diario-virada__face diario-virada__face--verso">{virada.verso}</div>
      </div>
    </div>
  );
}

