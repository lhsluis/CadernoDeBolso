// Descrição da repetição em português. Função pura.
import type { Recorrencia } from '../../../api/types';

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'] as const;

function listar(itens: readonly string[]): string {
  if (itens.length <= 1) return itens.join('');
  return `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;
}

/** AAAA-MM-DD -> DD/MM/AAAA. */
export function formatarDataCurta(data: string): string {
  const [ano, mes, dia] = data.split('-');
  return `${dia}/${mes}/${ano}`;
}

/** Ex.: "Toda segunda e quarta, até 30/06/2027". */
export function descreverRepeticao(rec: Pick<Recorrencia, 'freq' | 'interval' | 'weekdays' | 'until'>): string {
  const n = rec.interval;
  let base: string;
  switch (rec.freq) {
    case 'daily':
      base = n === 1 ? 'Todo dia' : `A cada ${n} dias`;
      break;
    case 'weekly': {
      const dias = [...new Set(rec.weekdays)].sort((a, b) => a - b).map((d) => DIAS[d]);
      const trecho = dias.length === 0 ? '' : ` ${listar(dias)}`;
      if (n === 1) {
        base = dias.length === 1 && dias[0] === 'domingo' ? 'Todo domingo' : dias.length === 0 ? 'Toda semana' : `Toda${trecho}`;
      } else {
        base = dias.length === 0 ? `A cada ${n} semanas` : `A cada ${n} semanas,${trecho}`;
      }
      break;
    }
    case 'monthly':
      base = n === 1 ? 'Todo mês' : `A cada ${n} meses`;
      break;
    case 'yearly':
      base = n === 1 ? 'Todo ano' : `A cada ${n} anos`;
      break;
  }
  return rec.until ? `${base}, até ${formatarDataCurta(rec.until)}` : base;
}
