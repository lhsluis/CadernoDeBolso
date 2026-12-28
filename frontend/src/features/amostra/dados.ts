// Dados fictícios da página de amostra. Nada aqui vem do banco.
import { CORES_PRONTAS } from '../../components/cor/paleta';
import type { PrevisaoDia } from '../../components/caderno/clima';
import { chaveData, diasNoMes } from '../../lib/calendario';
import { ordenarItens } from '../../components/caderno/tipos';

export const CATEGORIAS = ['Pessoal', 'Trabalho', 'Saúde', 'Casa', 'Estudos'] as const;
export const REPETICOES = ['Não repete', 'Diariamente', 'Semanalmente', 'Mensalmente'] as const;

export interface Tarefa {
  id: string;
  titulo: string;
  /** Cor de fundo em hex (#rrggbb). */
  cor: string;
  /** Horário em HH:MM. Ausente quando a tarefa não tem hora. */
  horario?: string;
  /** Duração em minutos, usada para o tamanho do bloco na linha do dia. */
  duracao?: number;
  feita: boolean;
  categoria?: string;
  repetir?: string;
  nota?: string;
}

/** Tarefas indexadas pela chave AAAA-MM-DD. */
export type TarefasPorDia = Record<string, Tarefa[]>;

const TITULOS = [
  'Reunião com a equipe',
  'Regar as samambaias',
  'Pagar a conta de luz',
  'Ler dez páginas',
  'Passeio no parque',
  'Consulta de rotina',
  'Comprar pão e maçãs',
  'Entregar o relatório',
  'Aula de violão',
  'Café com uma amiga',
  'Trocar o filtro',
  'Organizar as fotos',
];

const DURACOES = [30, 45, 60, 90];

export const NOTA_AMOSTRA = 'Levar guarda-chuva: o céu prometeu sol de manhã e chuva à tarde.';
export const NOTA_SEMANA = 'Semana leve: deixar uma tarde livre para não fazer nada.';

/**
 * Gera tarefas de amostra para o ano inteiro, de forma determinística:
 * a mesma entrada sempre produz as mesmas tarefas.
 */
export function gerarTarefasDeAmostra(ano: number): TarefasPorDia {
  const tarefas: TarefasPorDia = {};

  for (let mes = 0; mes < 12; mes++) {
    for (let dia = 1; dia <= diasNoMes(ano, mes); dia++) {
      const quantidade = (mes * 7 + dia * 13) % 5;
      if (quantidade === 0) continue;

      const chave = chaveData({ ano, mes, dia });
      tarefas[chave] = Array.from({ length: quantidade }, (_, k) => {
        const comHorario = (dia + k) % 2 === 0;
        const hora = 8 + ((dia + k * 3) % 10);
        return {
          id: `${chave}-${k}`,
          titulo: TITULOS[(dia * 3 + mes + k) % TITULOS.length],
          cor: CORES_PRONTAS[(dia + mes + k) % CORES_PRONTAS.length].hex,
          horario: comHorario ? `${String(hora).padStart(2, '0')}:${k % 2 === 0 ? '00' : '30'}` : undefined,
          duracao: DURACOES[(dia + k) % DURACOES.length],
          feita: k === 0 && dia % 3 === 0,
        };
      });
    }
  }

  return tarefas;
}

/** Cinco tarefas de exemplo para o dia de hoje: duas com horário, três sem hora, uma concluída e um título longo. */
export function tarefasDeExemploHoje(chave: string): Tarefa[] {
  return [
    {
      id: `${chave}-h1`,
      titulo: 'Consulta de rotina',
      cor: '#bfe3d0',
      horario: '10:00',
      duracao: 45,
      feita: false,
      nota: 'Levar os exames antigos e a carteirinha.\nChegar dez minutos antes.',
    },
    { id: `${chave}-h2`, titulo: 'Aula de violão', cor: '#c9bfe0', horario: '18:30', duracao: 60, feita: false },
    { id: `${chave}-s1`, titulo: 'Regar as samambaias', cor: '#a9c5a0', feita: false, nota: 'Usar a água que sobrou do café.' },
    { id: `${chave}-s2`, titulo: 'Pagar a conta de luz', cor: '#c5d8f0', feita: true },
    {
      id: `${chave}-s3`,
      titulo: 'Revisar o planejamento anual com a família e definir as metas do próximo trimestre',
      cor: '#f3c6a8',
      feita: false,
    },
  ];
}

/** Ordena: primeiro as que têm horário (em ordem), depois as sem hora. */
export const ordenarTarefas = ordenarItens;

/** Cidade fictícia do post-it do tempo na amostra. */
export const CIDADE_AMOSTRA = 'Florianópolis';

const TEMPO_DE_AMOSTRA: { code: number; summary: string }[] = [
  { code: 0, summary: 'Sol o dia todo' },
  { code: 2, summary: 'Sol entre nuvens' },
  { code: 3, summary: 'Céu fechado' },
  { code: 61, summary: 'Chuva fraca à tarde' },
  { code: 45, summary: 'Neblina de manhã' },
  { code: 80, summary: 'Pancadas isoladas' },
  { code: 95, summary: 'Trovoadas à noite' },
];

/** Previsão fictícia e determinística para um dia (AAAA-MM-DD). */
export function previsaoDeAmostra(chave: string): PrevisaoDia {
  const dia = Number(chave.slice(8, 10));
  const mes = Number(chave.slice(5, 7));
  const tempo = TEMPO_DE_AMOSTRA[(dia + mes) % TEMPO_DE_AMOSTRA.length];
  const min = 13 + ((dia * 3 + mes) % 9);
  return {
    date: chave,
    min,
    max: min + 5 + ((dia + mes * 2) % 9),
    rain_probability: (dia * 17 + mes * 5) % 100,
    code: tempo.code,
    summary: tempo.summary,
  };
}

/** Dois post-its de exemplo para o dia de hoje. */
export function postItsDeExemploHoje(chave: string): { id: string; texto: string; cor: string; chave: string }[] {
  return [
    { id: `${chave}-p1`, texto: 'Ligar para a dentista e confirmar a consulta.', cor: '#f2de9b', chave },
    { id: `${chave}-p2`, texto: 'Comprar flores para a mesa da sala.', cor: '#e9b7be', chave },
  ];
}
