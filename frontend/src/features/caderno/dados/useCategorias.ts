import { useCallback } from 'react';
import { categoriesApi, type CategoriaCorpo } from '../../../api/categories';
import type { Categoria } from '../../../api/types';
import { mensagemErro } from '../../../lib/apiErrors';
import { useAuth } from '../../auth/AuthContext';
import { armazensDoUsuario } from './armazens';
import { CHAVE_UNICA } from './chaves';
import { useRecurso } from './useRecurso';

export interface ResultadoCategorias {
  itens: Categoria[] | undefined;
  carregando: boolean;
  erro: string | null;
  recarregar: () => Promise<void>;
  criar: (corpo: CategoriaCorpo) => Promise<void>;
  editar: (id: number, corpo: Partial<CategoriaCorpo>) => Promise<void>;
  excluir: (id: number) => Promise<void>;
}

/** Categorias do usuário. Escritas esperam o servidor e invalidam o cache (atividades ficam sem categoria ao excluir). */
export function useCategorias(): ResultadoCategorias {
  const { user } = useAuth();
  const armazens = armazensDoUsuario(user?.id ?? null);
  const armazem = armazens.categorias;
  const buscar = useCallback(() => categoriesApi.listar(), []);
  const entrada = useRecurso(armazem, CHAVE_UNICA, buscar);

  const recarregar = useCallback(() => armazem.carregar(CHAVE_UNICA, buscar), [armazem, buscar]);

  const criar = useCallback(
    async (corpo: CategoriaCorpo) => {
      await categoriesApi.criar(corpo);
      armazem.invalidar((chave) => chave === CHAVE_UNICA);
    },
    [armazem],
  );

  const editar = useCallback(
    async (id: number, corpo: Partial<CategoriaCorpo>) => {
      await categoriesApi.editar(id, corpo);
      armazem.invalidar((chave) => chave === CHAVE_UNICA);
      // Cor de categoria muda a cor efetiva das atividades que herdam: recarrega atividades.
      armazens.atividades.invalidar(() => true);
    },
    [armazem, armazens],
  );

  const excluir = useCallback(
    async (id: number) => {
      await categoriesApi.excluir(id);
      armazem.invalidar((chave) => chave === CHAVE_UNICA);
      armazens.atividades.invalidar(() => true);
    },
    [armazem, armazens],
  );

  return {
    itens: entrada?.dados,
    carregando: entrada?.carregando ?? true,
    erro: entrada?.erro ? mensagemErro(entrada.erro) : null,
    recarregar,
    criar,
    editar,
    excluir,
  };
}
