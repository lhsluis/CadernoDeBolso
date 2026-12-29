import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import type { AdesivoSolto, RegiaoAdesivo } from '../../../api/types';
import type { ResultadoAdesivosSoltos } from '../../../features/caderno/dados/useAdesivosSoltos';
import { andarNaTela, destinoDoSolto, regioesNaTela, velocidadeDeRolagem } from '../../../features/caderno/soltos/lugar';
import { descreverAdesivo, passoTeclado, type Ponto } from '../../../features/caderno/soltos/regras';
import { Adesivo } from '../adesivos/Adesivo';
import './soltos.css';

export interface CamadasSoltosProps {
  soltos: ResultadoAdesivosSoltos;
}

/** Adesivo em arraste (ou andando com a seta): centro em pixels da tela. */
interface Previa {
  id: number;
  x: number;
  y: number;
}

/** Arraste com o ponteiro: a alça que foi pega, o deslocamento até o centro e se o ponteiro já saiu do lugar. */
interface Arrasto {
  id: number;
  ponteiro: number;
  deslocX: number;
  deslocY: number;
  /** Ponto onde o ponteiro foi pressionado: só conta como arraste depois de sair dele (3 px). */
  inicioX: number;
  inicioY: number;
  moveu: boolean;
}

/** Regiões da página (elementos com data-soltos-regiao) desta tela, por nome. */
function regioesDaPagina(): Map<string, HTMLElement> {
  const mapa = new Map<string, HTMLElement>();
  for (const el of document.querySelectorAll<HTMLElement>('.caderno-real [data-soltos-regiao]')) {
    if (el.dataset.soltosRegiao) mapa.set(el.dataset.soltosRegiao, el);
  }
  return mapa;
}

function mesmasRegioes(a: Map<string, HTMLElement>, b: Map<string, HTMLElement>): boolean {
  if (a.size !== b.size) return false;
  for (const [nome, el] of a) if (b.get(nome) !== el) return false;
  return true;
}

/** Centro, em pixels da tela, de um adesivo na região dele (null se a região não está desenhada). */
function posicaoNaTela(item: AdesivoSolto): Ponto | null {
  const regiao = regioesNaTela().find((r) => r.nome === item.regiao);
  if (!regiao) return null;
  const { esquerda, topo, direita, base } = regiao.caixa;
  return { x: esquerda + (direita - esquerda) * item.x, y: topo + (base - topo) * item.y };
}

/** Base da barra fixa do modo (no celular), para não rolar a página por baixo dela. */
function topoUtil(): number {
  const barra = document.querySelector<HTMLElement>('.soltos-barra');
  return barra ? barra.getBoundingClientRect().bottom : 0;
}

/**
 * Adesivos soltos da página. Cada adesivo é desenhado DENTRO do bloco de sua região (cabeçalho, horas,
 * post-its, coluna do dia, página direita...), por um portal. Assim ele rola com o bloco, e a ordem de
 * empilhamento fica: fundo do bloco, adesivo (z -1 dentro do bloco, que é isolado), depois texto e cartões.
 * Fora do modo nada intercepta toques. No modo, só uma área transparente de 44 px sobre o adesivo recebe o arraste.
 *
 * Durante o arraste (ponteiro ou seta), o adesivo aparece num portal no corpo da página, em posição fixa: passa
 * por cima das duas páginas e não é cortado por áreas com rolagem. Ao soltar, ele cai na região sob o ponto
 * (ou na mais próxima, presa nas bordas dela). No celular, perto da borda da tela a página rola devagar.
 */
export function CamadasSoltos({ soltos }: CamadasSoltosProps) {
  const [regioes, setRegioes] = useState<Map<string, HTMLElement>>(() => new Map());
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [emArrasto, setEmArrasto] = useState(false);
  const arrasto = useRef<Arrasto | null>(null);
  const ultimoY = useRef<number | null>(null);
  // Depois de cada desenho, confere quais blocos existem agora (a página muda com a visão e a rolagem).
  useLayoutEffect(() => {
    const nova = regioesDaPagina();
    setRegioes((atual) => (mesmasRegioes(atual, nova) ? atual : nova));
  });

  // Celular: enquanto o ponteiro estiver perto da borda, a página rola devagar.
  useEffect(() => {
    if (!emArrasto || window.innerWidth >= 1024) return undefined;
    let quadro = 0;
    const passo = () => {
      if (ultimoY.current !== null) {
        const velocidade = velocidadeDeRolagem(ultimoY.current, topoUtil(), window.innerHeight);
        if (velocidade !== 0) window.scrollBy(0, velocidade);
      }
      quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [emArrasto]);

  const itens = soltos.itens ?? [];
  const { modo, selecionado } = soltos;

  function comecarArrasto(evento: PointerEvent<HTMLSpanElement>, item: AdesivoSolto) {
    evento.stopPropagation();
    soltos.selecionar(item.id);
    const alca = evento.currentTarget;
    alca.setPointerCapture(evento.pointerId);
    // A alça fica no centro do adesivo: o deslocamento guarda onde o dedo ou o mouse pegou.
    const r = alca.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    arrasto.current = { id: item.id, ponteiro: evento.pointerId, deslocX: evento.clientX - cx, deslocY: evento.clientY - cy, inicioX: evento.clientX, inicioY: evento.clientY, moveu: false };
    ultimoY.current = evento.clientY;
    setEmArrasto(true);
    setPrevia({ id: item.id, x: cx, y: cy });
  }

  function arrastar(evento: PointerEvent<HTMLSpanElement>) {
    const atual = arrasto.current;
    if (!atual || atual.ponteiro !== evento.pointerId) return;
    if (!atual.moveu && Math.hypot(evento.clientX - atual.inicioX, evento.clientY - atual.inicioY) > 3) atual.moveu = true;
    ultimoY.current = evento.clientY;
    setPrevia({ id: atual.id, x: evento.clientX - atual.deslocX, y: evento.clientY - atual.deslocY });
  }

  /** Solto: cai na região sob o ponto (ou na mais próxima). Sem movimento, não muda nada. */
  function soltarArrasto(evento: PointerEvent<HTMLSpanElement>, item: AdesivoSolto) {
    const atual = arrasto.current;
    if (!atual || atual.ponteiro !== evento.pointerId) return;
    arrasto.current = null;
    ultimoY.current = null;
    setEmArrasto(false);
    setPrevia(null);
    if (!atual.moveu) return;
    const destino = destinoDoSolto(regioesNaTela(), evento.clientX - atual.deslocX, evento.clientY - atual.deslocY);
    if (!destino) return;
    gravarDestino(item, destino.x, destino.y, destino.regiao);
  }

  function cancelarArrasto() {
    arrasto.current = null;
    ultimoY.current = null;
    setEmArrasto(false);
    setPrevia(null);
  }

  /** Grava a posição só se mudou (a região muda junto quando for outra). */
  function gravarDestino(item: AdesivoSolto, x: number, y: number, regiao: string) {
    const mudouRegiao = regiao !== item.regiao;
    const mudouPosicao = Math.abs(x - item.x) >= 0.0005 || Math.abs(y - item.y) >= 0.0005;
    if (!mudouRegiao && !mudouPosicao) return;
    if (mudouRegiao) soltos.mover(item.id, x, y, regiao as RegiaoAdesivo);
    else soltos.mover(item.id, x, y);
  }

  function teclar(evento: KeyboardEvent<HTMLSpanElement>, item: AdesivoSolto) {
    evento.stopPropagation();
    if (evento.key === 'Tab') {
      // Tab anda entre os adesivos (em volta), não pelos botões da página.
      const todas = Array.from(document.querySelectorAll<HTMLElement>('.soltos--modo .soltos__alca'));
      const indice = todas.indexOf(evento.currentTarget);
      const proximo = todas[(indice + (evento.shiftKey ? -1 : 1) + todas.length) % todas.length];
      evento.preventDefault();
      proximo?.focus();
      return;
    }
    if (evento.key === 'Delete' || evento.key === 'Backspace') {
      evento.preventDefault();
      soltos.remover(item.id);
      return;
    }
    if (evento.key === 'Escape') {
      soltos.setModo(false);
      return;
    }
    const direcao: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const delta = direcao[evento.key];
    if (!delta) return;
    evento.preventDefault();
    const base = previa?.id === item.id ? previa : posicaoNaTela(item);
    if (!base) return;
    // Um pedido por movimento: a posição só é gravada ao soltar a seta.
    const novo = andarNaTela(regioesNaTela(), base, delta[0], delta[1], passoTeclado(evento.shiftKey));
    setPrevia({ id: item.id, x: novo.x, y: novo.y });
  }

  /** Ao soltar a seta, grava a posição final (na região sob o ponto, como no arraste). */
  function soltarTecla(evento: KeyboardEvent<HTMLSpanElement>, item: AdesivoSolto) {
    if (!evento.key.startsWith('Arrow') || previa?.id !== item.id) return;
    const final = previa;
    setPrevia(null);
    const destino = destinoDoSolto(regioesNaTela(), final.x, final.y);
    if (destino) gravarDestino(item, destino.x, destino.y, destino.regiao);
  }

  const itemEmArrasto = previa ? itens.find((item) => item.id === previa.id) : undefined;

  return (
    <>
      {Array.from(regioes.entries()).map(([nome, elemento]) => {
        const deste = itens.filter((item) => item.regiao === nome).sort((a, b) => a.ordem - b.ordem || a.id - b.id);
        if (deste.length === 0) return null;
        return createPortal(
          <Camada
            nome={nome}
            itens={deste}
            modo={modo}
            selecionado={selecionado}
            emArrasto={previa?.id}
            onComecarArrasto={comecarArrasto}
            onArrastar={arrastar}
            onSoltarArrasto={soltarArrasto}
            onCancelarArrasto={cancelarArrasto}
            onTeclar={teclar}
            onSoltarTecla={soltarTecla}
            onSelecionar={soltos.selecionar}
          />,
          elemento,
          `soltos-${nome}`,
        );
      })}
      {itemEmArrasto && previa &&
        createPortal(
          <span className="soltos soltos--modo soltos--arrasto" aria-hidden="true">
            <span className="soltos__item" style={{ left: `${previa.x}px`, top: `${previa.y}px` } as CSSProperties}>
              <span
                className={`soltos__visual${selecionado === itemEmArrasto.id ? ' soltos__visual--selecionado' : ''}`}
                style={{ transform: `translate(-50%, -50%) rotate(${itemEmArrasto.giro}deg)` } as CSSProperties}
              >
                <Adesivo emoji={itemEmArrasto.emoji} chave={itemEmArrasto.id} tamanho={itemEmArrasto.tamanho} className="soltos__emoji" />
              </span>
            </span>
          </span>,
          document.body,
        )}
    </>
  );
}

interface CamadaProps {
  nome: string;
  itens: AdesivoSolto[];
  modo: boolean;
  selecionado: number | null;
  /** Adesivo que está sendo arrastado (ou andado com a seta): o desenho original fica invisível. */
  emArrasto: number | undefined;
  onComecarArrasto: (evento: PointerEvent<HTMLSpanElement>, item: AdesivoSolto) => void;
  onArrastar: (evento: PointerEvent<HTMLSpanElement>) => void;
  onSoltarArrasto: (evento: PointerEvent<HTMLSpanElement>, item: AdesivoSolto) => void;
  onCancelarArrasto: () => void;
  onTeclar: (evento: KeyboardEvent<HTMLSpanElement>, item: AdesivoSolto) => void;
  onSoltarTecla: (evento: KeyboardEvent<HTMLSpanElement>, item: AdesivoSolto) => void;
  onSelecionar: (id: number) => void;
}

function Camada({
  nome,
  itens,
  modo,
  selecionado,
  emArrasto,
  onComecarArrasto,
  onArrastar,
  onSoltarArrasto,
  onCancelarArrasto,
  onTeclar,
  onSoltarTecla,
  onSelecionar,
}: CamadaProps) {
  return (
    <span className={`soltos${modo ? ' soltos--modo' : ''}`} data-soltos-camada={nome}>
      {itens.map((item) => {
        // Sem z-index no item (ele criaria contexto e subiria o adesivo acima do texto): a ordem é a da lista.
        const estiloItem = { left: `${item.x * 100}%`, top: `${item.y * 100}%` } as CSSProperties;
        const estiloVisual = { transform: `translate(-50%, -50%) rotate(${item.giro}deg)` } as CSSProperties;
        const oculto = emArrasto === item.id;
        return (
          <span key={item.id} className="soltos__item" style={estiloItem}>
            <span
              className={`soltos__visual${modo && selecionado === item.id ? ' soltos__visual--selecionado' : ''}${oculto ? ' soltos__visual--oculto' : ''}`}
              style={estiloVisual}
              aria-hidden="true"
            >
              <Adesivo emoji={item.emoji} chave={item.id} tamanho={item.tamanho} className="soltos__emoji" />
            </span>
            {modo && (
              <span
                role="button"
                tabIndex={0}
                className={`soltos__alca${selecionado === item.id ? ' soltos__alca--selecionado' : ''}`}
                aria-label={descreverAdesivo(item)}
                aria-pressed={selecionado === item.id}
                onClick={(evento) => evento.stopPropagation()}
                onPointerDown={(evento) => onComecarArrasto(evento, item)}
                onPointerMove={onArrastar}
                onPointerUp={(evento) => onSoltarArrasto(evento, item)}
                onPointerCancel={onCancelarArrasto}
                onFocus={() => onSelecionar(item.id)}
                onKeyDown={(evento) => onTeclar(evento, item)}
                onKeyUp={(evento) => onSoltarTecla(evento, item)}
              />
            )}
          </span>
        );
      })}
    </span>
  );
}
