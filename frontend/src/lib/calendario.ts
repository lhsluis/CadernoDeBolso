// Cálculos de calendário em funções puras. Sem Date local: tudo é feito em dias civis (ano, mês, dia).

/** 0 = semana começa no domingo; 1 = começa na segunda. */
export type InicioSemana = 0 | 1;

export type Estacao = 'verao' | 'outono' | 'inverno' | 'primavera';

/** Data civil. `mes` é indexado em 0 (janeiro = 0). */
export interface DataCivil {
  ano: number;
  mes: number;
  dia: number;
}

export interface DiaCalendario extends DataCivil {
  /** Chave estável no formato AAAA-MM-DD. */
  chave: string;
  /** Dia da semana, 0 = domingo ... 6 = sábado. */
  diaSemana: number;
  /** Falso quando o dia pertence ao mês vizinho (preenche a grade). */
  doMes: boolean;
}

export const NOMES_MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

export const ABREVIACOES_MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'] as const;

export const NOMES_DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'] as const;

const LETRAS_DIAS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'] as const;

const ESTACOES_HEMISFERIO_SUL: readonly Estacao[] = ['verao', 'outono', 'inverno', 'primavera'];

export function ehBissexto(ano: number): boolean {
  return (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
}

export function diasNoMes(ano: number, mes: number): number {
  if (mes === 1) return ehBissexto(ano) ? 29 : 28;
  return [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mes];
}

/** Dia da semana de uma data civil, 0 = domingo. */
export function diaDaSemana({ ano, mes, dia }: DataCivil): number {
  const d = new Date(0);
  d.setUTCFullYear(ano, mes, dia);
  return d.getUTCDay();
}

/** Soma (ou subtrai) dias a uma data civil, atravessando meses e anos. */
export function somarDias(data: DataCivil, delta: number): DataCivil {
  const d = new Date(0);
  d.setUTCFullYear(data.ano, data.mes, data.dia + delta);
  return { ano: d.getUTCFullYear(), mes: d.getUTCMonth(), dia: d.getUTCDate() };
}

/** Soma meses, com virada de ano. */
export function somarMeses(ano: number, mes: number, delta: number): { ano: number; mes: number } {
  const total = ano * 12 + mes + delta;
  return { ano: Math.floor(total / 12), mes: ((total % 12) + 12) % 12 };
}

export function chaveData({ ano, mes, dia }: DataCivil): string {
  const dd = String(dia).padStart(2, '0');
  const mm = String(mes + 1).padStart(2, '0');
  return `${ano}-${mm}-${dd}`;
}

/** Letras do cabeçalho da semana, já na ordem do início configurado. */
export function letrasDaSemana(inicio: InicioSemana): string[] {
  return [...LETRAS_DIAS.slice(inicio), ...LETRAS_DIAS.slice(0, inicio)];
}

function comoDiaCalendario(data: DataCivil, diaSemana: number, doMes: boolean): DiaCalendario {
  return { ...data, chave: chaveData(data), diaSemana, doMes };
}

/**
 * Grade do mês com semanas completas (5 ou 6 linhas de 7 células).
 * A primeira célula é o início da primeira semana, que pode cair no mês anterior.
 */
export function gradeDoMes(ano: number, mes: number, inicio: InicioSemana): DiaCalendario[] {
  const recuo = (diaDaSemana({ ano, mes, dia: 1 }) - inicio + 7) % 7;
  const semanas = Math.ceil((recuo + diasNoMes(ano, mes)) / 7);
  const primeiraCelula = somarDias({ ano, mes, dia: 1 }, -recuo);

  return Array.from({ length: semanas * 7 }, (_, i) => {
    const data = somarDias(primeiraCelula, i);
    const diaSemana = (inicio + i) % 7;
    return comoDiaCalendario(data, diaSemana, data.mes === mes && data.ano === ano);
  });
}

/** Os sete dias da semana que contém `data`, a partir do início configurado. */
export function semanaDe(data: DataCivil, inicio: InicioSemana): DiaCalendario[] {
  const recuo = (diaDaSemana(data) - inicio + 7) % 7;
  const primeiro = somarDias(data, -recuo);
  return Array.from({ length: 7 }, (_, i) => {
    const dia = somarDias(primeiro, i);
    return comoDiaCalendario(dia, (inicio + i) % 7, true);
  });
}

/** Estação do hemisfério sul para o mês (0 = janeiro). Dez a fevereiro é verão. */
export function estacaoDoMes(mes: number): Estacao {
  const indice = Math.floor(((mes + 1) % 12) / 3);
  return ESTACOES_HEMISFERIO_SUL[indice];
}

const NOMES_DIAS_LONGOS = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
] as const;

/** Data por extenso com inicial maiúscula: "Segunda-feira, 28 de dezembro de 2026". */
export function dataPorExtenso(data: DataCivil): string {
  return `${NOMES_DIAS_LONGOS[diaDaSemana(data)]}, ${data.dia} de ${NOMES_MESES[data.mes].toLowerCase()} de ${data.ano}`;
}

/**
 * Número da semana ISO 8601 da semana que contém `data`. A semana é contada a partir do
 * início configurado, mas o número vem da quinta-feira contida nela (regra ISO).
 */
export function semanaIso(data: DataCivil, inicio: InicioSemana): number {
  const recuo = (diaDaSemana(data) - inicio + 7) % 7;
  const inicioDaSemana = somarDias(data, -recuo);
  const deslocamentoQuinta = inicio === 0 ? 4 : 3;
  const quinta = somarDias(inicioDaSemana, deslocamentoQuinta);
  const primeiroDoAno = Date.UTC(quinta.ano, 0, 1);
  const diaDoAno = (Date.UTC(quinta.ano, quinta.mes, quinta.dia) - primeiroDoAno) / 86_400_000 + 1;
  return Math.floor((diaDoAno - 1) / 7) + 1;
}
