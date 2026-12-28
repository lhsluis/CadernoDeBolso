// Feriados e pontos facultativos calculados localmente, sem serviço externo.
// Fontes: Lei 9.093/1995 (feriados nacionais: a lei fixa os feriados civis, e 20 de novembro é feriado
// nacional pela Lei 14.759/2023); pontos facultativos de Carnaval, Quarta-feira de Cinzas e Corpus Christi
// seguem a portaria anual do Ministério da Gestão e Inovação (Portaria MGI 11.460, de 29/12/2025, para 2026).
// O horário do ponto facultativo varia de ano para ano, então o app não afirma hora (ver a portaria do ano).
// Não mostramos transferências de data. Estaduais: ver estados.ts.

import { chaveData, somarDias, type DataCivil } from '../../lib/calendario';
import { feriadosEstaduais } from './estados';

export type TipoFeriado = 'feriado' | 'facultativo';
export type OrigemFeriado = 'nacional' | 'estadual';

export interface Feriado {
  /** Chave AAAA-MM-DD. */
  chave: string;
  nome: string;
  tipo: TipoFeriado;
  origem: OrigemFeriado;
}

/** Cidade como vem da API (city.region é o nome do estado). */
export interface CidadeFeriados {
  region: string;
  country: string;
}

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano). */
export function pascoa(ano: number): DataCivil {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return { ano, mes: mes - 1, dia };
}

const NACIONAIS_FIXOS: ReadonlyArray<readonly [number, number, string]> = [
  [0, 1, 'Confraternização Universal'],
  [3, 21, 'Tiradentes'],
  [4, 1, 'Dia do Trabalho'],
  [8, 7, 'Independência do Brasil'],
  [9, 12, 'Nossa Senhora Aparecida'],
  [10, 2, 'Finados'],
  [10, 15, 'Proclamação da República'],
  [10, 20, 'Dia Nacional de Zumbi e da Consciência Negra'],
  [11, 25, 'Natal'],
];

const ehBrasil = (pais: string): boolean => {
  const p = pais.trim().toLowerCase();
  return p === 'brasil' || p === 'brazil';
};

/**
 * Feriados e pontos facultativos de um ano.
 * - `cidade` null: só os nacionais (nenhuma cidade escolhida).
 * - país diferente de Brasil: lista vazia (feriados brasileiros não se aplicam).
 * - estaduais: só quando o país é Brasil e o estado é reconhecido (ver estados.ts).
 */
export function feriadosDoAno(ano: number, cidade: CidadeFeriados | null): Feriado[] {
  if (cidade && !ehBrasil(cidade.country)) return [];

  const lista: Feriado[] = [];
  const adicionar = (data: DataCivil, nome: string, tipo: TipoFeriado, origem: OrigemFeriado = 'nacional') => {
    lista.push({ chave: chaveData(data), nome, tipo, origem });
  };

  for (const [mes, dia, nome] of NACIONAIS_FIXOS) adicionar({ ano, mes, dia }, nome, 'feriado');

  const pascoaAno = pascoa(ano);
  adicionar(somarDias(pascoaAno, -2), 'Sexta-feira Santa', 'feriado');
  adicionar(somarDias(pascoaAno, -48), 'Carnaval (ponto facultativo)', 'facultativo');
  adicionar(somarDias(pascoaAno, -47), 'Carnaval (ponto facultativo)', 'facultativo');
  adicionar(somarDias(pascoaAno, -46), 'Quarta-feira de Cinzas (ponto facultativo)', 'facultativo');
  adicionar(somarDias(pascoaAno, 60), 'Corpus Christi (ponto facultativo)', 'facultativo');

  if (cidade) {
    for (const { mes, dia, nome } of feriadosEstaduais(cidade.region)) {
      adicionar({ ano, mes, dia }, nome, 'feriado', 'estadual');
    }
  }

  return lista.sort((a, b) => (a.chave < b.chave ? -1 : a.chave > b.chave ? 1 : 0));
}

/** Agrupa os feriados por chave AAAA-MM-DD (um dia pode ter mais de um). */
export function indiceFeriados(lista: readonly Feriado[]): Record<string, Feriado[]> {
  const indice: Record<string, Feriado[]> = {};
  for (const feriado of lista) (indice[feriado.chave] ??= []).push(feriado);
  return indice;
}

/** Texto para leitor de tela e para a faixa do dia: "Tiradentes; Carnaval (ponto facultativo)". */
export function rotuloFeriados(lista: readonly Feriado[]): string {
  return lista.map((feriado) => feriado.nome).join('; ');
}

/** Nome curto para a marca do mês e da semana (o primeiro da lista). */
export function nomeCurtoFeriado(feriado: Feriado): string {
  const semParenteses = feriado.nome.replace(/ \(.*\)$/, '');
  const LIMITE = 18;
  return semParenteses.length <= LIMITE ? semParenteses : `${semParenteses.slice(0, LIMITE).trimEnd()}…`;
}
