// Armazéns por usuário. Trocar de usuário (ou sair) cria armazéns novos: nunca se vê dado de outra pessoa.
import { criarArmazem, type Armazem } from './armazem';
import type { Atividade, Categoria, Nota, Previsao } from '../../../api/types';

export interface Armazens {
  atividades: Armazem<Atividade[]>;
  notas: Armazem<Nota[]>;
  categorias: Armazem<Categoria[]>;
  cores: Armazem<string[]>;
  previsao: Armazem<Previsao | null>;
}

interface Sessao {
  userId: number | null;
  armazens: Armazens;
}

let sessao: Sessao | null = null;

function criarArmazens(): Armazens {
  return {
    atividades: criarArmazem<Atividade[]>(),
    notas: criarArmazem<Nota[]>(),
    categorias: criarArmazem<Categoria[]>(),
    cores: criarArmazem<string[]>(),
    previsao: criarArmazem<Previsao | null>(),
  };
}

/** Armazéns do usuário atual. Mudou o id (ou saiu, id nulo): começa do zero. */
export function armazensDoUsuario(userId: number | null): Armazens {
  if (!sessao || sessao.userId !== userId) sessao = { userId, armazens: criarArmazens() };
  return sessao.armazens;
}
