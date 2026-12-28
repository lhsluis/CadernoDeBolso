// Funções puras do post-it do tempo. Os dados chegam por props; nada aqui faz requisição.
// Os textos das dicas ficam em dicasClima.ts; aqui fica só a regra (condições e escolha).

import { DICAS, type CondicaoClima, type Dica } from './dicasClima';

/**
 * Previsão de um dia, no formato devolvido pela API (Open-Meteo, código WMO).
 * Os campos novos são opcionais: cópias offline antigas não os têm, e null quando a fonte não traz.
 */
export interface PrevisaoDia {
  /** AAAA-MM-DD. */
  date: string;
  min: number;
  max: number;
  /** Chance de chuva, 0 a 100. */
  rain_probability: number;
  /** Código WMO do tempo. */
  code: number;
  /** Resumo curto em português. */
  summary: string;
  /** Sensação térmica máxima e mínima, °C. */
  apparent_max?: number | null;
  apparent_min?: number | null;
  /** Umidade relativa média e mínima do dia, %. */
  humidity_mean?: number | null;
  humidity_min?: number | null;
  /** Índice UV máximo. */
  uv_max?: number | null;
  /** Volume de chuva do dia, mm. */
  precipitation_sum?: number | null;
  /** Rajada de vento máxima, km/h. */
  wind_gust_max?: number | null;
  /** AAAA-MM-DDTHH:MM no fuso da cidade. */
  sunrise?: string | null;
  sunset?: string | null;
}

export type GrupoTempo = 'sol' | 'parcial' | 'nublado' | 'neblina' | 'chuva' | 'tempestade' | 'neve';

/** Agrupa os códigos WMO nos desenhos do post-it. */
export function grupoDoTempo(codigo: number): GrupoTempo {
  if (codigo === 0) return 'sol';
  if (codigo === 1 || codigo === 2) return 'parcial';
  if (codigo === 3) return 'nublado';
  if (codigo === 45 || codigo === 48) return 'neblina';
  if (codigo >= 51 && codigo <= 67) return 'chuva';
  if (codigo >= 80 && codigo <= 82) return 'chuva';
  if (codigo >= 71 && codigo <= 77) return 'neve';
  if (codigo === 85 || codigo === 86) return 'neve';
  if (codigo >= 95 && codigo <= 99) return 'tempestade';
  return 'nublado';
}

/**
 * Limiares usados pelas condições. Fontes:
 * - umidade: abaixo de 30 % é estado de atenção e abaixo de 20 % é alerta (OMS/INMET).
 * - UV: 6 a 7 alto, 8 a 10 muito alto, 11 ou mais extremo (escala do Índice UV da OMS). Extremo entra em "muito alto".
 * - calor extremo (35 °C), vento forte (rajada de 50 km/h), chuva forte (10 mm no dia), frio (12 °C),
 *   frio intenso (5 °C), geada possível (3 °C na mínima), amplitude (12 °C) e abafado (umidade média de 70 %
 *   com máxima de 28 °C): limiares deste app, pensados para o clima brasileiro.
 */
export const LIMIARES = {
  calor: 30,
  calorExtremo: 35,
  frio: 12,
  frioIntenso: 5,
  geada: 3,
  amplitude: 12,
  umidadeAtencao: 30,
  umidadeAlerta: 20,
  abafadoUmidade: 70,
  abafadoMaxima: 28,
  uvAlto: 6,
  uvMuitoAlto: 8,
  chuvaProvavel: 50,
  chuvaForteMm: 10,
  ventoForteKmh: 50,
  amenoMin: 20,
  amenoMax: 28,
  amenoMinima: 12,
  amenoChuva: 30,
} as const;

/** Ordem de importância para escolher a dica útil: segurança primeiro. Menor índice = mais importante. */
const ORDEM: readonly CondicaoClima[] = [
  'trovoada',
  'calorExtremo',
  'umidadeMuitoBaixa',
  'ventoForte',
  'uvMuitoAlto',
  'chuvaForte',
  'geada',
  'chuvaProvavel',
  'frioIntenso',
  'calor',
  'abafado',
  'frio',
  'uvAlto',
  'garoa',
  'neblina',
  'amplitude',
  'porDoSol',
  'ameno',
  'geral',
];

/** Condições de risco: com alguma delas, a dica engraçada não pode minimizar o dia. */
const RISCO: ReadonlySet<CondicaoClima> = new Set([
  'trovoada',
  'calorExtremo',
  'umidadeMuitoBaixa',
  'ventoForte',
  'uvMuitoAlto',
  'chuvaForte',
  'geada',
  'frioIntenso',
]);

/** Condições que soam tranquilas demais para usar como piada quando há risco. */
const TRANQUILAS: ReadonlySet<CondicaoClima> = new Set(['ameno', 'porDoSol', 'geral']);

/** Quais condições aparecem nesta previsão. Campo ausente ou null nunca dispara condição. */
export function condicoesDoDia(dia: PrevisaoDia): CondicaoClima[] {
  const achadas: CondicaoClima[] = [];
  const { max, min } = dia;
  const umidadeMin = dia.humidity_min ?? null;
  const umidadeMedia = dia.humidity_mean ?? null;
  const uv = dia.uv_max ?? null;
  const rajada = dia.wind_gust_max ?? null;
  const chuvaMm = dia.precipitation_sum ?? null;
  const horaPorDoSol = dia.sunset ?? null;

  if (dia.code >= 95 && dia.code <= 99) achadas.push('trovoada');
  if (max >= LIMIARES.calorExtremo) achadas.push('calorExtremo');
  if (umidadeMin !== null && umidadeMin < LIMIARES.umidadeAtencao) achadas.push('umidadeMuitoBaixa');
  if (rajada !== null && rajada >= LIMIARES.ventoForteKmh) achadas.push('ventoForte');
  if (uv !== null && uv >= LIMIARES.uvMuitoAlto) achadas.push('uvMuitoAlto');
  if (chuvaMm !== null && chuvaMm >= LIMIARES.chuvaForteMm) achadas.push('chuvaForte');
  if (min <= LIMIARES.geada) achadas.push('geada');
  if (dia.rain_probability >= LIMIARES.chuvaProvavel) achadas.push('chuvaProvavel');
  if (min <= LIMIARES.frioIntenso) achadas.push('frioIntenso');
  if (max >= LIMIARES.calor && max < LIMIARES.calorExtremo) achadas.push('calor');
  if (umidadeMedia !== null && umidadeMedia >= LIMIARES.abafadoUmidade && max >= LIMIARES.abafadoMaxima) {
    achadas.push('abafado');
  }
  if (min <= LIMIARES.frio && min > LIMIARES.frioIntenso) achadas.push('frio');
  if (uv !== null && uv >= LIMIARES.uvAlto && uv < LIMIARES.uvMuitoAlto) achadas.push('uvAlto');
  if (dia.code >= 51 && dia.code <= 57) achadas.push('garoa');
  if (dia.code === 45 || dia.code === 48) achadas.push('neblina');
  if (max - min >= LIMIARES.amplitude) achadas.push('amplitude');
  const ceuAberto = dia.code >= 0 && dia.code <= 2;
  if (horaPorDoSol !== null && ceuAberto) achadas.push('porDoSol');
  if (
    max >= LIMIARES.amenoMin &&
    max <= LIMIARES.amenoMax &&
    min >= LIMIARES.amenoMinima &&
    dia.rain_probability < LIMIARES.amenoChuva &&
    ceuAberto
  ) {
    achadas.push('ameno');
  }
  if (achadas.length === 0) achadas.push('geral');
  return ORDEM.filter((condicao) => achadas.includes(condicao));
}

/** Semente estável (FNV-1a) para escolher sempre a mesma dica no mesmo dia e cidade. */
function semente(texto: string): number {
  let hash = 2166136261;
  for (let i = 0; i < texto.length; i += 1) {
    hash ^= texto.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Dia seguinte em AAAA-MM-DD (aritmética em UTC, sem fuso local). */
function diaSeguinte(data: string): string {
  const [ano, mes, dia] = data.split('-').map(Number);
  return new Date(Date.UTC(ano, mes - 1, dia + 1)).toISOString().slice(0, 10);
}

/** Dia anterior em AAAA-MM-DD (aritmética em UTC, sem fuso local). */
export function diaAnterior(data: string): string {
  const [ano, mes, dia] = data.split('-').map(Number);
  return new Date(Date.UTC(ano, mes - 1, dia - 1)).toISOString().slice(0, 10);
}

/** Início da cadeia de "não repetir": uma data fixa, para o resultado de um dia não depender de quando se olha. */
const ANCORA_REPETICAO = '2024-01-01';

/**
 * Índice da dica do dia dentro da lista. Percorre os dias desde a âncora: se a escolha de um dia for
 * igual à do dia anterior, anda uma posição. Assim a escolha de cada dia é fixa e não repete em sequência.
 */
function indiceDoDia(data: string, cidade: string, variante: number, tamanho: number, tipo: string): number {
  let anterior = -1;
  let dia = data < ANCORA_REPETICAO ? data : ANCORA_REPETICAO;
  while (dia <= data) {
    const base = semente(`${dia}|${cidade}|${variante}|${tipo}`) % tamanho;
    anterior = tamanho > 1 && base === anterior ? (base + 1) % tamanho : base;
    dia = diaSeguinte(dia);
  }
  return anterior;
}

export interface EscolhaDicas {
  /** Dica útil da condição mais importante do dia. Sempre presente. */
  util: Dica;
  /** Dica bem-humorada de alguma condição presente, ou null se não há piada segura para o dia. */
  humor: Dica | null;
  /** Há condição de risco (trovoada, calor extremo, umidade baixa, vento forte e outras). */
  risco: boolean;
  condicoes: CondicaoClima[];
}

/**
 * Escolhe as dicas do dia. Estável para a mesma data, cidade e variante; muda entre dias.
 * `variante` vem do botão "outra dica": 0 é a escolha padrão.
 */
export function escolherDicas(dia: PrevisaoDia, cidade: string | null, variante = 0): EscolhaDicas {
  const condicoes = condicoesDoDia(dia);
  const risco = condicoes.some((condicao) => RISCO.has(condicao));
  const cidadeChave = cidade ?? '';

  const condicaoUtil = condicoes[0];
  const listaUtil = DICAS.filter((dica) => dica.tipo === 'util' && dica.condicao === condicaoUtil);
  const util = listaUtil[indiceDoDia(dia.date, cidadeChave, variante, listaUtil.length, 'util')];

  let candidatasHumor = DICAS.filter(
    (dica) =>
      dica.tipo === 'humor' &&
      condicoes.includes(dica.condicao) &&
      (!risco || !TRANQUILAS.has(dica.condicao)),
  );
  const deOutraCondicao = candidatasHumor.filter((dica) => dica.condicao !== util.condicao);
  if (deOutraCondicao.length > 0) candidatasHumor = deOutraCondicao;
  const humor =
    candidatasHumor.length > 0
      ? candidatasHumor[
          indiceDoDia(dia.date, cidadeChave, variante, candidatasHumor.length, 'humor')
        ]
      : null;

  return { util, humor, risco, condicoes };
}
