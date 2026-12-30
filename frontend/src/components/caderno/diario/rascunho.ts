// Rascunho local das notas do diário: o que está sendo escrito fica salvo neste aparelho, por conta, até
// a nota ser salva, descartada ou apagada. Não é a nota: não aparece na lista nem vai para o servidor.
// - Uma chave por conta (o rascunho de uma conta nunca aparece para outra).
// - Só sai do aparelho quando a conta sai de propósito (apagarRascunhosDoDiario); sessão expirada não apaga.
// - Falha do localStorage não quebra nada: o rascunho simplesmente não é guardado.

export type AlvoRascunho = { tipo: 'nova'; chave: string } | { tipo: 'editar'; id: number };

export interface RascunhoDiario {
  titulo: string;
  corpo: string;
  /** Momento da última gravação (ms). */
  salvoEm: number;
}

/** Depois de 30 dias o rascunho é descartado (mesma validade da sessão). */
export const IDADE_MAXIMA_RASCUNHO_MS = 30 * 24 * 60 * 60 * 1000;
const PREFIXO = 'caderno-de-bolso:rascunho-diario:v1:';

export function chaveDoAlvo(alvo: AlvoRascunho): string {
  return alvo.tipo === 'nova' ? `nova:${alvo.chave}` : `editar:${alvo.id}`;
}

function chaveDaConta(usuarioId: number): string {
  return `${PREFIXO}${usuarioId}`;
}

type Mapa = Record<string, RascunhoDiario>;

function lerMapa(usuarioId: number): Mapa {
  try {
    const bruto = window.localStorage.getItem(chaveDaConta(usuarioId));
    if (!bruto) return {};
    const dados = JSON.parse(bruto) as unknown;
    return dados && typeof dados === 'object' ? (dados as Mapa) : {};
  } catch {
    return {};
  }
}

function gravarMapa(usuarioId: number, mapa: Mapa): void {
  try {
    if (Object.keys(mapa).length === 0) window.localStorage.removeItem(chaveDaConta(usuarioId));
    else window.localStorage.setItem(chaveDaConta(usuarioId), JSON.stringify(mapa));
  } catch {
    // Armazenamento cheio ou bloqueado: o rascunho não é guardado, sem erro na tela.
  }
  versao += 1;
  for (const ouvinte of ouvintes) ouvinte();
}

// Notificação para a tela (useSyncExternalStore): versão sobe a cada mudança.
let versao = 0;
const ouvintes = new Set<() => void>();

export function ouvirRascunhosDiario(ouvinte: () => void): () => void {
  ouvintes.add(ouvinte);
  return () => void ouvintes.delete(ouvinte);
}

export function versaoRascunhosDiario(): number {
  return versao;
}

/** Notas encerradas nesta página (salvas, descartadas ou apagadas): gravações atrasadas delas são ignoradas. */
const encerrados = new Set<string>();
const chaveEncerrada = (usuarioId: number, alvo: AlvoRascunho) => `${usuarioId}|${chaveDoAlvo(alvo)}`;

export function lerRascunhoDiario(usuarioId: number, alvo: AlvoRascunho, agora: number = Date.now()): RascunhoDiario | null {
  const mapa = lerMapa(usuarioId);
  const chave = chaveDoAlvo(alvo);
  const item = mapa[chave];
  if (!item || typeof item.titulo !== 'string' || typeof item.corpo !== 'string') return null;
  if (agora - item.salvoEm > IDADE_MAXIMA_RASCUNHO_MS) {
    delete mapa[chave];
    gravarMapa(usuarioId, mapa);
    return null;
  }
  return item;
}

/** Grava o que está na folha. Texto vazio apaga; nota já encerrada nesta página não grava. */
export function gravarRascunhoDiario(usuarioId: number, alvo: AlvoRascunho, dados: { titulo: string; corpo: string }, agora: number = Date.now()): void {
  if (encerrados.has(chaveEncerrada(usuarioId, alvo))) return;
  const titulo = dados.titulo.trim();
  const corpo = dados.corpo.trim();
  if (titulo === '' && corpo === '') {
    apagarRascunhoDiario(usuarioId, alvo);
    return;
  }
  const mapa = lerMapa(usuarioId);
  mapa[chaveDoAlvo(alvo)] = { titulo: dados.titulo, corpo: dados.corpo, salvoEm: agora };
  gravarMapa(usuarioId, mapa);
}

export function apagarRascunhoDiario(usuarioId: number, alvo: AlvoRascunho): void {
  const mapa = lerMapa(usuarioId);
  const chave = chaveDoAlvo(alvo);
  if (!(chave in mapa)) return;
  delete mapa[chave];
  gravarMapa(usuarioId, mapa);
}

/** Salva, descarta ou apaga a nota: o rascunho some e gravações atrasadas dela são ignoradas nesta página. */
export function encerrarRascunhoDiario(usuarioId: number, alvo: AlvoRascunho): void {
  encerrados.add(chaveEncerrada(usuarioId, alvo));
  apagarRascunhoDiario(usuarioId, alvo);
}

/** Abrir a nota de novo (nova ou editar) volta a aceitar gravações. */
export function reabrirRascunhoDiario(usuarioId: number, alvo: AlvoRascunho): void {
  encerrados.delete(chaveEncerrada(usuarioId, alvo));
}

/** Rascunhos de novas notas de um intervalo de dias (AAAA-MM-DD, inclusive), do mais antigo ao mais novo. */
export function rascunhosNovosNoIntervalo(usuarioId: number, from: string, to: string, agora: number = Date.now()): Array<{ chave: string; rascunho: RascunhoDiario }> {
  const mapa = lerMapa(usuarioId);
  return Object.entries(mapa)
    .filter(([chave, item]) => chave.startsWith('nova:') && item && agora - item.salvoEm <= IDADE_MAXIMA_RASCUNHO_MS)
    .map(([chave, rascunho]) => ({ chave: chave.slice('nova:'.length), rascunho }))
    .filter(({ chave }) => chave >= from && chave <= to)
    .sort((a, b) => a.chave.localeCompare(b.chave));
}

/** Sair da conta de propósito ou trocar de conta: apaga os rascunhos de todas as contas deste aparelho. */
export function apagarRascunhosDoDiario(): void {
  try {
    const storage = window.localStorage;
    const chaves: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const chave = storage.key(i);
      if (chave?.startsWith(PREFIXO)) chaves.push(chave);
    }
    for (const chave of chaves) storage.removeItem(chave);
  } catch {
    // Sem armazenamento, não há o que apagar.
  }
  encerrados.clear();
  versao += 1;
  for (const ouvinte of ouvintes) ouvinte();
}
