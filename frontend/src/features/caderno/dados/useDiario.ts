import { useCallback } from 'react';
import { diarioApi } from '../../../api/diario';
import type { DiarioCompleto, DiarioCorpo, DiarioCorpoParcial, ResumoDiario } from '../../../api/types';
import { mensagemErro } from '../../../lib/apiErrors';
import { useAuth } from '../../auth/AuthContext';
import { armazensDoUsuario } from './armazens';
import { chaveIntervalo, faixaDoItem, predicadoAfetado } from './chaves';
import type { EntradaCache } from './armazem';
import { useRecurso } from './useRecurso';

/** Chave da lista total no armazém de resumos (não é intervalo). */
export const CHAVE_TODAS_NOTAS = 'todas';

export interface ResultadoDiarioLista {
  itens: ResumoDiario[] | undefined;
  carregando: boolean;
  atualizando: boolean;
  erro: string | null;
  recarregar: () => Promise<void>;
}

export interface ResultadoDiarioNota {
  nota: DiarioCompleto | undefined;
  carregando: boolean;
  /** Erro cru (o chamador distingue 404: nota apagada em outro aparelho). */
  erroCru: unknown;
  erro: string | null;
  recarregar: () => Promise<void>;
}

export interface EscritasDiario {
  criar: (corpo: DiarioCorpo) => Promise<DiarioCompleto>;
  /** `dataAnterior` é o dia que a nota tinha antes (para invalidar os dois dias). */
  editar: (id: number, corpo: DiarioCorpoParcial, dataAnterior: string) => Promise<DiarioCompleto>;
  excluir: (id: number, data: string) => Promise<void>;
}

/** Resumos das notas de um intervalo (dia, semana). */
export function useDiarioIntervalo(from: string, to: string): ResultadoDiarioLista {
  const { user } = useAuth();
  const armazem = armazensDoUsuario(user?.id ?? null).diario;
  const chave = chaveIntervalo(from, to);
  const entrada = useRecurso(armazem, chave, () => diarioApi.listar(from, to));
  const recarregar = useCallback(() => armazem.carregar(chave, () => diarioApi.listar(from, to)), [armazem, chave, from, to]);
  return resultadoLista(entrada, recarregar);
}

/** Todas as notas (resumos), mais recentes primeiro: a lista e o Perfil. */
export function useDiarioTodas(): ResultadoDiarioLista {
  const { user } = useAuth();
  const armazem = armazensDoUsuario(user?.id ?? null).diario;
  const entrada = useRecurso(armazem, CHAVE_TODAS_NOTAS, () => diarioApi.todas());
  const recarregar = useCallback(() => armazem.carregar(CHAVE_TODAS_NOTAS, () => diarioApi.todas()), [armazem]);
  return resultadoLista(entrada, recarregar);
}

function resultadoLista(
  entrada: EntradaCache<ResumoDiario[]> | undefined,
  recarregar: () => Promise<void>,
): ResultadoDiarioLista {
  return {
    itens: entrada?.dados,
    carregando: entrada?.carregando ?? true,
    atualizando: (entrada?.carregando ?? false) && entrada?.dados !== undefined,
    erro: entrada?.erro ? mensagemErro(entrada.erro) : null,
    recarregar,
  };
}

/** Nota completa por id (leitura e edição). */
export function useDiarioNota(id: number): ResultadoDiarioNota {
  const { user } = useAuth();
  const armazem = armazensDoUsuario(user?.id ?? null).diarioNota;
  const chave = String(id);
  const entrada = useRecurso(armazem, chave, () => diarioApi.ler(id));
  const recarregar = useCallback(() => armazem.carregar(chave, () => diarioApi.ler(id)), [armazem, chave, id]);
  return {
    nota: entrada?.dados,
    carregando: entrada?.carregando ?? true,
    erroCru: entrada?.erro ?? null,
    erro: entrada?.erro ? mensagemErro(entrada.erro) : null,
    recarregar,
  };
}

/**
 * Escritas do diário. Esperam o servidor; depois invalidam a lista total, os intervalos que tocam o dia
 * (antes e depois) e a nota do id. Nada fica otimista: se falhar, o texto continua na tela.
 */
export function useEscritasDiario(): EscritasDiario {
  const { user } = useAuth();
  const armazens = armazensDoUsuario(user?.id ?? null);
  const invalidarDias = useCallback(
    (datas: string[], id?: number) => {
      const faixas = datas.map((d) => faixaDoItem(d, null));
      const porDia = predicadoAfetado(faixas);
      armazens.diario.invalidar((chave) => chave === CHAVE_TODAS_NOTAS || porDia(chave));
      if (id !== undefined) armazens.diarioNota.invalidar((chave) => chave === String(id));
    },
    [armazens],
  );

  const criar = useCallback(
    async (corpo: DiarioCorpo) => {
      const nova = await diarioApi.criar(corpo);
      invalidarDias([corpo.date]);
      return nova;
    },
    [invalidarDias],
  );

  const editar = useCallback(
    async (id: number, corpo: DiarioCorpoParcial, dataAnterior: string) => {
      const atualizada = await diarioApi.editar(id, corpo);
      invalidarDias([dataAnterior, corpo.date ?? dataAnterior], id);
      return atualizada;
    },
    [invalidarDias],
  );

  const excluir = useCallback(
    async (id: number, data: string) => {
      await diarioApi.excluir(id);
      invalidarDias([data], id);
    },
    [invalidarDias],
  );

  return { criar, editar, excluir };
}

