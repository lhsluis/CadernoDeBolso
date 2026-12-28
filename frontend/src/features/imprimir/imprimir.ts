// Período e títulos da impressão. Funções puras, sem React.

import { diaDaSemana, NOMES_DIAS, NOMES_MESES, semanaDe, type InicioSemana } from '../../lib/calendario';
import { dataDeChave, faixaDoAno, faixaDoDia, faixaDoMes, faixaDaSemana, type Faixa } from '../caderno/periodos';

export type TipoImpressao = 'mes' | 'semana' | 'dia' | 'ano';

/** Orientação de cada folha (A4). Mês, semana e ano são paisagem; o dia é retrato. */
export const ORIENTACAO: Record<TipoImpressao, 'paisagem' | 'retrato'> = {
  mes: 'paisagem',
  semana: 'paisagem',
  dia: 'retrato',
  ano: 'paisagem',
};

export const ROTULO_TIPO: Record<TipoImpressao, string> = {
  mes: 'Mês',
  semana: 'Semana',
  dia: 'Dia',
  ano: 'Ano',
};

export function ehTipoImpressao(valor: string | null): valor is TipoImpressao {
  return valor === 'mes' || valor === 'semana' || valor === 'dia' || valor === 'ano';
}

/** Período que a impressão cobre: a data escolhida (AAAA-MM-DD) e o tipo. */
export function faixaImpressao(tipo: TipoImpressao, data: string, inicio: InicioSemana): Faixa {
  const civil = dataDeChave(data);
  switch (tipo) {
    case 'mes':
      return faixaDoMes(civil.ano, civil.mes, inicio);
    case 'semana':
      return faixaDaSemana(data, inicio);
    case 'ano':
      return faixaDoAno(civil.ano);
    case 'dia':
      return faixaDoDia(data);
  }
}

/** Título da folha: "Março de 2026", "Semana de 1 a 7 de março de 2026", "Terça, 3 de março de 2026", "2026". */
export function tituloImpressao(tipo: TipoImpressao, data: string, inicio: InicioSemana): string {
  const civil = dataDeChave(data);
  const mes = NOMES_MESES[civil.mes];
  switch (tipo) {
    case 'mes':
      return `${mes} de ${civil.ano}`;
    case 'ano':
      return String(civil.ano);
    case 'dia':
      return `${NOMES_DIAS[diaDaSemana(civil)]}, ${civil.dia} de ${mes.toLowerCase()} de ${civil.ano}`;
    case 'semana': {
      const dias = semanaDe(civil, inicio);
      const primeiro = dias[0];
      const ultimo = dias[6];
      const mesFim = NOMES_MESES[ultimo.mes].toLowerCase();
      const mesIni = NOMES_MESES[primeiro.mes].toLowerCase();
      return primeiro.mes === ultimo.mes
        ? `Semana de ${primeiro.dia} a ${ultimo.dia} de ${mesFim} de ${ultimo.ano}`
        : `Semana de ${primeiro.dia} de ${mesIni} a ${ultimo.dia} de ${mesFim} de ${ultimo.ano}`;
    }
  }
}
