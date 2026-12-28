import { useCallback } from 'react';
import { colorsApi } from '../../../api/colors';
import { mensagemErro } from '../../../lib/apiErrors';
import { useAuth } from '../../auth/AuthContext';
import { armazensDoUsuario } from './armazens';
import { CHAVE_UNICA } from './chaves';
import { useRecurso } from './useRecurso';

export interface ResultadoCores {
  cores: string[] | undefined;
  carregando: boolean;
  erro: string | null;
  recarregar: () => Promise<void>;
  adicionar: (cor: string) => Promise<void>;
  /** Recebe #rrggbb. */
  remover: (cor: string) => Promise<void>;
}

/** Cores salvas (máximo 24). Escritas esperam o servidor. */
export function useCores(): ResultadoCores {
  const { user } = useAuth();
  const armazem = armazensDoUsuario(user?.id ?? null).cores;
  const buscar = useCallback(async () => (await colorsApi.listar()).colors, []);
  const entrada = useRecurso(armazem, CHAVE_UNICA, buscar);

  const recarregar = useCallback(() => armazem.carregar(CHAVE_UNICA, buscar), [armazem, buscar]);

  const adicionar = useCallback(
    async (cor: string) => {
      await colorsApi.adicionar(cor);
      armazem.invalidar((chave) => chave === CHAVE_UNICA);
    },
    [armazem],
  );

  const remover = useCallback(
    async (cor: string) => {
      await colorsApi.remover(cor.replace(/^#/, ''));
      armazem.invalidar((chave) => chave === CHAVE_UNICA);
    },
    [armazem],
  );

  return {
    cores: entrada?.dados,
    carregando: entrada?.carregando ?? true,
    erro: entrada?.erro ? mensagemErro(entrada.erro) : null,
    recarregar,
    adicionar,
    remover,
  };
}
