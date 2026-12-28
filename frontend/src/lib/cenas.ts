// Escolha da cena do cabeçalho: 2 cenas por estação. Avança a cada login e na primeira abertura de cada dia.
// Guarda só o índice e o dia (AAAA-MM-DD) em localStorage. Armazenamento bloqueado não quebra o caderno:
// nesse caso vale sempre a cena 0.

export const CENAS_POR_ESTACAO = 2;
/** Versão dos arquivos de cena. Mudar a arte muda a versão: o nome novo evita o cache de quem já viu a antiga. */
const VERSAO_CENAS = 'v6';
const CHAVE_ARMAZENAMENTO = 'caderno.cena';

export interface EstadoCena {
  indice: number;
  dia: string;
}

type Armazenamento = Pick<Storage, 'getItem' | 'setItem'>;

/** Dia local no formato AAAA-MM-DD. */
export function chaveDoDia(data: Date = new Date()): string {
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${data.getFullYear()}-${mes}-${dia}`;
}

/** Estado após o login: sempre avança uma cena. */
export function avancarPorLogin(estado: EstadoCena | null, dia: string): EstadoCena {
  const indice = estado ? (estado.indice + 1) % CENAS_POR_ESTACAO : 0;
  return { indice, dia };
}

/** Estado na abertura: avança só quando o dia mudou desde a última vez. */
export function avancarSeNovoDia(estado: EstadoCena | null, dia: string): EstadoCena {
  if (!estado) return { indice: 0, dia };
  if (estado.dia === dia) return estado;
  return { indice: (estado.indice + 1) % CENAS_POR_ESTACAO, dia };
}

/** Lê o estado salvo. Dado corrompido ou armazenamento indisponível devolvem null. */
export function lerEstado(armazenamento: Armazenamento | null): EstadoCena | null {
  try {
    const bruto = armazenamento?.getItem(CHAVE_ARMAZENAMENTO);
    if (!bruto) return null;
    const dados: unknown = JSON.parse(bruto);
    if (typeof dados !== 'object' || dados === null) return null;
    const { indice, dia } = dados as Record<string, unknown>;
    if (typeof indice !== 'number' || !Number.isInteger(indice) || indice < 0 || indice >= CENAS_POR_ESTACAO) return null;
    if (typeof dia !== 'string') return null;
    return { indice, dia };
  } catch {
    return null;
  }
}

function gravarEstado(armazenamento: Armazenamento | null, estado: EstadoCena): void {
  try {
    armazenamento?.setItem(CHAVE_ARMAZENAMENTO, JSON.stringify(estado));
  } catch {
    // Armazenamento bloqueado ou cheio: a cena volta a ser a mesma até o próximo acesso que funcionar.
  }
}

function armazenamentoPadrao(): Armazenamento | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Chamado ao concluir um login (senha, duas etapas, passkey ou cadastro). */
export function registrarLoginDeCena(
  armazenamento: Armazenamento | null = armazenamentoPadrao(),
  dia: string = chaveDoDia(),
): void {
  gravarEstado(armazenamento, avancarPorLogin(lerEstado(armazenamento), dia));
}

/** Índice da cena para esta abertura do caderno. Avança se for o primeiro acesso do dia. */
export function cenaDaSessao(
  armazenamento: Armazenamento | null = armazenamentoPadrao(),
  dia: string = chaveDoDia(),
): number {
  const atual = lerEstado(armazenamento);
  const proximo = avancarSeNovoDia(atual, dia);
  if (proximo !== atual) gravarEstado(armazenamento, proximo);
  return proximo.indice;
}

/**
 * Ponto de interesse de cada cena, como fração da largura do panorama (0 a 1). No celular, a caixa mostra
 * só um trecho da cena: esse ponto fica dentro do trecho visível.
 */
const FOCO_CELULAR: Record<string, number> = {
  'verao-1': 0.14,
  'verao-2': 0.1,
  'outono-1': 0.12,
  'outono-2': 0.15,
  'inverno-1': 0.2,
  'inverno-2': 0.12,
  'primavera-1': 0.14,
  'primavera-2': 0.14,
};

/**
 * Posição horizontal da imagem no celular (caixa 4:1 sobre o panorama 13:1: aparece 4/13 da largura).
 * Centraliza o ponto de interesse e fica dentro de 0% a 100%.
 */
export function posicaoCelular(estacao: string, indice: number): string {
  const foco = FOCO_CELULAR[`${estacao}-${indice + 1}`] ?? 0.5;
  const visivel = 4 / 13;
  const x = ((foco - visivel / 2) / (1 - visivel)) * 100;
  return `${Math.min(100, Math.max(0, Math.round(x * 10) / 10))}% 50%`;
}

/** Caminho do arquivo da cena. Fica em /assets/, coberto pelo cache de runtime do service worker. */
export function caminhoCena(estacao: string, indice: number): string {
  return `/assets/cenas/${estacao}-${indice + 1}-${VERSAO_CENAS}.webp`;
}
