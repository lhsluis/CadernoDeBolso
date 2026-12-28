// Corpos de PATCH: só os campos que mudaram em relação ao original. Funções puras.
import type { Atividade, AtividadeCorpo, AtividadeCorpoParcial, Recorrencia } from '../../../api/types';

const CAMPOS_SERIE = ['title', 'note', 'date', 'end_date', 'start_time', 'end_time', 'category_id', 'color', 'sticker', 'recurrence'] as const;
const CAMPOS_OCORRENCIA = ['title', 'note', 'date', 'start_time', 'end_time', 'color', 'sticker'] as const;

/** Corpo equivalente à série como o servidor a tem (cor = cor própria; nula herda). */
export function corpoDeAtividade(a: Atividade): AtividadeCorpo {
  return {
    title: a.title,
    note: a.note,
    date: a.date,
    end_date: a.end_date,
    start_time: a.start_time,
    end_time: a.end_time,
    category_id: a.category_id,
    color: a.own_color,
    sticker: a.sticker ?? null,
    recurrence: a.recurrence
      ? { freq: a.recurrence.freq, interval: a.recurrence.interval, weekdays: [...a.recurrence.weekdays], until: a.recurrence.until }
      : null,
  };
}

function normalizar(valor: unknown): unknown {
  if (valor && typeof valor === 'object' && 'freq' in valor) {
    const rec = valor as Recorrencia;
    return { ...rec, weekdays: [...rec.weekdays].sort((a, b) => a - b) };
  }
  return valor;
}

function iguais(a: unknown, b: unknown): boolean {
  return JSON.stringify(normalizar(a)) === JSON.stringify(normalizar(b));
}

/** Campos da série que diferem do original. */
export function diferencasDeSerie(original: AtividadeCorpo, novo: AtividadeCorpo): AtividadeCorpoParcial {
  const parcial: AtividadeCorpoParcial = {};
  for (const campo of CAMPOS_SERIE) {
    if (!iguais(original[campo], novo[campo])) Object.assign(parcial, { [campo]: novo[campo] });
  }
  return parcial;
}

export type CorpoOcorrencia = Partial<Pick<AtividadeCorpo, (typeof CAMPOS_OCORRENCIA)[number]>>;

/**
 * PATCH de uma ocorrência: só title, note, date, start_time, end_time e color, e só os que mudaram.
 * null em start_time, end_time ou color significa "herdar da série".
 */
export function corpoDeOcorrencia(original: Atividade, novo: AtividadeCorpo): CorpoOcorrencia {
  const atual: Record<(typeof CAMPOS_OCORRENCIA)[number], unknown> = {
    title: original.title,
    note: original.note,
    date: original.date,
    start_time: original.start_time,
    end_time: original.end_time,
    color: original.own_color,
    sticker: original.sticker ?? null,
  };
  const corpo: CorpoOcorrencia = {};
  for (const campo of CAMPOS_OCORRENCIA) {
    if (!iguais(atual[campo], novo[campo])) Object.assign(corpo, { [campo]: novo[campo] });
  }
  return corpo;
}
