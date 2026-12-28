// Regras do formulário por modo de edição. Funções puras, sem React.
import type { Atividade, Frequencia } from '../../../api/types';
import { validarRascunho, type CampoRascunho, type ErrosRascunho, type RascunhoAtividade } from '../dados/rascunhoAtividade';

/**
 * O que está sendo editado:
 * - nova: atividade nova;
 * - serie: a série inteira (ou uma atividade que não repete);
 * - ocorrencia: só esta ocorrência de uma série.
 */
export type ModoEdicao = { tipo: 'nova' } | { tipo: 'serie'; serie: Atividade } | { tipo: 'ocorrencia'; item: Atividade };

/** Campos que a API não aceita numa ocorrência só: categoria, repetição e período. */
const CAMPOS_SO_DA_SERIE: readonly CampoRascunho[] = ['end_date', 'interval', 'weekdays', 'until'];

const MENSAGEM_SEM_HORA_NA_OCORRENCIA =
  'Só esta ocorrência não pode ficar sem hora: ela volta à hora da série. Para tirar a hora, edite a série.';

/** Erros do rascunho segundo o modo. Numa ocorrência, a hora que a série define não pode ser apagada só aqui. */
export function errosDoModo(rascunho: RascunhoAtividade, modo: ModoEdicao): ErrosRascunho {
  const erros: ErrosRascunho = { ...validarRascunho(rascunho) };
  if (modo.tipo !== 'ocorrencia') return erros;

  for (const campo of CAMPOS_SO_DA_SERIE) delete erros[campo];
  if (modo.item.start_time && rascunho.horaInicio === '') erros.start_time = MENSAGEM_SEM_HORA_NA_OCORRENCIA;
  if (modo.item.end_time && rascunho.horaFim === '') erros.end_time = MENSAGEM_SEM_HORA_NA_OCORRENCIA;
  return erros;
}

export interface CamposVisiveis {
  categoria: boolean;
  repeticao: boolean;
  periodo: boolean;
}

/** Numa ocorrência só, categoria, repetição e período não aparecem. */
export function camposVisiveis(modo: ModoEdicao): CamposVisiveis {
  const somaDaSerie = modo.tipo !== 'ocorrencia';
  return { categoria: somaDaSerie, repeticao: somaDaSerie, periodo: somaDaSerie };
}

/** Frequências em português, na ordem do seletor. */
export const FREQUENCIAS: readonly { valor: 'nenhuma' | Frequencia; rotulo: string }[] = [
  { valor: 'nenhuma', rotulo: 'Não repete' },
  { valor: 'daily', rotulo: 'Todo dia' },
  { valor: 'weekly', rotulo: 'Toda semana' },
  { valor: 'monthly', rotulo: 'Todo mês' },
  { valor: 'yearly', rotulo: 'Todo ano' },
];

/** Mapeia campos que a API devolve (nome do corpo) para os campos do formulário. */
export function campoDoServidor(campo: string): CampoRascunho | null {
  const mapa: Record<string, CampoRascunho> = {
    title: 'title',
    note: 'note',
    date: 'date',
    start_time: 'start_time',
    end_time: 'end_time',
    end_date: 'end_date',
    color: 'color',
    interval: 'interval',
    weekdays: 'weekdays',
    until: 'until',
  };
  return mapa[campo] ?? null;
}
