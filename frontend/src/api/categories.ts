import { getJson, sendJson } from './client';
import type { Categoria } from './types';

export interface CategoriaCorpo {
  name: string;
  color: string;
  position?: number;
}

export const categoriesApi = {
  listar: () => getJson<Categoria[]>('/categories'),
  criar: (corpo: CategoriaCorpo) => sendJson<Categoria>('POST', '/categories', corpo),
  editar: (id: number, corpo: Partial<CategoriaCorpo>) => sendJson<void>('PATCH', `/categories/${id}`, corpo),
  excluir: (id: number) => sendJson<void>('DELETE', `/categories/${id}`),
};
