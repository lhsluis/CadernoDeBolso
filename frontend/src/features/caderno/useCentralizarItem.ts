// Ao clicar num resultado da busca, leva o caderno ao dia e centraliza a atividade na tela.
// Espera os dados do dia chegarem antes de rolar; no computador rola o contêiner, no celular rola a janela.
import { useEffect, useRef, useState } from 'react';

/** Resultado escolhido na busca: id do item no dia (como em ItemDia.id), dia e título para o anúncio. */
export interface AlvoBusca {
  id: string;
  dia: string;
  titulo: string;
}

/** Tempo do destaque visível. Depois disso ele some sozinho. */
export const DURACAO_DESTAQUE_MS = 2500;

/** Barras que podem cobrir o topo ou a base da janela no celular. */
const SELETOR_BARRAS = '.caderno-topo, .abas, .visoes';

function ehRolavel(el: HTMLElement): boolean {
  const eixo = getComputedStyle(el).overflowY;
  return (eixo === 'auto' || eixo === 'scroll') && el.scrollHeight > el.clientHeight;
}

/** Contêiner com rolagem interna mais próximo do item, ou null quando quem rola é a janela. */
function rolavelMaisProximo(el: HTMLElement): HTMLElement | null {
  let atual = el.parentElement;
  while (atual && atual !== document.body && atual !== document.documentElement) {
    if (ehRolavel(atual)) return atual;
    atual = atual.parentElement;
  }
  return null;
}

/** Faixa da janela que sobra para o conteúdo, descontando barra grudada no topo e barra fixa embaixo. */
export function faixaVisivelDaJanela(): { topo: number; fim: number } {
  let topo = 0;
  let fim = window.innerHeight;
  for (const barra of Array.from(document.querySelectorAll<HTMLElement>(SELETOR_BARRAS))) {
    const posicao = getComputedStyle(barra).position;
    if (posicao !== 'fixed' && posicao !== 'sticky') continue;
    const r = barra.getBoundingClientRect();
    if (r.height === 0) continue;
    if (r.top > window.innerHeight / 2) {
      fim = Math.min(fim, r.top);
    } else if (r.top <= 1 && r.bottom > 0) {
      topo = Math.max(topo, r.bottom);
    }
  }
  return { topo, fim: Math.max(topo, fim) };
}

/**
 * Distância do topo do item até o topo de `ate` (ou do documento, se ate é null), pelo offsetTop (layout).
 * Não usa getBoundingClientRect: a animação de virada de página põe transform e distorce a medida.
 * Devolve null se a cadeia de offsets não passa por `ate`.
 */
function distanciaDoTopo(el: HTMLElement, ate: HTMLElement | null): number | null {
  let y = 0;
  let atual: HTMLElement | null = el;
  while (atual && atual !== ate) {
    y += atual.offsetTop;
    atual = atual.offsetParent as HTMLElement | null;
  }
  return atual === ate ? y : null;
}

/** Rola para que o centro do item fique no centro da área visível. */
export function centralizarNaTela(el: HTMLElement, suave: boolean): void {
  const comportamento: ScrollBehavior = suave ? 'smooth' : 'auto';

  const interno = rolavelMaisProximo(el);
  if (interno) {
    const topoItem = distanciaDoTopo(el, interno);
    if (topoItem !== null) {
      // Área visível do contêiner: ele mesmo, sem a parte coberta pelas barras da janela.
      const area = interno.getBoundingClientRect();
      const barras = faixaVisivelDaJanela();
      const visTopo = Math.max(area.top, barras.topo);
      const visFim = Math.min(area.bottom, barras.fim);
      const centroVisivel = visFim > visTopo ? (visTopo + visFim) / 2 - area.top : interno.clientHeight / 2;
      const alvo = topoItem + el.offsetHeight / 2 - centroVisivel;
      interno.scrollTo({ top: alvo, behavior: comportamento });
      // No começo ou no fim do dia o contêiner não chega ao centro. Se o item ficar atrás de uma barra da janela
      // (no celular, a barra de visões), a janela rola só o que falta para ele aparecer inteiro.
      const finalInterno = Math.min(Math.max(alvo, 0), interno.scrollHeight - interno.clientHeight);
      const itemTopo = area.top + topoItem - finalInterno;
      const itemFim = itemTopo + el.offsetHeight;
      const ajuste = itemFim > barras.fim ? itemFim - barras.fim : itemTopo < barras.topo ? itemTopo - barras.topo : 0;
      if (ajuste !== 0) window.scrollBy({ top: ajuste, behavior: comportamento });
      return;
    }
  }

  const topoItem = distanciaDoTopo(el, null);
  if (topoItem === null) return;
  const { topo, fim } = faixaVisivelDaJanela();
  const alvo = topoItem + el.offsetHeight / 2 - (topo + fim) / 2;
  window.scrollTo({ top: alvo, behavior: comportamento });
}

export interface OpcoesCentralizar {
  alvo: AlvoBusca | null;
  /** Verdadeiro quando o dia já está lido e na tela (sem carregamento pendente). */
  pronto: boolean;
  /** Dia mostrado agora e visão atual: se mudarem, o alvo deixa de valer. */
  dataAtual: string;
  visaoDia: boolean;
  /** Chamado quando o alvo foi usado ou não existe mais no dia; a página zera o alvo. */
  onConcluido: () => void;
}

/** Tempo máximo esperando as animações da página (a virada de página) antes de medir. */
const LIMITE_ESPERA_ANIMACOES_MS = 800;

/** Espera as animações em andamento (a virada de página muda a geometria); não espera mais que o limite. */
async function esperarAnimacoes(): Promise<void> {
  const emAndamento = document.getAnimations().map((animacao) => animacao.finished.catch(() => undefined));
  if (emAndamento.length === 0) return;
  await Promise.race([
    Promise.allSettled(emAndamento),
    new Promise((resolve) => window.setTimeout(resolve, LIMITE_ESPERA_ANIMACOES_MS)),
  ]);
}

/** Centraliza e destaca o item do alvo. Devolve o texto para leitor de tela (anúncio). */
export function useCentralizarItem({ alvo, pronto, dataAtual, visaoDia, onConcluido }: OpcoesCentralizar): string {
  const [anuncio, setAnuncio] = useState('');
  const timerDestaque = useRef<number | null>(null);

  useEffect(() => {
    // Sem alvo, ou ainda sem o dia pronto: espera. A URL pode demorar um instante a acompanhar o clique,
    // por isso um dia diferente aqui não descarta o alvo; só ele sair da tela (ou ser usado) o encerra.
    if (!alvo || !pronto || !visaoDia || alvo.dia !== dataAtual) return;

    const { id, titulo } = alvo;
    onConcluido();
    if (!document.querySelector(`[data-item-id="${CSS.escape(id)}"]`)) {
      setAnuncio('Atividade não encontrada neste dia.');
      return;
    }

    void (async () => {
      await esperarAnimacoes();
      const el = document.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(id)}"]`);
      if (!el) return;

      const reduzir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      centralizarNaTela(el, !reduzir);
      el.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });

      el.classList.add('item-destaque');
      if (timerDestaque.current !== null) window.clearTimeout(timerDestaque.current);
      timerDestaque.current = window.setTimeout(() => {
        el.classList.remove('item-destaque');
        timerDestaque.current = null;
      }, DURACAO_DESTAQUE_MS);

      setAnuncio(`Atividade encontrada: ${titulo}`);
    })();
  }, [alvo, pronto, dataAtual, visaoDia, onConcluido]);

  useEffect(() => () => {
    if (timerDestaque.current !== null) window.clearTimeout(timerDestaque.current);
  }, []);

  return anuncio;
}
