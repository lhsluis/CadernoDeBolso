// Dados fictícios da página de amostra. Nada aqui vem do banco.
import { CORES_PRONTAS } from '../../components/cor/paleta';
import type { PrevisaoDia } from '../../components/caderno/clima';
import { chaveData, diasNoMes, semanaDe, somarDias, type DataCivil } from '../../lib/calendario';
import { ordenarItens } from '../../components/caderno/tipos';
import type { NotaDiario } from '../../components/caderno/diario/tipos';

/** Nota de exemplo: a amostra guarda o texto inteiro; a lista e os links recebem o trecho. */
export type NotaAmostra = Omit<NotaDiario, 'trecho'>;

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

const TITULOS_NOTA = [
  'Pão de queijo que deu certo',
  'Recado para a vizinha',
  'Lista de filmes para o inverno',
  'Chuva no caminho do trabalho',
  'Ideias para a horta',
  'Conversa com o pai',
  'Receita de bolo de fubá',
  'Consulta e exames',
  'Dia de faxina',
  'Caminhada na praia',
  'Livro que não consegui largar',
  'Saudade da casa da avó',
  'Aula de violão, de novo',
  'Plano para o fim de semana',
  'Gato que sumiu e voltou',
  'Feira com a família',
];

const TRECHOS_NOTA = [
  'Fui cedo à padaria e o pão saiu no ponto, crocante por fora e macio por dentro. Guardar a receita.',
  'Combinei com a vizinha de devolver a escada na quinta. Ela disse que tudo bem, mas que prefere sexta.',
  'Assisti três filmes da lista. O melhor foi o do cinema francês, que vou rever com calma num domingo.',
  'Choveu forte de manhã e o ônibus atrasou quase meia hora. Levei o guarda-chuva, que ficou inútil.',
  'Plantei manjericão e cebolinha nos vasos menores. A hortelã cresceu mais que eu esperava.',
  'Liguei para o pai depois do almoço. Falamos da obra da casa e ele riu quando contei do vazamento.',
  'Bolo de fubá com um pouco mais de canela e a metade do açúcar. Ficou ótimo para o café da tarde.',
  'Levei os exames antigos à consulta. A médica pediu um novo, para a semana que vem.',
  'Limpei a cozinha inteira e separei o que doar. Sobraram três sacolas para levar na sexta.',
  'Caminhei na praia até o fim da tarde. Muita gente pescando e um cachorro que queria brincar comigo.',
  'Terminei o capítulo sobre a viagem e não consegui dormir. Preciso ler mais cedo amanhã.',
  'Saudade da casa da avó, do quintal cheio de goiaba e do cheiro de café coado na hora.',
  'Peguei o violão de novo depois de semanas. Os dedos doeram, mas a primeira música saiu inteira.',
  'Sábado: mercado de manhã, almoço fora e um cochilo no sofá. Domingo, se o tempo ajudar, parque.',
  'O gato apareceu no telhado da vizinha depois de dois dias. Deixei a janela aberta e a comida no degrau.',
  'Comprei frutas, queijo e pão para a feira da família. Todo mundo levou alguma coisa para dividir.',
];

const TEXTO_LONGO_NOTA = [
  'Hoje foi um dia cheio, daqueles em que a agenda parece maior que as horas. Comecei cedo, com a reunião da equipe, e terminei tarde, revisando um texto que precisava ficar pronto antes do jantar.',
  'No meio do caminho consegui parar para um café. Sentei perto da janela e fiquei olhando a rua por uns dez minutos sem pensar em nada. Fazia tempo que eu não fazia isso.',
  'À tarde, a conversa com a Helena foi a melhor parte. Ela contou da mudança para a casa nova, do quintal com a figueira e dos planos de montar uma horta com as crianças do prédio.',
  'Anotei o que quero lembrar: pedir o orçamento do conserto da porta, ligar para a dentista na segunda, separar as fotos da viagem e levar os livros para a biblioteca do bairro.',
  'Não deu tempo de tudo, e tudo bem. O que ficou feito foi suficiente para eu sair do dia sem peso. Amanhã começo pela lista e deixo espaço para o imprevisto.',
  'Antes de dormir, reli o começo da semana e percebi que os dias bons costumam ter uma coisa pequena em comum: um momento sem tela, com alguém por perto.',
];

/** Notas de exemplo: três no dia de hoje (uma com título longo, uma com texto que passa da folha), quatro na semana e cerca de 42 espalhadas em vários meses. */
export function notasDeExemplo(hoje: DataCivil): NotaAmostra[] {
  const chaveHoje = chaveData(hoje);
  const notas: NotaAmostra[] = [
    {
      id: `${chaveHoje}-nota-1`,
      chave: chaveHoje,
      titulo: 'Conversa com a minha irmã sobre a viagem de março, o roteiro e quem fica com o cachorro',
      corpo: 'Ficou decidido: vamos de carro até a serra.\nA Bia leva o mapa e eu cuido das reservas.\nO cachorro fica com a vizinha.',
      criadaEm: new Date(hoje.ano, hoje.mes, hoje.dia, 9, 15).getTime(),
    },
    {
      id: `${chaveHoje}-nota-2`,
      chave: chaveHoje,
      titulo: 'Ideias para a horta',
      corpo: 'Plantar manjericão perto da janela.\nTestar a cebolinha nos vasos menores.',
      criadaEm: new Date(hoje.ano, hoje.mes, hoje.dia, 12, 40).getTime(),
    },
    {
      id: `${chaveHoje}-nota-3`,
      chave: chaveHoje,
      titulo: 'Dia cheio, mas bom',
      corpo: TEXTO_LONGO_NOTA.join('\n\n'),
      criadaEm: new Date(hoje.ano, hoje.mes, hoje.dia, 21, 5).getTime(),
    },
  ];

  const semanaHoje = semanaDe(hoje, 0);
  [0, 2, 4, 6].forEach((indice, k) => {
    const data = semanaHoje[indice];
    // Diário: só dias de hoje para trás (nada no futuro).
    if (!data || chaveData(data) >= chaveHoje) return;
    const chave = chaveData(data);
    notas.push({
      id: `${chave}-nota-semana-${k}`,
      chave,
      titulo: TITULOS_NOTA[(indice + k * 5) % TITULOS_NOTA.length],
      corpo: TRECHOS_NOTA[(indice * 3 + k) % TRECHOS_NOTA.length],
      criadaEm: new Date(data.ano, data.mes, data.dia, 18, k).getTime(),
    });
  });

  for (let k = 0; k < 42; k++) {
    // Dias anteriores a hoje, de um em um intervalo de 4 dias (a mais antiga cerca de 165 dias atrás).
    const data = somarDias(hoje, -(k * 4) - 1);
    const chave = chaveData(data);
    notas.push({
      id: `${chave}-nota-${k}`,
      chave,
      titulo: TITULOS_NOTA[k % TITULOS_NOTA.length],
      corpo: k % 5 === 0 ? TEXTO_LONGO_NOTA[k % TEXTO_LONGO_NOTA.length] : TRECHOS_NOTA[(k * 7) % TRECHOS_NOTA.length],
      criadaEm: new Date(data.ano, data.mes, data.dia, 8 + (k % 10), 30).getTime(),
    });
  }

  return notas;
}
