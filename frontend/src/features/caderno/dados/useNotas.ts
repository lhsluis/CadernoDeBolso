import { useCallback } from 'react';
import { notesApi } from '../../../api/notes';
import type { Nota, NotaCorpo, NotaCorpoParcial } from '../../../api/types';
import { mensagemErro } from '../../../lib/apiErrors';
import { useAuth } from '../../auth/AuthContext';
import { armazensDoUsuario } from './armazens';
import { chaveIntervalo, faixaDoItem, predicadoAfetado } from './chaves';
import { useRecurso } from './useRecurso';

export interface ResultadoNotas {
  itens: Nota[] | undefined;
  carregando: boolean;
  atualizando: boolean;
  erro: string | null;
  recarregar: () => Promise<void>;
  criar: (corpo: NotaCorpo) => Promise<void>;
  editar: (nota: Nota, corpo: NotaCorpoParcial) => Promise<void>;
  excluir: (nota: Nota) => Promise<void>;
}

/** Notas do intervalo. Escritas esperam o servidor e invalidam os intervalos que tocam a data da nota. */
export function useNotas(from: string, to: string): ResultadoNotas {
  const { user } = useAuth();
  const armazem = armazensDoUsuario(user?.id ?? null).notas;
  const chave = chaveIntervalo(from, to);
  const entrada = useRecurso(armazem, chave, () => notesApi.listar(from, to));

  const invalidarData = useCallback(
    (datas: Array<{ date: string; end_date?: string | null }>) => armazem.invalidar(predicadoAfetado(datas.map((d) => faixaDoItem(d.date, d.end_date ?? null)))),
    [armazem],
  );

  const recarregar = useCallback(() => armazem.carregar(chave, () => notesApi.listar(from, to)), [armazem, chave, from, to]);

  const criar = useCallback(
    async (corpo: NotaCorpo) => {
      await notesApi.criar(corpo);
      invalidarData([{ date: corpo.date }]);
    },
    [invalidarData],
  );

  const editar = useCallback(
    async (nota: Nota, corpo: NotaCorpoParcial) => {
      await notesApi.editar(nota.id, corpo);
      invalidarData([{ date: nota.date }, { date: corpo.date ?? nota.date }]);
    },
    [invalidarData],
  );

  const excluir = useCallback(
    async (nota: Nota) => {
      await notesApi.excluir(nota.id);
      invalidarData([{ date: nota.date }]);
    },
    [invalidarData],
  );

  return {
    itens: entrada?.dados,
    carregando: entrada?.carregando ?? true,
    atualizando: (entrada?.carregando ?? false) && entrada?.dados !== undefined,
    erro: entrada?.erro ? mensagemErro(entrada.erro) : null,
    recarregar,
    criar,
    editar,
    excluir,
  };
}
