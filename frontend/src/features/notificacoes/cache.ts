// Última lista do sino guardada no aparelho, só para leitura sem conexão.
// Regras: a lista tem o dono (usuarioId); outra conta não lê; uma resposta que chega depois de sair da conta
// (ou de trocar de conta) não é gravada. Mecanismo simples de propósito: a geração da sessão sobe a cada
// abrir e a cada sair, e quem grava confere a geração que tinha quando pediu os dados.
import type { ItemNotificacao } from '../../api/notificacoes';

export const CHAVE_NOTIFICACOES = 'caderno.notificacoes.v1';

interface Guardado {
  usuarioId: number;
  guardadoEm: number;
  itens: ItemNotificacao[];
}

let geracao = 0;
let usuarioAtual: number | null = null;

/** Início de sessão de uma conta (ao carregar o sino com um usuário conhecido). */
export function abrirSessaoDeNotificacoes(usuarioId: number): number {
  if (usuarioAtual !== usuarioId) geracao += 1;
  usuarioAtual = usuarioId;
  return geracao;
}

/** Saiu da conta: apaga a lista guardada e invalida as respostas que ainda estão a caminho. */
export function encerrarSessaoDeNotificacoes(): void {
  geracao += 1;
  usuarioAtual = null;
  try {
    localStorage.removeItem(CHAVE_NOTIFICACOES);
  } catch {
    // nada a apagar
  }
}

export function geracaoDaSessao(): number {
  return geracao;
}

/** Grava a lista da conta, se a sessão ainda for a mesma em que a resposta foi pedida. Devolve se gravou. */
export function guardarNotificacoes(usuarioId: number, geracaoDaRequisicao: number, itens: readonly ItemNotificacao[]): boolean {
  if (geracaoDaRequisicao !== geracao || usuarioAtual !== usuarioId) return false;
  try {
    const dados: Guardado = { usuarioId, guardadoEm: Date.now(), itens: [...itens] };
    localStorage.setItem(CHAVE_NOTIFICACOES, JSON.stringify(dados));
    return true;
  } catch {
    return false;
  }
}

/** Lista guardada, só se for desta conta. */
export function lerNotificacoesGuardadas(usuarioId: number): ItemNotificacao[] | null {
  try {
    const bruto = localStorage.getItem(CHAVE_NOTIFICACOES);
    if (!bruto) return null;
    const dados = JSON.parse(bruto) as Partial<Guardado>;
    if (dados.usuarioId !== usuarioId || !Array.isArray(dados.itens)) return null;
    return dados.itens;
  } catch {
    return null;
  }
}
