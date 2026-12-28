import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import type { AdesivoSolto, RegiaoAdesivo } from '../../../api/types';
import type { ResultadoAdesivosSoltos } from '../../../features/caderno/dados/useAdesivosSoltos';
import { regiaoSobPonto, regioesNaTela, fracaoNaCaixa } from '../../../features/caderno/soltos/lugar';
import { descreverAdesivo, passoTeclado, prender } from '../../../features/caderno/soltos/regras';
import { Adesivo } from '../adesivos/Adesivo';
import './soltos.css';

export interface CamadasSoltosProps {
  soltos: ResultadoAdesivosSoltos;
}

interface Previa {
  id: number;
  x: number;
  y: number;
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

/**
 * Adesivos soltos da página. Cada adesivo é desenhado DENTRO do bloco de sua região (cabeçalho, horas,
 * post-its, coluna do dia...), por um portal. Assim ele rola com o bloco, e a ordem de empilhamento fica:
 * fundo do bloco, depois adesivo (z -1 dentro do bloco, que é isolado), depois texto e cartões.
 * Fora do modo nada intercepta toques. No modo, só uma área transparente de 44 px sobre o adesivo recebe o arraste.
 */
export function CamadasSoltos({ soltos }: CamadasSoltosProps) {
  const [regioes, setRegioes] = useState<Map<string, HTMLElement>>(() => new Map());
  // Depois de cada desenho, confere quais blocos existem agora (a página muda com a visão e a rolagem).
  useLayoutEffect(() => {
    const nova = regioesDaPagina();
    setRegioes((atual) => (mesmasRegioes(atual, nova) ? atual : nova));
  });

  const itens = soltos.itens ?? [];
  return (
    <>
      {Array.from(regioes.entries()).map(([nome, elemento]) => {
        const deste = itens.filter((item) => item.regiao === nome).sort((a, b) => a.ordem - b.ordem || a.id - b.id);
        if (deste.length === 0) return null;
        return createPortal(<Camada nome={nome} itens={deste} soltos={soltos} regioes={regioes} />, elemento, `soltos-${nome}`);
      })}
    </>
  );
}

interface CamadaProps {
  nome: string;
  itens: AdesivoSolto[];
  soltos: ResultadoAdesivosSoltos;
  regioes: Map<string, HTMLElement>;
}

function Camada({ nome, itens, soltos, regioes }: CamadaProps) {
  const { modo, selecionado } = soltos;
  const arrasto = useRef<{ id: number; ponteiro: number } | null>(null);
  const [previa, setPrevia] = useState<Previa | null>(null);

  /** Fração do ponteiro dentro da região em que o adesivo está (pode sair de 0 a 1 durante o arraste). */
  function fracaoDoPonteiro(evento: PointerEvent<HTMLElement>): { x: number; y: number } | null {
    const el = regioes.get(nome);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    return fracaoNaCaixa({ esquerda: r.left, topo: r.top, direita: r.right, base: r.bottom }, evento.clientX, evento.clientY);
  }

  function comecarArrasto(evento: PointerEvent<HTMLSpanElement>, item: AdesivoSolto) {
    evento.stopPropagation();
    soltos.selecionar(item.id);
    evento.currentTarget.setPointerCapture(evento.pointerId);
    arrasto.current = { id: item.id, ponteiro: evento.pointerId };
    setPrevia({ id: item.id, x: item.x, y: item.y });
  }

  function arrastar(evento: PointerEvent<HTMLSpanElement>) {
    const atual = arrasto.current;
    if (!atual || atual.ponteiro !== evento.pointerId) return;
    const ponto = fracaoDoPonteiro(evento);
    if (ponto) setPrevia({ id: atual.id, x: prender(ponto.x), y: prender(ponto.y) });
  }

  /** Solto: se o ponteiro está sobre outro bloco, o adesivo passa a ser dele; senão fica onde está. */
  function soltarArrasto(evento: PointerEvent<HTMLSpanElement>, item: AdesivoSolto) {
    const atual = arrasto.current;
    if (!atual || atual.ponteiro !== evento.pointerId) return;
    arrasto.current = null;
    const final = previa?.id === item.id ? previa : null;
    setPrevia(null);
    const destino = regiaoSobPonto(regioesNaTela(), evento.clientX, evento.clientY);
    if (destino && destino.nome !== item.regiao && destino.nome !== '') {
      const f = fracaoNaCaixa(destino.caixa, evento.clientX, evento.clientY);
      soltos.mover(item.id, f.x, f.y, destino.nome as RegiaoAdesivo);
      return;
    }
    if (final && (final.x !== item.x || final.y !== item.y)) soltos.mover(item.id, final.x, final.y);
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
    const passo = passoTeclado(evento.shiftKey);
    const base = previa?.id === item.id ? previa : item;
    setPrevia({ id: item.id, x: prender(base.x + delta[0] * passo), y: prender(base.y + delta[1] * passo) });
  }

  /** Ao soltar a seta, grava a posição final (um pedido por movimento, não um por tecla). */
  function soltarTecla(evento: KeyboardEvent<HTMLSpanElement>, item: AdesivoSolto) {
    if (!evento.key.startsWith('Arrow') || previa?.id !== item.id) return;
    const final = previa;
    setPrevia(null);
    if (final.x !== item.x || final.y !== item.y) soltos.mover(item.id, final.x, final.y);
  }

  return (
    <span className={`soltos${modo ? ' soltos--modo' : ''}`} data-soltos-camada={nome}>
      {itens.map((item) => {
        const vivo = previa?.id === item.id ? previa : item;
        // Sem z-index no item (ele criaria contexto e subiria o adesivo acima do texto): a ordem é a da lista.
        const estiloItem = { left: `${vivo.x * 100}%`, top: `${vivo.y * 100}%` } as CSSProperties;
        const estiloVisual = { transform: `translate(-50%, -50%) rotate(${item.giro}deg)` } as CSSProperties;
        return (
          <span key={item.id} className="soltos__item" style={estiloItem}>
            <span
              className={`soltos__visual${modo && selecionado === item.id ? ' soltos__visual--selecionado' : ''}`}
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
                aria-label={descreverAdesivo({ ...item, x: vivo.x, y: vivo.y })}
                aria-pressed={selecionado === item.id}
                onClick={(evento) => evento.stopPropagation()}
                onPointerDown={(evento) => comecarArrasto(evento, item)}
                onPointerMove={arrastar}
                onPointerUp={(evento) => soltarArrasto(evento, item)}
                onPointerCancel={() => {
                  arrasto.current = null;
                  setPrevia(null);
                }}
                onFocus={() => soltos.selecionar(item.id)}
                onKeyDown={(evento) => teclar(evento, item)}
                onKeyUp={(evento) => soltarTecla(evento, item)}
              />
            )}
          </span>
        );
      })}
    </span>
  );
}
