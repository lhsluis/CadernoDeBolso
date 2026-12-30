import { NOMES_DIAS, NOMES_MESES, diaDaSemana, type DataCivil } from '../../../lib/calendario';
import type { ResumoNota } from './tipos';

/** Duração da virada de página (ms). Mesmo valor de --diario-virada em diario.css (teste confere). */
export const DURACAO_VIRADA_MS = 850;

/** Passo da pauta: altura de uma linha do papel. Texto, linhas e cabeçalhos são múltiplos dele. */
export const PASSO_PAUTA = 32;

/** Notas mais recentes primeiro: pelo dia (mais novo antes) e, no mesmo dia, pela hora de criação. */
export function ordenarRecentes<T extends ResumoNota>(notas: T[]): T[] {
  return [...notas].sort((a, b) => b.chave.localeCompare(a.chave) || b.criadaEm - a.criadaEm);
}

/** Ordem de calendário: do dia mais antigo para o mais novo; no mesmo dia, a ordem de criação. */
export function ordenarCalendario<T extends ResumoNota>(notas: T[]): T[] {
  return [...notas].sort((a, b) => a.chave.localeCompare(b.chave) || a.criadaEm - b.criadaEm);
}

/** Uma linha da lista: rótulo de mês ou uma nota. */
export type LinhaLista = { tipo: 'mes'; rotulo: string; chave: string } | { tipo: 'nota'; nota: ResumoNota };

/** Lista em linhas: um rótulo de mês antes da primeira nota de cada mês. */
export function montarLinhas(notas: ResumoNota[]): LinhaLista[] {
  const linhas: LinhaLista[] = [];
  let mesAtual = '';
  for (const nota of ordenarRecentes(notas)) {
    const mes = nota.chave.slice(0, 7);
    if (mes !== mesAtual) {
      mesAtual = mes;
      const [ano, numero] = mes.split('-').map(Number);
      linhas.push({ tipo: 'mes', rotulo: `${NOMES_MESES[numero - 1]} ${ano}`, chave: mes });
    }
    linhas.push({ tipo: 'nota', nota });
  }
  return linhas;
}

/**
 * Divide as linhas em folhas com no máximo `porFolha` linhas. Um rótulo de mês nunca fica sozinho
 * no fim de uma folha: se só couber ele, vai para a folha seguinte.
 */
export function paginarLinhas(linhas: LinhaLista[], porFolha: number): LinhaLista[][] {
  const capacidade = Math.max(1, Math.floor(porFolha));
  const folhas: LinhaLista[][] = [];
  let atual: LinhaLista[] = [];
  for (const linha of linhas) {
    if (atual.length >= capacidade) {
      folhas.push(atual);
      atual = [];
    }
    if (linha.tipo === 'mes' && atual.length > 0 && atual.length === capacidade - 1) {
      folhas.push(atual);
      atual = [];
    }
    atual.push(linha);
  }
  if (atual.length > 0) folhas.push(atual);
  return folhas;
}

/** Quantas linhas cabem na altura disponível (linhas inteiras, sem rolagem). */
export function porFolhaDaAltura(altura: number, passo: number = PASSO_PAUTA): number {
  return Math.floor(altura / passo);
}

/** Trecho de uma linha: o corpo em um só trecho, cortado com reticências. */
export function trechoDoCorpo(corpo: string, maximo = 80): string {
  const limpo = corpo.replace(/\s+/g, ' ').trim();
  const caracteres = [...limpo];
  if (caracteres.length <= maximo) return limpo;
  return `${caracteres.slice(0, maximo).join('').trimEnd()}…`;
}

/** Dia curto para os links da semana: "Seg 28". */
export function rotuloDiaCurto(data: DataCivil): string {
  return `${NOMES_DIAS[diaDaSemana(data)].slice(0, 3)} ${data.dia}`;
}

/** Primeira folha visível. Em duas páginas o início é sempre par (a folha da esquerda). */
export function primeiraVisivel(primeira: number, total: number, duasPaginas: boolean): number {
  const limite = Math.max(0, total - 1);
  const ajustada = Math.min(Math.max(0, primeira), limite);
  return duasPaginas ? ajustada - (ajustada % 2) : ajustada;
}

/** Data civil de uma chave AAAA-MM-DD. */
export function dataDaChave(chave: string): DataCivil {
  const [ano, mes, dia] = chave.split('-').map(Number);
  return { ano, mes: mes - 1, dia };
}

/** Menor número de linhas por folha: abaixo disso a folha fica vazia de notas. A página rola se a janela for baixa. */
export const LINHAS_MINIMAS = 10;
/** Maior número de linhas por folha (acima disso a letra fica pequena demais para o papel). */
export const LINHAS_MAXIMAS = 24;
/**
 * Altura da folha que não é linha: cabeçalho da folha (título ou "continuação"), número da página, barra de
 * controles e respiros. Constante (não medida), para o cálculo não depender do conteúdo da lista.
 */
export const ALTURA_FIXA_FOLHA = 240;

/**
 * Linhas por folha a partir da altura da janela e da posição do livro no documento. A altura sai da capacidade:
 * o que cabe na janela define as linhas; nunca o contrário. Entre LINHAS_MINIMAS e LINHAS_MAXIMAS.
 */
export function linhasDaJanela(alturaJanela: number, topoDoLivro: number, alturaFixa: number = ALTURA_FIXA_FOLHA): number {
  const disponivel = alturaJanela - topoDoLivro - alturaFixa;
  const cabem = Math.floor(disponivel / PASSO_PAUTA);
  return Math.min(LINHAS_MAXIMAS, Math.max(LINHAS_MINIMAS, cabem));
}
