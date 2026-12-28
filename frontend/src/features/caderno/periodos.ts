// Intervalos de cada visão e transformação das atividades e post-its em itens por dia. Funções puras.
import { gradeDoMes, semanaDe, type DataCivil, type InicioSemana } from '../../lib/calendario';
import type { ItemCaderno, ItensPorDia } from '../../components/caderno/tipos';
import type { Atividade, Nota, Previsao, PrevisaoDia } from '../../api/types';
import type { PostItNota } from '../../components/caderno/PostIts';
import { somarDias } from './dados/rascunhoAtividade';

/** Cor padrão de post-it (api-contract.md). */
export const COR_POST_IT_PADRAO = '#f2de9b';

export interface Faixa {
  /** AAAA-MM-DD, inclusive. */
  from: string;
  /** AAAA-MM-DD, inclusive. */
  to: string;
}

/** Atividade mostrada num dia. Um item de vários dias aparece em cada um deles. */
export interface ItemDia extends ItemCaderno {
  /** Atividade (ou ocorrência) de origem, para editar, concluir e mover. */
  origem: Atividade;
  /** Dia em que este pedaço aparece (AAAA-MM-DD). */
  dia: string;
}

export function chaveDe(data: DataCivil): string {
  return `${data.ano}-${String(data.mes + 1).padStart(2, '0')}-${String(data.dia).padStart(2, '0')}`;
}

export function dataDeChave(chave: string): DataCivil {
  const [ano, mes, dia] = chave.split('-').map(Number);
  return { ano, mes: mes - 1, dia };
}

/** Faixa do mês inteiro, contando os dias das bordas que completam a grade. */
export function faixaDoMes(ano: number, mes: number, inicio: InicioSemana): Faixa {
  const celulas = gradeDoMes(ano, mes, inicio);
  return { from: celulas[0].chave, to: celulas[celulas.length - 1].chave };
}

/** Faixa da semana que contém a data. */
export function faixaDaSemana(data: string, inicio: InicioSemana): Faixa {
  const dias = semanaDe(dataDeChave(data), inicio);
  return { from: dias[0].chave, to: dias[dias.length - 1].chave };
}

export function faixaDoAno(ano: number): Faixa {
  return { from: `${ano}-01-01`, to: `${ano}-12-31` };
}

export function faixaDoDia(data: string): Faixa {
  return { from: data, to: data };
}

/** Dias de uma faixa, em ordem. */
export function diasDaFaixa(faixa: Faixa): string[] {
  const dias: string[] = [];
  for (let dia = faixa.from; dia <= faixa.to; dia = somarDias(dia, 1)) dias.push(dia);
  return dias;
}

/** Segunda-feira que fica dentro da semana (é essa a data guardada nos post-its de semana). */
export function segundaDaSemana(data: string, inicio: InicioSemana): string {
  return semanaDe(dataDeChave(data), inicio).find((dia) => dia.diaSemana === 1)?.chave ?? data;
}

/** Minutos entre dois horários HH:MM. */
function minutosDe(horario: string): number {
  const [hh, mm] = horario.split(':').map(Number);
  return hh * 60 + mm;
}

/** Duração em minutos quando há início e fim; sem fim válido, o caderno usa o padrão de 60 min. */
function duracaoDe(atividade: Atividade): number | undefined {
  if (!atividade.start_time || !atividade.end_time) return undefined;
  const duracao = minutosDe(atividade.end_time) - minutosDe(atividade.start_time);
  return duracao > 0 ? duracao : undefined;
}

/** Item de uma atividade num dia específico. A chave é única por dia, mesmo para itens de vários dias. */
export function itemDoDia(atividade: Atividade, dia: string): ItemDia {
  return {
    id: `${atividade.id}|${atividade.occurrence_date ?? ''}|${dia}`,
    titulo: atividade.title,
    cor: atividade.color,
    horario: atividade.start_time ?? undefined,
    duracao: duracaoDe(atividade),
    feita: atividade.done,
    nota: atividade.note || undefined,
    adesivo: atividade.sticker ?? null,
    origem: atividade,
    dia,
  };
}

/** Distribui as atividades pelos dias da faixa. Atividade de vários dias aparece em cada dia que cobre. */
export function itensPorDia(atividades: readonly Atividade[], faixa: Faixa): ItensPorDia<ItemDia> {
  const porDia: ItensPorDia<ItemDia> = {};
  for (const atividade of atividades) {
    const inicio = atividade.date > faixa.from ? atividade.date : faixa.from;
    const fimOriginal = atividade.end_date && atividade.end_date > atividade.date ? atividade.end_date : atividade.date;
    const fim = fimOriginal < faixa.to ? fimOriginal : faixa.to;
    if (inicio > fim) continue;
    for (const dia of diasDaFaixa({ from: inicio, to: fim })) {
      (porDia[dia] ??= []).push(itemDoDia(atividade, dia));
    }
  }
  return porDia;
}

/** Post-its de um dia (scope day). */
export function notasDoDia(notas: readonly Nota[], dia: string): PostItNota[] {
  return notas.filter((nota) => nota.scope === 'day' && nota.date === dia).map(paraPostIt);
}

/** Post-its de uma semana, pela segunda-feira que os guarda. */
export function notasDaSemana(notas: readonly Nota[], segunda: string): PostItNota[] {
  return notas.filter((nota) => nota.scope === 'week' && nota.date === segunda).map(paraPostIt);
}

function paraPostIt(nota: Nota): PostItNota {
  return { id: String(nota.id), texto: nota.text, cor: nota.color ?? COR_POST_IT_PADRAO, adesivos: nota.stickers ?? [] };
}

/** Previsão de um dia específico, ou null se ele está fora da previsão. */
export function previsaoDoDia(previsao: Previsao | null | undefined, dia: string): PrevisaoDia | null {
  return previsao?.days.find((item) => item.date === dia) ?? null;
}
