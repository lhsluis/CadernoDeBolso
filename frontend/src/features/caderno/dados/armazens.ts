// Armazéns por usuário. Trocar de usuário (ou sair) cria armazéns novos: nunca se vê dado de outra pessoa.
import { criarArmazem, type Armazem } from './armazem';
import type { Atividade, Categoria, DiarioCompleto, Nota, Previsao, ResumoDiario } from '../../../api/types';

export interface Armazens {
  atividades: Armazem<Atividade[]>;
  notas: Armazem<Nota[]>;
  categorias: Armazem<Categoria[]>;
  cores: Armazem<string[]>;
  previsao: Armazem<Previsao | null>;
  /** Resumos do diário por intervalo (e a chave 'todas'). */
  diario: Armazem<ResumoDiario[]>;
  /** Notas completas do diário, por id. */
  diarioNota: Armazem<DiarioCompleto>;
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
    diario: criarArmazem<ResumoDiario[]>(),
    diarioNota: criarArmazem<DiarioCompleto>(),
  };
}

/** Armazéns do usuário atual. Mudou o id (ou saiu, id nulo): começa do zero. */
export function armazensDoUsuario(userId: number | null): Armazens {
  if (!sessao || sessao.userId !== userId) sessao = { userId, armazens: criarArmazens() };
  return sessao.armazens;
}
