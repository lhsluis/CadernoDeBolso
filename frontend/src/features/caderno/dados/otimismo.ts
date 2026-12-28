// Mudanças otimistas em atividades: funções puras. A reversão é a mesma função com os valores antigos.
import type { Atividade, Categoria } from '../../../api/types';

/** Identifica uma ocorrência (ou a atividade, quando não repete). */
export interface AlvoOcorrencia {
  id: number;
  occurrence_date: string | null;
}

export type CamposOtimistas = Partial<Pick<Atividade, 'done' | 'date' | 'end_date' | 'color' | 'own_color'>>;

export function alvoDe(item: Atividade): AlvoOcorrencia {
  return { id: item.id, occurrence_date: item.occurrence_date };
}

function mesmoItem(item: Atividade, alvo: AlvoOcorrencia): boolean {
  return item.id === alvo.id && item.occurrence_date === alvo.occurrence_date;
}

/** Aplica campos ao item alvo. Se o alvo não está na lista, devolve a mesma referência. */
export function aplicarCampos(itens: readonly Atividade[], alvo: AlvoOcorrencia, campos: CamposOtimistas): Atividade[] {
  if (!itens.some((item) => mesmoItem(item, alvo))) return itens as Atividade[];
  return itens.map((item) => (mesmoItem(item, alvo) ? { ...item, ...campos } : item));
}

/**
 * Campos de cor para uma troca otimista. Cor nula = herda da categoria: a cor efetiva passa a ser a da
 * categoria quando ela é conhecida; sem ela, a cor efetiva fica como está até a próxima leitura.
 */
export function camposDeCor(cor: string | null, categoriaId: number | null, categorias: readonly Categoria[] | undefined): CamposOtimistas {
  if (cor !== null) return { own_color: cor, color: cor };
  const categoria = categoriaId === null ? undefined : categorias?.find((c) => c.id === categoriaId);
  if (!categoria) return { own_color: null };
  return { own_color: null, color: categoria.color };
}

/**
 * Cor de uma série: pinta as ocorrências que herdam (own_color nulo) e a própria série quando não repete.
 * Exceções (own_color próprio em ocorrência repetida) ficam como estão.
 */
export function aplicarCorDaSerie(itens: readonly Atividade[], serieId: number, cor: string | null, categorias: readonly Categoria[] | undefined): Atividade[] {
  return itens.map((item) => {
    if (item.id !== serieId) return item;
    if (item.occurrence_date !== null && item.own_color !== null) return item;
    return { ...item, ...camposDeCor(cor, item.category_id, categorias) };
  });
}
