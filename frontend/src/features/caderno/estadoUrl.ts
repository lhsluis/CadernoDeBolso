// Visão e data do caderno na URL (?visao=semana&data=2026-12-28). Funções puras.
import { ehDataValida } from './dados/rascunhoAtividade';

export type Visao = 'ano' | 'mes' | 'semana' | 'dia';

export const VISOES: readonly Visao[] = ['ano', 'mes', 'semana', 'dia'];

export interface EstadoCaderno {
  visao: Visao;
  /** AAAA-MM-DD: dia selecionado. */
  data: string;
}

const VISAO_PADRAO: Visao = 'mes';

/** Lê a visão e a data da URL. Valor inválido cai no padrão (mês e hoje). */
export function estadoDaUrl(params: URLSearchParams, hoje: string): EstadoCaderno {
  const visaoTexto = params.get('visao');
  const dataTexto = params.get('data');
  const visao = VISOES.find((item) => item === visaoTexto) ?? VISAO_PADRAO;
  const data = dataTexto !== null && ehDataValida(dataTexto) ? dataTexto : hoje;
  return { visao, data };
}

/** Parâmetros da URL para um estado. Sempre leva a visão e a data, para o link ser completo. */
export function paramsDoEstado(estado: EstadoCaderno): URLSearchParams {
  return new URLSearchParams({ visao: estado.visao, data: estado.data });
}
