// Leitura offline: guarda o que o app já leu (atividades, post-its, categorias, cores, previsão e o usuário)
// para mostrar sem rede. Regras:
// - Um usuário por vez: ao entrar outra conta (ou sair), o que era de quem estava antes é apagado.
// - Só caminhos da lista GUARDAVEIS. Login, 2FA, passkeys, convites, CSRF, segredos e códigos de recuperação
//   nunca entram, porque não estão na lista (e a lista é a única porta de entrada).
// - Cada item tem a data da última atualização. Cópia com mais de 30 dias (a validade da sessão) é ignorada e apagada.
//   Passou do limite de tamanho, sai o mais antigo.
// - Respostas atrasadas: cada pedido guarda a "geração" da sessão quando começou; se a sessão mudou (saída,
//   entrada de outra conta, outra aba trocou de conta), a resposta é descartada e não grava nada.
// - Fica em localStorage (síncrono, simples de apagar). O service worker não guarda /api.
import type { User } from '../api/types';

const CHAVE = 'caderno-de-bolso:leitura-offline:v1';
/** Teto em caracteres do JSON guardado (localStorage tem cerca de 5 MB por origem). */
export const LIMITE_LEITURA_OFFLINE = 1_000_000;
/** Quantas notas completas do diário (abertas) ficam guardadas: as mais recentes. O corpo pesa, por isso o teto. */
export const LIMITE_NOTAS_DIARIO_OFFLINE = 10;
/** Validade de uma cópia: igual à da sessão (30 dias). */
export const IDADE_MAXIMA_LEITURA_MS = 30 * 24 * 60 * 60 * 1000;

interface Item {
  salvoEm: number;
  dados: unknown;
}

interface Guardado {
  usuarioId: number;
  itens: Record<string, Item>;
}

/** Usuário dono da leitura desta aba (null até entrar ou retomar a sessão). */
let usuarioAtual: number | null = null;
/** Sobe a cada mudança de sessão: respostas que começaram antes não gravam mais. */
let geracao = 0;
/** Cópias em uso nesta tela, por caminho: data de cada uma. Um sucesso limpa só o próprio caminho. */
const emUso = new Map<string, number>();
let ouvintesUso = new Set<() => void>();

/** Caminhos de leitura que podem ser guardados. Tudo fora desta lista fica de fora. */
export function caminhoGuardavel(caminho: string): boolean {
  if (caminho === '/auth/me') return true;
  if (caminho === '/categories' || caminho === '/colors' || caminho === '/weather/forecast') return true;
  if (caminho === '/diary' || caminho.startsWith('/diary?')) return true;
  return caminho.startsWith('/activities?') || caminho.startsWith('/notes?') || caminho.startsWith('/page-stickers?') || ehNotaDiario(caminho);
}

/** Nota completa do diário (/diary/<id>): a que foi aberta. */
export function ehNotaDiario(caminho: string): boolean {
  return /^\/diary\/\d+$/.test(caminho);
}

/** Conta dona desta aba (null sem sessão). Usada por outros caches offline (ex.: sino) para conferir o dono. */
export function usuarioSessaoOffline(): number | null {
  return usuarioAtual;
}

/** Geração atual da sessão. Guarde o valor antes de uma leitura e passe-o à gravação. */
export function geracaoSessaoOffline(): number {
  return geracao;
}

function vencido(salvoEm: number, agora: number): boolean {
  return agora - salvoEm > IDADE_MAXIMA_LEITURA_MS;
}

function lerGuardado(): Guardado | null {
  try {
    const bruto = window.localStorage.getItem(CHAVE);
    if (!bruto) return null;
    const dados = JSON.parse(bruto) as Guardado;
    return typeof dados?.usuarioId === 'number' && dados.itens ? dados : null;
  } catch {
    return null;
  }
}

function gravarGuardado(guardado: Guardado | null): void {
  try {
    if (guardado) window.localStorage.setItem(CHAVE, JSON.stringify(guardado));
    else window.localStorage.removeItem(CHAVE);
  } catch {
    // Armazenamento cheio ou bloqueado: a leitura offline simplesmente não é guardada.
  }
}

function notificarUso(): void {
  for (const ouvinte of ouvintesUso) ouvinte();
}

function tirarUso(): void {
  if (emUso.size === 0) return;
  emUso.clear();
  notificarUso();
}

/** Apaga a leitura guardada e esquece o usuário desta aba. Usado ao sair, ao trocar de conta e no 401. */
export function apagarLeituraOffline(): void {
  usuarioAtual = null;
  geracao += 1;
  gravarGuardado(null);
  tirarUso();
}

/**
 * Chamado ao entrar (login, cadastro, passkey, 2FA) e ao receber /auth/me. Se a conta mudou, apaga a leitura
 * da anterior e troca a geração (respostas da conta anterior deixam de gravar). A mesma conta mantém o que tinha.
 */
export function iniciarSessaoOffline(usuarioId: number): void {
  const guardado = lerGuardado();
  if (usuarioAtual !== usuarioId) geracao += 1;
  if (guardado && guardado.usuarioId !== usuarioId) gravarGuardado(null);
  usuarioAtual = usuarioId;
}

/**
 * Guarda o usuário que acabou de entrar (resposta do login, cadastro ou passkey). Sem isso, a casca só abre
 * offline depois de um GET de /auth/me; um recarregamento logo após o login, com a rede caindo antes da resposta,
 * ficava sem cópia. Usa a geração atual: se a sessão mudar antes, não grava.
 */
export function guardarUsuarioDoLogin(usuario: User, agora: number = Date.now()): void {
  gravarLeitura('/auth/me', usuario, geracaoSessaoOffline(), agora);
}

/**
 * Outra aba mudou a leitura guardada (evento storage): se o dono não é mais o desta aba, a aba adota o dono
 * atual (o do cookie de sessão compartilhado) ou fica sem dono. Respostas que começaram antes são descartadas.
 */
export function sincronizarComArmazenamento(): void {
  const dono = lerGuardado()?.usuarioId ?? null;
  if (dono === usuarioAtual) return;
  usuarioAtual = dono;
  geracao += 1;
  tirarUso();
}

/**
 * Guarda a resposta de um caminho GET (só se estiver na lista). Devolve false, sem gravar nada, quando:
 * o caminho não é guardável, a sessão mudou desde `geracaoInicial`, não há conta nesta aba, ou o navegador
 * guarda a leitura de outra conta (outra aba). Falhas de armazenamento são ignoradas.
 */
export function gravarLeitura(caminho: string, dados: unknown, geracaoInicial: number, agora: number = Date.now()): boolean {
  if (!caminhoGuardavel(caminho)) return false;
  if (geracaoInicial !== geracao) return false;
  if (caminho === '/auth/me') {
    const usuario = dados as User | null;
    if (!usuario || typeof usuario.id !== 'number') return false;
    iniciarSessaoOffline(usuario.id);
  }
  if (usuarioAtual === null) return false;

  const atual = lerGuardado();
  if (atual && atual.usuarioId !== usuarioAtual) return false;
  const guardado: Guardado = atual ?? { usuarioId: usuarioAtual, itens: {} };
  for (const [chave, item] of Object.entries(guardado.itens)) {
    if (vencido(item.salvoEm, agora)) delete guardado.itens[chave];
  }
  guardado.itens[caminho] = { salvoEm: agora, dados };
  // Notas completas: só as abertas mais recentes (o corpo pesa); as antigas saem antes de qualquer outra cópia.
  const notasAbertas = Object.entries(guardado.itens).filter(([chave]) => ehNotaDiario(chave)).sort(([, a], [, b]) => b.salvoEm - a.salvoEm);
  for (const [chave] of notasAbertas.slice(LIMITE_NOTAS_DIARIO_OFFLINE)) delete guardado.itens[chave];

  // Passou do limite: sai o item mais antigo (nunca o que acabou de ser gravado, se for o único).
  while (JSON.stringify(guardado).length > LIMITE_LEITURA_OFFLINE) {
    // Ordem de saída: notas completas do diário primeiro (são as mais pesadas), depois as cópias mais antigas.
    const antigos = Object.entries(guardado.itens)
      .filter(([chave]) => chave !== caminho)
      .sort(([chaveA, a], [chaveB, b]) => Number(ehNotaDiario(chaveB)) - Number(ehNotaDiario(chaveA)) || a.salvoEm - b.salvoEm);
    if (antigos.length === 0) {
      delete guardado.itens[caminho];
      break;
    }
    delete guardado.itens[antigos[0][0]];
  }
  gravarGuardado(guardado);
  return true;
}

/** Apaga as cópias com mais de 30 dias. */
export function podarLeituraVencida(agora: number = Date.now()): void {
  const guardado = lerGuardado();
  if (!guardado) return;
  const chaves = Object.keys(guardado.itens);
  const vencidas = chaves.filter((chave) => vencido(guardado.itens[chave].salvoEm, agora));
  if (vencidas.length === 0) return;
  for (const chave of vencidas) delete guardado.itens[chave];
  gravarGuardado(Object.keys(guardado.itens).length ? guardado : null);
}

/**
 * Lê um caminho guardado (cópia com até 30 dias). Sem usuário nesta aba, adota o dono da leitura guardada
 * (abertura offline). Devolve null quando não há nada para o usuário atual.
 */
export function lerLeitura(caminho: string, agora: number = Date.now()): { dados: unknown; salvoEm: number } | null {
  if (!caminhoGuardavel(caminho)) return null;
  const guardado = lerGuardado();
  if (!guardado) return null;
  if (usuarioAtual === null) usuarioAtual = guardado.usuarioId;
  if (guardado.usuarioId !== usuarioAtual) return null;
  const item = guardado.itens[caminho];
  if (!item || vencido(item.salvoEm, agora)) return null;
  return { dados: item.dados, salvoEm: item.salvoEm };
}

/** Data mais antiga entre as cópias válidas guardadas (ou null). */
export function dataMaisAntigaLeitura(agora: number = Date.now()): number | null {
  const guardado = lerGuardado();
  if (!guardado) return null;
  const datas = Object.values(guardado.itens)
    .filter((item) => !vencido(item.salvoEm, agora))
    .map((item) => item.salvoEm);
  return datas.length ? Math.min(...datas) : null;
}

/** Data da última atualização de qualquer cópia válida (ou null). */
export function ultimaAtualizacaoLeitura(agora: number = Date.now()): number | null {
  const guardado = lerGuardado();
  if (!guardado) return null;
  const datas = Object.values(guardado.itens)
    .filter((item) => !vencido(item.salvoEm, agora))
    .map((item) => item.salvoEm);
  return datas.length ? Math.max(...datas) : null;
}

/** Esta tela está mostrando a cópia guardada deste caminho (salva em `salvoEm`). */
export function marcarUsoOffline(caminho: string, salvoEm: number): void {
  if (emUso.get(caminho) === salvoEm) return;
  emUso.set(caminho, salvoEm);
  notificarUso();
}

/** O servidor respondeu bem a este caminho: ele deixa de estar em uso (os outros continuam). */
export function limparUsoOffline(caminho: string): void {
  if (!emUso.delete(caminho)) return;
  notificarUso();
}

/** Zera o uso de todos os caminhos (antes de uma releitura geral: caminhos fora da tela não prendem o aviso). */
export function zerarUsoOffline(): void {
  tirarUso();
}

/** Data mais antiga entre as cópias em uso nesta tela, ou null se nenhuma. */
export function usoOffline(): number | null {
  if (emUso.size === 0) return null;
  return Math.min(...emUso.values());
}

/** Assina mudanças do uso offline. Devolve a função que solta a assinatura. */
export function assinarUsoOffline(ouvinte: () => void): () => void {
  ouvintesUso.add(ouvinte);
  return () => {
    ouvintesUso.delete(ouvinte);
  };
}

/** Só para testes: zera o estado em memória. */
export function reiniciarLeituraOfflineParaTestes(): void {
  usuarioAtual = null;
  geracao = 0;
  emUso.clear();
  ouvintesUso = new Set();
}
