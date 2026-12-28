// Regras puras dos adesivos soltos: posição (frações da região), giro, tamanho, ordem, escolha de lugar livre
// e textos para leitor de tela. Sem React e sem rede: o servidor valida de novo.
import type { AdesivoSolto, TamanhoAdesivo } from '../../../api/types';

export const MAXIMO_ADESIVOS_PAGINA = 20;
/** Passo do giro, em graus. */
export const PASSO_GIRO = 15;
/** Passo do teclado, em fração da região (Shift usa o passo grande). */
export const PASSO_TECLADO = 0.01;
export const PASSO_TECLADO_GRANDE = 0.05;
export const TAMANHOS_ADESIVO: readonly TamanhoAdesivo[] = ['pequeno', 'medio', 'grande'];

export interface Ponto {
  x: number;
  y: number;
}

/** Retângulo em frações (0 a 1) da região. */
export interface AreaFracao {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Limita a fração a 0..1 com três casas (o servidor recusa o que sai do intervalo). */
export function prender(valor: number): number {
  if (!Number.isFinite(valor)) return 0.5;
  return Math.round(Math.min(1, Math.max(0, valor)) * 1000) / 1000;
}

/** Giro somado de um passo, sempre em -180..180. */
export function girarPara(giroAtual: number, delta: number, passo: number = PASSO_GIRO): number {
  const bruto = giroAtual + delta * passo;
  const volta = ((((bruto + 180) % 360) + 360) % 360) - 180;
  return volta === -180 && bruto > 0 ? 180 : volta;
}

/** Próximo tamanho na escala pequeno, médio, grande (para no limite). */
export function tamanhoVizinho(atual: TamanhoAdesivo, delta: 1 | -1): TamanhoAdesivo {
  const indice = TAMANHOS_ADESIVO.indexOf(atual);
  const novo = Math.min(TAMANHOS_ADESIVO.length - 1, Math.max(0, indice + delta));
  return TAMANHOS_ADESIVO[novo];
}

/** Ordem que põe o adesivo na frente de todos os outros da página. */
export function ordemDaFrente(itens: readonly Pick<AdesivoSolto, 'ordem'>[]): number {
  return itens.length === 0 ? 0 : Math.max(...itens.map((item) => item.ordem)) + 1;
}

/** Ponto com a maior distância mínima até os já colados (o mais livre). Empate: o primeiro da lista. */
export function posicaoLivre(ocupadas: readonly Ponto[], candidatos: readonly Ponto[]): Ponto | null {
  let melhor: Ponto | null = null;
  let melhorDistancia = -1;
  for (const candidato of candidatos) {
    const distancia = ocupadas.length === 0 ? Infinity : Math.min(...ocupadas.map((ponto) => Math.hypot(ponto.x - candidato.x, ponto.y - candidato.y)));
    if (distancia > melhorDistancia) {
      melhor = candidato;
      melhorDistancia = distancia;
    }
  }
  return melhor;
}

/** Grade de candidatos dentro de uma área (frações), com margem de meio passo nas bordas. */
export function gradeCandidatos(area: AreaFracao, colunas = 5, linhas = 6): Ponto[] {
  const pontos: Ponto[] = [];
  for (let linha = 0; linha < linhas; linha += 1) {
    for (let coluna = 0; coluna < colunas; coluna += 1) {
      const x = area.x0 + ((area.x1 - area.x0) * (coluna + 0.5)) / colunas;
      const y = area.y0 + ((area.y1 - area.y0) * (linha + 0.5)) / linhas;
      pontos.push({ x: prender(x), y: prender(y) });
    }
  }
  return pontos;
}

/** Próximo adesivo ao apertar Tab (delta 1) ou Shift+Tab (delta -1), em volta da lista. */
export function andarSelecao(ids: readonly number[], atual: number | null, delta: 1 | -1): number | null {
  if (ids.length === 0) return null;
  const indice = atual === null ? -1 : ids.indexOf(atual);
  if (indice === -1) return delta === 1 ? ids[0] : ids[ids.length - 1];
  return ids[(indice + delta + ids.length) % ids.length];
}

/** Lugar aproximado para leitor de tela: "no alto à esquerda", "no centro" etc. */
export function descreverPosicao(x: number, y: number): string {
  const vertical = y < 1 / 3 ? 'no alto' : y > 2 / 3 ? 'embaixo' : '';
  const horizontal = x < 1 / 3 ? 'à esquerda' : x > 2 / 3 ? 'à direita' : '';
  if (!vertical && !horizontal) return 'no centro';
  if (!vertical) return `no meio, ${horizontal}`;
  return horizontal ? `${vertical} ${horizontal}` : vertical;
}

const NOMES_TAMANHO: Record<TamanhoAdesivo, string> = { pequeno: 'pequeno', medio: 'médio', grande: 'grande' };

/** Texto completo do adesivo para o leitor de tela: emoji, posição, tamanho e giro. */
export function descreverAdesivo(item: Pick<AdesivoSolto, 'emoji' | 'x' | 'y' | 'tamanho' | 'giro'>): string {
  const giro = Math.round(item.giro);
  const inclinacao = giro === 0 ? 'reto' : `girado ${Math.abs(giro)} graus para ${giro > 0 ? 'a direita' : 'a esquerda'}`;
  return `Adesivo ${item.emoji}, ${descreverPosicao(item.x, item.y)}, tamanho ${NOMES_TAMANHO[item.tamanho]}, ${inclinacao}`;
}

/** Passo do teclado: pequeno ou grande (com Shift). */
export function passoTeclado(comShift: boolean): number {
  return comShift ? PASSO_TECLADO_GRANDE : PASSO_TECLADO;
}
