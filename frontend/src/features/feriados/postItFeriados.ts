// Post-it de feriado: monta o texto que a página da direita mostra. Só leitura; nada vai ao servidor.
import { diaDaSemana, NOMES_MESES } from '../../lib/calendario';
import type { Feriado } from './feriados';

export interface PostItFeriado {
  id: string;
  /** "Feriado", "Ponto facultativo" ou "Feriado e ponto facultativo" (quando o dia tem os dois). */
  rotulo: string;
  /** Só na Semana: "Sex, 20 de novembro". */
  data?: string;
  /** Um nome por feriado do dia. Sem "(ponto facultativo)"; origem estadual vira "(estadual)". */
  nomes: string[];
}

const ABREVIACOES_DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;

/** Nome sem o tipo entre parênteses: "Carnaval (ponto facultativo)" vira "Carnaval". */
export function nomeParaPostIt(feriado: Feriado): string {
  const semTipo = feriado.nome.replace(/ \(.*\)$/, '');
  return feriado.origem === 'estadual' ? `${semTipo} (estadual)` : semTipo;
}

/** "Sex, 20 de novembro" a partir da chave AAAA-MM-DD. */
export function rotuloDataCurta(chave: string): string {
  const [ano, mes, dia] = chave.split('-').map(Number);
  const diaSemana = diaDaSemana({ ano, mes: mes - 1, dia });
  return `${ABREVIACOES_DIAS[diaSemana]}, ${dia} de ${NOMES_MESES[mes - 1].toLowerCase()}`;
}

/** Post-it de um dia com feriados, ou null quando o dia não tem nenhum. */
export function postItFeriado(chave: string, feriados: readonly Feriado[], comData: boolean): PostItFeriado | null {
  if (feriados.length === 0) return null;
  const temFeriado = feriados.some((feriado) => feriado.tipo === 'feriado');
  const temFacultativo = feriados.some((feriado) => feriado.tipo === 'facultativo');
  const rotulo = temFeriado && temFacultativo ? 'Feriado e ponto facultativo' : temFeriado ? 'Feriado' : 'Ponto facultativo';
  return {
    id: `feriado-${chave}`,
    rotulo,
    data: comData ? rotuloDataCurta(chave) : undefined,
    nomes: feriados.map(nomeParaPostIt),
  };
}
