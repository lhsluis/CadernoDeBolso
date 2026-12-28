// Onde o adesivo cai: região sob o ponto (pura) e lugar livre sem texto (pura + leitura do DOM).
// Regiões são elementos da página com data-soltos-regiao (cabeçalho, horas, post-its, coluna do dia...).
import type { AdesivoSolto } from '../../../api/types';
import { prender, type Ponto } from './regras';

export interface Retangulo {
  esquerda: number;
  topo: number;
  direita: number;
  base: number;
}

export interface RegiaoNaTela {
  nome: string;
  caixa: Retangulo;
}

export interface Lugar {
  regiao: string;
  x: number;
  y: number;
}

export function dentro(caixa: Retangulo, px: number, py: number, folga = 0): boolean {
  return px >= caixa.esquerda - folga && px <= caixa.direita + folga && py >= caixa.topo - folga && py <= caixa.base + folga;
}

function area(caixa: Retangulo): number {
  return Math.max(0, caixa.direita - caixa.esquerda) * Math.max(0, caixa.base - caixa.topo);
}

/** Região menor que contém o ponto (a mais específica). Nenhuma: null. */
export function regiaoSobPonto(regioes: readonly RegiaoNaTela[], px: number, py: number): RegiaoNaTela | null {
  let escolhida: RegiaoNaTela | null = null;
  for (const regiao of regioes) {
    if (!dentro(regiao.caixa, px, py)) continue;
    if (escolhida === null || area(regiao.caixa) < area(escolhida.caixa)) escolhida = regiao;
  }
  return escolhida;
}

/** Fração (0 a 1) do ponto dentro da caixa da região. */
export function fracaoNaCaixa(caixa: Retangulo, px: number, py: number): Ponto {
  const largura = caixa.direita - caixa.esquerda;
  const altura = caixa.base - caixa.topo;
  if (largura <= 0 || altura <= 0) return { x: 0.5, y: 0.5 };
  return { x: prender((px - caixa.esquerda) / largura), y: prender((py - caixa.topo) / altura) };
}

/** Pontos (tela) de uma grade dentro de uma caixa, com margem nas bordas. */
export function pontosDaGrade(caixa: Retangulo, colunas: number, linhas: number, margem = 0.06): Ponto[] {
  const pontos: Ponto[] = [];
  const largura = caixa.direita - caixa.esquerda;
  const altura = caixa.base - caixa.topo;
  for (let l = 0; l < linhas; l += 1) {
    for (let c = 0; c < colunas; c += 1) {
      const fx = margem + ((1 - 2 * margem) * (c + 0.5)) / colunas;
      const fy = margem + ((1 - 2 * margem) * (l + 0.5)) / linhas;
      pontos.push({ x: caixa.esquerda + largura * fx, y: caixa.topo + altura * fy });
    }
  }
  return pontos;
}

/**
 * Escolhe o ponto livre: fora de qualquer texto (com folga), o mais longe dos adesivos já na tela.
 * Se todo ponto cair em texto, o de menos textos por cima. Devolve null só sem candidatos.
 */
export function escolherLugarLivre(
  candidatos: ReadonlyArray<{ regiao: string; tela: Ponto; caixa: Retangulo }>,
  textos: readonly Retangulo[],
  adesivosNaTela: readonly Ponto[],
  folga = 6,
): (Lugar & { tela: Ponto }) | null {
  let melhor: { regiao: string; tela: Ponto; caixa: Retangulo; distancia: number } | null = null;
  let melhorSemTexto = false;
  let menosTextos: { candidato: (typeof candidatos)[number]; quantos: number } | null = null;
  for (const candidato of candidatos) {
    const quantos = textos.filter((t) => dentro(t, candidato.tela.x, candidato.tela.y, folga)).length;
    if (quantos > 0) {
      if (menosTextos === null || quantos < menosTextos.quantos) menosTextos = { candidato, quantos };
      continue;
    }
    const distancia = adesivosNaTela.length === 0
      ? Infinity
      : Math.min(...adesivosNaTela.map((p) => Math.hypot(p.x - candidato.tela.x, p.y - candidato.tela.y)));
    if (!melhorSemTexto || distancia > (melhor?.distancia ?? -1)) {
      melhor = { ...candidato, distancia };
      melhorSemTexto = true;
    }
  }
  const escolhido = melhorSemTexto ? melhor : menosTextos?.candidato ?? null;
  if (!escolhido) return null;
  const fracao = fracaoNaCaixa(escolhido.caixa, escolhido.tela.x, escolhido.tela.y);
  return { regiao: escolhido.regiao, x: fracao.x, y: fracao.y, tela: escolhido.tela };
}

/** Caixa visível de um elemento (parte que está na janela). Vazia: null. */
export function caixaVisivel(elemento: Element): Retangulo | null {
  const r = elemento.getBoundingClientRect();
  const esquerda = Math.max(r.left, 0);
  const topo = Math.max(r.top, 0);
  const direita = Math.min(r.right, window.innerWidth);
  const base = Math.min(r.bottom, window.innerHeight);
  if (direita - esquerda <= 0 || base - topo <= 0 || r.width === 0 || r.height === 0) return null;
  return { esquerda, topo, direita, base };
}

/** Todas as regiões da página, com a caixa completa (para converter ponto em fração). */
export function regioesNaTela(): RegiaoNaTela[] {
  return Array.from(document.querySelectorAll<HTMLElement>('.caderno-real [data-soltos-regiao]')).map((el) => {
    const r = el.getBoundingClientRect();
    return { nome: el.dataset.soltosRegiao ?? '', caixa: { esquerda: r.left, topo: r.top, direita: r.right, base: r.bottom } };
  });
}

/** Retângulos de texto visíveis (fora dos adesivos e dos controles de adesivo). */
export function textosNaTela(): Retangulo[] {
  const caixas: Retangulo[] = [];
  const andarilho = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let no = andarilho.nextNode();
  while (no && caixas.length < 4000) {
    const pai = no.parentElement;
    if (pai && no.textContent?.trim() && !pai.closest('.soltos, .soltos-barra, [role="dialog"]')) {
      const intervalo = document.createRange();
      intervalo.selectNodeContents(no);
      for (const r of Array.from(intervalo.getClientRects())) {
        if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth) {
          caixas.push({ esquerda: r.left, topo: r.top, direita: r.right, base: r.bottom });
        }
      }
    }
    no = andarilho.nextNode();
  }
  return caixas;
}

/** Lugar livre na tela atual, a partir das regiões visíveis, do texto e dos adesivos já colados. */
export function lugarParaColarNaTela(itens: readonly AdesivoSolto[]): Lugar | null {
  const regioes = regioesNaTela();
  const candidatos: Array<{ regiao: string; tela: Ponto; caixa: Retangulo }> = [];
  for (const regiao of regioes) {
    const el = document.querySelector<HTMLElement>(`.caderno-real [data-soltos-regiao="${regiao.nome}"]`);
    const visivel = el ? caixaVisivel(el) : null;
    if (!visivel) continue;
    for (const tela of pontosDaGrade(visivel, 6, 8)) {
      candidatos.push({ regiao: regiao.nome, tela, caixa: regiao.caixa });
    }
  }
  const adesivosNaTela: Ponto[] = [];
  for (const item of itens) {
    const regiao = regioes.find((r) => r.nome === item.regiao);
    if (!regiao) continue;
    const l = regiao.caixa.esquerda + (regiao.caixa.direita - regiao.caixa.esquerda) * item.x;
    const t = regiao.caixa.topo + (regiao.caixa.base - regiao.caixa.topo) * item.y;
    adesivosNaTela.push({ x: l, y: t });
  }
  const escolhido = escolherLugarLivre(candidatos, textosNaTela(), adesivosNaTela);
  return escolhido ? { regiao: escolhido.regiao, x: escolhido.x, y: escolhido.y } : null;
}
