// Formulário de atividade <-> corpo da API. Funções puras: a validação segue as regras de api-contract.md.
import { diasNoMes } from '../../../lib/calendario';
import { contarCaracteres } from '../../../lib/textoCaracteres';
import { ehUmEmoji } from '../../../components/caderno/adesivos/util';
import type { Atividade, AtividadeCorpo, Frequencia, RecorrenciaCorpo } from '../../../api/types';

export type RepeticaoRascunho = 'nenhuma' | Frequencia;

export interface RascunhoAtividade {
  titulo: string;
  nota: string;
  /** AAAA-MM-DD. */
  data: string;
  /** HH:MM ou vazio (sem hora). Só com hora de início preenchida a hora de fim vale. */
  horaInicio: string;
  horaFim: string;
  /** AAAA-MM-DD ou vazio. Período de atividade que não repete. */
  dataFim: string;
  categoriaId: number | null;
  /** #rrggbb ou nulo (herda da categoria). */
  cor: string | null;
  /** Um emoji ou nulo (sem adesivo). */
  adesivo: string | null;
  repeticao: RepeticaoRascunho;
  /** Texto do campo, validado como inteiro de 1 a 52. */
  intervalo: string;
  /** 0 = domingo ... 6 = sábado. Só vale para semanal; vazio = dia de `data`. */
  diasSemana: number[];
  /** AAAA-MM-DD ou vazio (sem fim da repetição). */
  ate: string;
}

export type CampoRascunho = 'title' | 'note' | 'date' | 'start_time' | 'end_time' | 'end_date' | 'color' | 'sticker' | 'interval' | 'weekdays' | 'until';

export type ErrosRascunho = Partial<Record<CampoRascunho, string>>;

export type ResultadoRascunho = { ok: true; corpo: AtividadeCorpo } | { ok: false; erros: ErrosRascunho };

const TITULO_MAX = 120;
const NOTA_MAX = 2000;
const ADESIVO_BYTES_MAX = 64;
const PERIODO_MAX_DIAS = 366;
const INTERVALO_MAX = 52;
const REGEX_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const REGEX_DATA = /^(\d{4})-(\d{2})-(\d{2})$/;
const REGEX_COR = /^#[0-9a-fA-F]{6}$/;

export function rascunhoNovo(data: string, categoriaId: number | null = null): RascunhoAtividade {
  return {
    titulo: '',
    nota: '',
    data,
    horaInicio: '',
    horaFim: '',
    dataFim: '',
    categoriaId,
    cor: null,
    adesivo: null,
    repeticao: 'nenhuma',
    intervalo: '1',
    diasSemana: [],
    ate: '',
  };
}

/** Rascunho a partir de uma ocorrência. A data é a efetiva (item.date). */
export function rascunhoDeAtividade(item: Atividade): RascunhoAtividade {
  const rec = item.recurrence;
  return {
    titulo: item.title,
    nota: item.note,
    data: item.date,
    horaInicio: item.start_time ?? '',
    horaFim: item.end_time ?? '',
    dataFim: item.end_date ?? '',
    categoriaId: item.category_id,
    cor: item.own_color,
    adesivo: item.sticker ?? null,
    repeticao: rec ? rec.freq : 'nenhuma',
    intervalo: String(rec?.interval ?? 1),
    diasSemana: rec ? [...rec.weekdays] : [],
    ate: rec?.until ?? '',
  };
}

/** Data civil válida no formato AAAA-MM-DD. */
export function ehDataValida(texto: string): boolean {
  const m = REGEX_DATA.exec(texto);
  if (!m) return false;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  if (mes < 1 || mes > 12 || dia < 1) return false;
  return dia <= diasNoMes(ano, mes - 1);
}

/** Dias entre duas datas AAAA-MM-DD (b - a). */
export function diferencaEmDias(a: string, b: string): number {
  const ms = (texto: string) => {
    const [ano, mes, dia] = texto.split('-').map(Number);
    return Date.UTC(ano, mes - 1, dia);
  };
  return Math.round((ms(b) - ms(a)) / 86_400_000);
}

function minutos(hora: string): number {
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
}

/** Validação por campo, com as mesmas regras da API. Vazio = sem erros. */
export function validarRascunho(r: RascunhoAtividade): ErrosRascunho {
  const erros: ErrosRascunho = {};
  const titulo = r.titulo.trim();
  // Conta em code points, como a API (um emoji composto conta vários).
  if (titulo.length === 0) erros.title = 'Informe um título.';
  else if (contarCaracteres(titulo) > TITULO_MAX) erros.title = `Use no máximo ${TITULO_MAX} caracteres.`;

  if (contarCaracteres(r.nota) > NOTA_MAX) erros.note = `Use no máximo ${NOTA_MAX} caracteres.`;

  if (!ehDataValida(r.data)) erros.date = 'Informe uma data válida.';

  if (r.horaInicio !== '' && !REGEX_HORA.test(r.horaInicio)) erros.start_time = 'Use o formato HH:MM.';

  if (r.horaFim !== '') {
    if (!REGEX_HORA.test(r.horaFim)) erros.end_time = 'Use o formato HH:MM.';
    else if (r.horaInicio === '') erros.end_time = 'Informe a hora de início antes da hora de fim.';
    else if (REGEX_HORA.test(r.horaInicio) && r.dataFim === '' && minutos(r.horaFim) <= minutos(r.horaInicio))
      erros.end_time = 'O fim precisa ser depois do início.';
  }

  if (r.repeticao === 'nenhuma') {
    if (r.dataFim !== '') {
      if (!ehDataValida(r.dataFim)) erros.end_date = 'Informe uma data válida.';
      else if (ehDataValida(r.data)) {
        const dias = diferencaEmDias(r.data, r.dataFim);
        if (dias < 0) erros.end_date = 'A data final não pode ser antes do início.';
        else if (dias > PERIODO_MAX_DIAS) erros.end_date = `O período pode ter no máximo ${PERIODO_MAX_DIAS} dias.`;
      }
    }
  } else {
    if (r.dataFim !== '') erros.end_date = 'Atividade repetida não tem período.';
    const intervalo = Number(r.intervalo);
    if (!/^\d+$/.test(r.intervalo.trim()) || intervalo < 1 || intervalo > INTERVALO_MAX) erros.interval = `Use um número de 1 a ${INTERVALO_MAX}.`;
    if (r.diasSemana.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) erros.weekdays = 'Escolha dias da semana válidos.';
    if (r.ate !== '') {
      if (!ehDataValida(r.ate)) erros.until = 'Informe uma data válida.';
      else if (ehDataValida(r.data) && diferencaEmDias(r.data, r.ate) < 0) erros.until = 'A data "até" não pode ser antes do início.';
    }
  }

  if (r.cor !== null && !REGEX_COR.test(r.cor)) erros.color = 'Escolha uma cor válida.';

  if (r.adesivo !== null && !ehUmEmoji(r.adesivo)) erros.sticker = 'Use exatamente um emoji.';
  else if (r.adesivo !== null && new TextEncoder().encode(r.adesivo).length > ADESIVO_BYTES_MAX) erros.sticker = 'Adesivo grande demais.';

  return erros;
}

/** Corpo de POST/PATCH a partir do formulário. Só monta o corpo se não houver erros. */
export function rascunhoParaCorpo(r: RascunhoAtividade): ResultadoRascunho {
  const erros = validarRascunho(r);
  if (Object.keys(erros).length > 0) return { ok: false, erros };
  return { ok: true, corpo: corpoDoRascunho(r) };
}

/** Corpo a partir do rascunho, sem validar (quem chama valida antes, com as regras do seu modo). */
export function corpoDoRascunho(r: RascunhoAtividade): AtividadeCorpo {
  const repete = r.repeticao !== 'nenhuma';
  const corpo: AtividadeCorpo = {
    title: r.titulo.trim(),
    note: r.nota.trim(),
    date: r.data,
    end_date: repete || r.dataFim === '' ? null : r.dataFim,
    start_time: r.horaInicio === '' ? null : r.horaInicio,
    end_time: r.horaInicio !== '' && r.horaFim !== '' ? r.horaFim : null,
    category_id: r.categoriaId,
    color: r.cor === null ? null : r.cor.toLowerCase(),
    sticker: r.adesivo,
    recurrence: recorrenciaDoRascunho(r),
  };
  return corpo;
}

function recorrenciaDoRascunho(r: RascunhoAtividade): RecorrenciaCorpo | null {
  if (r.repeticao === 'nenhuma') return null;
  return {
    freq: r.repeticao,
    interval: Number(r.intervalo),
    weekdays: r.repeticao === 'weekly' ? [...new Set(r.diasSemana)].sort((a, b) => a - b) : [],
    until: r.ate === '' ? null : r.ate,
  };
}

/** Soma dias a uma data AAAA-MM-DD (dias civis, negativos voltam). */
export function somarDias(data: string, dias: number): string {
  const [ano, mes, dia] = data.split('-').map(Number);
  return new Date(Date.UTC(ano, mes - 1, dia + dias)).toISOString().slice(0, 10);
}
