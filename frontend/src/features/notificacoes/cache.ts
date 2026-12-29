// Última lista do sino guardada no aparelho, só para leitura sem conexão.
// Usa a mesma sessão do caderno (lib/leituraOffline.ts): uma só geração e um só dono por aba. Assim a troca de
// conta feita por outra aba também vale aqui, e uma resposta que chega depois de sair ou de trocar de conta
// não é gravada.
import type { ItemNotificacao } from '../../api/notificacoes';
import { apagarLeituraOffline, geracaoSessaoOffline, iniciarSessaoOffline, usuarioSessaoOffline } from '../../lib/leituraOffline';

export const CHAVE_NOTIFICACOES = 'caderno.notificacoes.v1';

interface Guardado {
  usuarioId: number;
  guardadoEm: number;
  itens: ItemNotificacao[];
}

/** Início de sessão de uma conta (ao carregar o sino com um usuário conhecido). Devolve a geração. */
export function abrirSessaoDeNotificacoes(usuarioId: number): number {
  iniciarSessaoOffline(usuarioId);
  return geracaoSessaoOffline();
}

/** Saiu da conta: apaga as listas guardadas e invalida as respostas que ainda estão a caminho. */
export function encerrarSessaoDeNotificacoes(): void {
  apagarLeituraOffline();
  try {
    localStorage.removeItem(CHAVE_NOTIFICACOES);
  } catch {
    // nada a apagar
  }
}

export function geracaoDaSessao(): number {
  return geracaoSessaoOffline();
}

/** Grava a lista da conta, se a sessão ainda for a mesma em que a resposta foi pedida. Devolve se gravou. */
export function guardarNotificacoes(usuarioId: number, geracaoDaRequisicao: number, itens: readonly ItemNotificacao[]): boolean {
  if (geracaoDaRequisicao !== geracaoSessaoOffline() || usuarioSessaoOffline() !== usuarioId) return false;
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
