import { beforeEach, describe, expect, it } from 'vitest';
import { sincronizarComArmazenamento } from '../../lib/leituraOffline';
import type { ItemNotificacao } from '../../api/notificacoes';
import {
  abrirSessaoDeNotificacoes,
  encerrarSessaoDeNotificacoes,
  geracaoDaSessao,
  guardarNotificacoes,
  lerNotificacoesGuardadas,
} from './cache';

const item = (id: number): ItemNotificacao => ({
  id, activity_id: id, occurrence_date: '2027-03-10', day: '2027-03-10', start_time: '14:00', title: `T${id}`,
  color: '#a9c5a0', serie: false, fire_at: '2027-03-10T16:00:00+00:00', minutes_ago: 0, read: false,
});

// Ambiente de teste sem DOM: um armazenamento mínimo no lugar do localStorage do navegador.
const armazem = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (chave: string) => armazem.get(chave) ?? null,
    setItem: (chave: string, valor: string) => void armazem.set(chave, String(valor)),
    removeItem: (chave: string) => void armazem.delete(chave),
    clear: () => armazem.clear(),
    key: () => null,
    get length() {
      return armazem.size;
    },
  },
});

describe('cache do sino por usuário e sessão', () => {
  beforeEach(() => {
    localStorage.clear();
    encerrarSessaoDeNotificacoes();
  });

  it('a mesma conta lê o que guardou', () => {
    abrirSessaoDeNotificacoes(1);
    expect(guardarNotificacoes(1, geracaoDaSessao(), [item(7)])).toBe(true);
    expect(lerNotificacoesGuardadas(1)?.map((i) => i.id)).toEqual([7]);
  });

  it('outra conta no mesmo aparelho não vê a lista guardada', () => {
    abrirSessaoDeNotificacoes(1);
    guardarNotificacoes(1, geracaoDaSessao(), [item(7)]);
    expect(lerNotificacoesGuardadas(2)).toBeNull();
  });

  it('resposta atrasada depois de sair da conta não é gravada', () => {
    abrirSessaoDeNotificacoes(1);
    const geracaoDaRequisicao = geracaoDaSessao();
    encerrarSessaoDeNotificacoes();
    expect(guardarNotificacoes(1, geracaoDaRequisicao, [item(7)])).toBe(false);
    expect(lerNotificacoesGuardadas(1)).toBeNull();
  });

  it('resposta de um usuário que já não é o atual não é gravada', () => {
    abrirSessaoDeNotificacoes(1);
    const geracaoDaRequisicao = geracaoDaSessao();
    abrirSessaoDeNotificacoes(2);
    expect(guardarNotificacoes(1, geracaoDaRequisicao, [item(7)])).toBe(false);
  });

  it('sair apaga a lista guardada', () => {
    abrirSessaoDeNotificacoes(1);
    guardarNotificacoes(1, geracaoDaSessao(), [item(7)]);
    encerrarSessaoDeNotificacoes();
    expect(localStorage.length).toBe(0);
  });
});

describe('sino usa a mesma sessão do caderno', () => {
  beforeEach(() => {
    localStorage.clear();
    encerrarSessaoDeNotificacoes();
  });

  it('resposta do sino de outra conta, pedida antes de a aba trocar de conta, não é gravada', () => {
    abrirSessaoDeNotificacoes(1);
    const geracaoDaRequisicao = geracaoDaSessao();
    // Outra aba entrou com a conta 2: o armazenamento agora é dela e esta aba não tem mais a sessão 1.
    localStorage.setItem('caderno-de-bolso:leitura-offline:v1', JSON.stringify({ usuarioId: 2, itens: {} }));
    sincronizarComArmazenamento();
    expect(guardarNotificacoes(1, geracaoDaRequisicao, [item(7)])).toBe(false);
    expect(lerNotificacoesGuardadas(1)).toBeNull();
  });
});
