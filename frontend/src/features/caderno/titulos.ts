// Títulos e passos de navegação das visões. Funções puras.
import { ABREVIACOES_MESES, diasNoMes, diaDaSemana, NOMES_DIAS, NOMES_MESES, semanaDe, semanaIso, type DataCivil, type InicioSemana } from '../../lib/calendario';
import { somarDias } from './dados/rascunhoAtividade';
import { chaveDe, dataDeChave } from './periodos';
import type { Visao } from './estadoUrl';

/** Título do painel da esquerda para ano, mês e dia. */
export function tituloDaVisao(visao: Exclude<Visao, 'semana'>, data: DataCivil): string {
  if (visao === 'ano') return String(data.ano);
  if (visao === 'mes') return NOMES_MESES[data.mes];
  return `${NOMES_DIAS[diaDaSemana(data)]}, ${data.dia} de ${NOMES_MESES[data.mes].toLowerCase()}`;
}

/** Faixa da semana no formato "27 dez a 2 jan". */
export function faixaDaSemanaTexto(data: DataCivil, inicio: InicioSemana): string {
  const semana = semanaDe(data, inicio);
  const primeiro = semana[0];
  const ultimo = semana[semana.length - 1];
  return `${primeiro.dia} ${ABREVIACOES_MESES[primeiro.mes].toLowerCase()} a ${ultimo.dia} ${ABREVIACOES_MESES[ultimo.mes].toLowerCase()}`;
}

export function numeroDaSemana(data: DataCivil, inicio: InicioSemana): number {
  return semanaIso(data, inicio);
}

/** Data (AAAA-MM-DD) do dia seguinte, anterior, semana ou ano conforme a visão. */
export function passoDaVisao(visao: Visao, data: string, sentido: 1 | -1): string {
  const civil = dataDeChave(data);
  if (visao === 'ano') {
    const ano = civil.ano + sentido;
    const dia = Math.min(civil.dia, diasNoMes(ano, civil.mes));
    return chaveDe({ ano, mes: civil.mes, dia });
  }
  if (visao === 'mes') {
    const indice = civil.ano * 12 + civil.mes + sentido;
    const ano = Math.floor(indice / 12);
    const mes = indice - ano * 12;
    return chaveDe({ ano, mes, dia: Math.min(civil.dia, diasNoMes(ano, mes)) });
  }
  return somarDias(data, visao === 'semana' ? 7 * sentido : sentido);
}

/** Dia escolhido ao mudar de mês pelas abas: hoje, se for o mês atual; senão o dia 1. */
export function diaAoEscolherMes(ano: number, mes: number, hoje: DataCivil): string {
  if (ano === hoje.ano && mes === hoje.mes) return chaveDe(hoje);
  return chaveDe({ ano, mes, dia: 1 });
}

export const UNIDADE_DAS_SETAS: Record<Visao, { anterior: string; proxima: string }> = {
  ano: { anterior: 'Ano anterior', proxima: 'Próximo ano' },
  mes: { anterior: 'Mês anterior', proxima: 'Próximo mês' },
  semana: { anterior: 'Semana anterior', proxima: 'Próxima semana' },
  dia: { anterior: 'Dia anterior', proxima: 'Próximo dia' },
};
