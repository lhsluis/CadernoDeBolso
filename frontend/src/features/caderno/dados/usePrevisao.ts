import { useCallback } from 'react';
import { weatherApi } from '../../../api/weather';
import type { Previsao } from '../../../api/types';
import { ApiError } from '../../../api/client';
import { mensagemErro } from '../../../lib/apiErrors';
import { useAuth } from '../../auth/AuthContext';
import { armazensDoUsuario } from './armazens';
import { CHAVE_UNICA } from './chaves';
import { useRecurso } from './useRecurso';

export interface ResultadoPrevisao {
  previsao: Previsao | null | undefined;
  /** Sem cidade escolhida: a seção do post-it fica oculta, sem erro. */
  semCidade: boolean;
  carregando: boolean;
  /** Falha da previsão. Nunca bloqueia o resto do caderno. */
  erro: string | null;
  recarregar: () => Promise<void>;
}

/** Previsão para o post-it. Falha aqui só afeta este bloco. */
export function usePrevisao(): ResultadoPrevisao {
  const { user } = useAuth();
  const armazem = armazensDoUsuario(user?.id ?? null).previsao;
  const buscar = useCallback(async (): Promise<Previsao | null> => {
    try {
      const previsao = await weatherApi.previsao();
      return previsao.city ? previsao : null;
    } catch (erro) {
      if (erro instanceof ApiError && erro.code === 'NOT_FOUND') return null;
      throw erro;
    }
  }, []);
  const entrada = useRecurso(armazem, CHAVE_UNICA, buscar);
  const recarregar = useCallback(() => armazem.carregar(CHAVE_UNICA, buscar), [armazem, buscar]);

  const erro = entrada?.erro ? mensagemErro(entrada.erro) : null;
  return {
    previsao: entrada?.dados,
    semCidade: entrada?.dados === null,
    carregando: entrada?.carregando ?? true,
    erro,
    recarregar,
  };
}

/** Marca a previsão como desatualizada (após trocar ou remover a cidade no perfil). */
export function invalidarPrevisao(userId: number | null): void {
  armazensDoUsuario(userId).previsao.invalidar((chave) => chave === CHAVE_UNICA);
}
