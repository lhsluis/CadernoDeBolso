import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { User } from '../api/types';
import {
  apagarLeituraOffline,
  caminhoGuardavel,
  geracaoSessaoOffline,
  gravarLeitura,
  guardarUsuarioDoLogin,
  iniciarSessaoOffline,
  LIMITE_LEITURA_OFFLINE,
  lerLeitura,
  limparUsoOffline,
  marcarUsoOffline,
  podarLeituraVencida,
  reiniciarLeituraOfflineParaTestes,
  sincronizarComArmazenamento,
  ultimaAtualizacaoLeitura,
  usoOffline,
  zerarUsoOffline,
} from './leituraOffline';

// Armazenamento em memória no lugar do localStorage do navegador (o teste roda em node).
function criarStorage() {
  const dados = new Map<string, string>();
  return {
    getItem: (chave: string) => dados.get(chave) ?? null,
    setItem: (chave: string, valor: string) => void dados.set(chave, valor),
    removeItem: (chave: string) => void dados.delete(chave),
    get tamanho() {
      return dados.size;
    },
  };
}

const T = Date.now();
const gravar = (caminho: string, dados: unknown, agora: number = Date.now()) => gravarLeitura(caminho, dados, geracaoSessaoOffline(), agora);

const usuario = (id: number) => ({ id, email: `u${id}@example.com`, first_name: 'Ana', last_name: '', is_admin: false });

describe('caminhoGuardavel', () => {
  it('aceita só leituras do caderno e o usuário', () => {
    expect(caminhoGuardavel('/auth/me')).toBe(true);
    expect(caminhoGuardavel('/activities?from=2026-01-01&to=2026-12-31')).toBe(true);
    expect(caminhoGuardavel('/notes?from=2026-01-01&to=2026-01-07')).toBe(true);
    expect(caminhoGuardavel('/page-stickers?tipo=semana&data=2026-03-05')).toBe(true);
    expect(caminhoGuardavel('/categories')).toBe(true);
    expect(caminhoGuardavel('/colors')).toBe(true);
    expect(caminhoGuardavel('/weather/forecast')).toBe(true);
  });

  it('aceita as notas do diário: a lista, o intervalo e cada nota aberta', () => {
    expect(caminhoGuardavel('/diary')).toBe(true);
    expect(caminhoGuardavel('/diary?from=2026-01-01&to=2026-01-07')).toBe(true);
    expect(caminhoGuardavel('/diary/12')).toBe(true);
    expect(caminhoGuardavel('/diary/abc')).toBe(false);
  });

  it('nunca aceita login, 2FA, passkeys, convites, CSRF, segredos ou códigos de recuperação', () => {
    for (const caminho of [
      '/auth/csrf',
      '/auth/capabilities',
      '/auth/passkeys',
      '/auth/2fa/setup',
      '/auth/login',
      '/invites',
      '/activities/12',
      '/activities/search?q=x',
      '/weather/cities?q=sao',
    ]) {
      expect(caminhoGuardavel(caminho), caminho).toBe(false);
    }
  });
});

describe('leitura offline por usuário', () => {
  let storage: ReturnType<typeof criarStorage>;

  beforeEach(() => {
    storage = criarStorage();
    (globalThis as { window?: unknown }).window = { localStorage: storage };
    reiniciarLeituraOfflineParaTestes();
  });

  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it('guarda o usuário e as leituras com a data, e devolve ao ler', () => {
    gravar('/auth/me', usuario(1), T + 1000);
    gravar('/categories', [{ id: 1, name: 'Casa' }], T + 2000);
    expect(lerLeitura('/categories')).toEqual({ dados: [{ id: 1, name: 'Casa' }], salvoEm: T + 2000 });
    expect(ultimaAtualizacaoLeitura()).toBe(T + 2000);
  });

  it('o login já deixa o usuário guardado: a casca abre offline sem esperar a primeira leitura de /auth/me', () => {
    // Resposta do login (não há GET de /auth/me ainda). Se o recarregamento seguinte cair antes da sua
    // resposta, a casca só abre com o usuário guardado aqui.
    iniciarSessaoOffline(7);
    guardarUsuarioDoLogin(usuario(7) as User, T);
    expect(lerLeitura('/auth/me', T)).toEqual({ dados: usuario(7), salvoEm: T });
  });

  it('ao entrar outra conta, apaga a leitura da anterior', () => {
    gravar('/auth/me', usuario(1), T + 1000);
    gravar('/colors', ['#ff0000'], T + 1000);
    iniciarSessaoOffline(2);
    expect(storage.tamanho).toBe(0);
    expect(lerLeitura('/colors')).toBeNull();
  });

  it('o mesmo usuário mantém o que já tinha', () => {
    gravar('/auth/me', usuario(1), T + 1000);
    gravar('/colors', ['#ff0000'], T + 1000);
    iniciarSessaoOffline(1);
    expect(lerLeitura('/colors')?.dados).toEqual(['#ff0000']);
  });

  it('apagar tira tudo do navegador', () => {
    gravar('/auth/me', usuario(1), T + 1000);
    gravar('/notes?from=a&to=b', [], T + 1000);
    apagarLeituraOffline();
    expect(storage.tamanho).toBe(0);
    expect(lerLeitura('/notes?from=a&to=b')).toBeNull();
  });

  it('abertura sem rede adota o usuário guardado', () => {
    gravar('/auth/me', usuario(7), T + 1000);
    reiniciarLeituraOfflineParaTestes();
    expect(lerLeitura('/auth/me')?.dados).toEqual(usuario(7));
  });

  it('sem usuário nesta aba, não grava nada', () => {
    gravar('/categories', [], T + 1000);
    expect(storage.tamanho).toBe(0);
  });

  it('nunca grava caminhos fora da lista', () => {
    gravar('/auth/me', usuario(1), T + 1000);
    gravar('/auth/passkeys', { passkeys: [{ id: 1 }] }, T + 1000);
    expect(lerLeitura('/auth/passkeys')).toBeNull();
    expect(storage.getItem('caderno-de-bolso:leitura-offline:v1')).not.toContain('passkeys');
  });

  it('passou do limite, sai o item mais antigo', () => {
    gravar('/auth/me', usuario(1), T + 1);
    const grande = 'x'.repeat(LIMITE_LEITURA_OFFLINE / 3);
    gravar('/activities?from=a&to=b', grande, T + 10);
    gravar('/activities?from=c&to=d', grande, T + 20);
    gravar('/activities?from=e&to=f', grande, T + 30);
    expect(lerLeitura('/activities?from=a&to=b')).toBeNull();
    expect(lerLeitura('/activities?from=e&to=f')?.salvoEm).toBe(T + 30);
    expect(storage.getItem('caderno-de-bolso:leitura-offline:v1')!.length).toBeLessThanOrEqual(LIMITE_LEITURA_OFFLINE);
  });
});

describe('revisão: respostas atrasadas, duas abas e validade', () => {
  let storage: ReturnType<typeof criarStorage>;

  beforeEach(() => {
    storage = criarStorage();
    (globalThis as { window?: unknown }).window = { localStorage: storage };
    reiniciarLeituraOfflineParaTestes();
  });

  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it('resposta que começou antes da saída não é gravada', () => {
    gravarLeitura('/auth/me', usuario(1), geracaoSessaoOffline(), 1000);
    const geracaoAntiga = geracaoSessaoOffline();
    apagarLeituraOffline();
    expect(gravarLeitura('/colors', ['#ff0000'], geracaoAntiga, 2000)).toBe(false);
    expect(storage.tamanho).toBe(0);
  });

  it('resposta de A que chega depois da entrada de B não entra na leitura de B', () => {
    gravarLeitura('/auth/me', usuario(1), geracaoSessaoOffline(), 1000);
    const geracaoDeA = geracaoSessaoOffline();
    iniciarSessaoOffline(2);
    expect(gravarLeitura('/categories', [{ id: 9, name: 'da A' }], geracaoDeA, 2000)).toBe(false);
    expect(lerLeitura('/categories')).toBeNull();
  });

  it('outra aba trocou de conta: a aba que ainda está em A não grava por cima de B', () => {
    gravarLeitura('/auth/me', usuario(1), geracaoSessaoOffline(), 1000);
    const geracaoDaAba = geracaoSessaoOffline();
    // Outra aba entrou como B e gravou a própria leitura.
    storage.setItem('caderno-de-bolso:leitura-offline:v1', JSON.stringify({ usuarioId: 2, itens: { '/colors': { salvoEm: 5, dados: ['#00ff00'] } } }));
    sincronizarComArmazenamento();
    expect(gravarLeitura('/colors', ['#ff0000'], geracaoDaAba, 2000)).toBe(false);
    const guardado = JSON.parse(storage.getItem('caderno-de-bolso:leitura-offline:v1')!);
    expect(guardado.usuarioId).toBe(2);
    expect(guardado.itens['/colors'].dados).toEqual(['#00ff00']);
  });

  it('outra aba saiu: esta aba para de gravar até entrar de novo', () => {
    gravarLeitura('/auth/me', usuario(1), geracaoSessaoOffline(), 1000);
    const geracaoDaAba = geracaoSessaoOffline();
    storage.removeItem('caderno-de-bolso:leitura-offline:v1');
    sincronizarComArmazenamento();
    expect(gravarLeitura('/colors', ['#ff0000'], geracaoDaAba, 2000)).toBe(false);
    expect(storage.tamanho).toBe(0);
  });

  it('cópia com mais de 30 dias não é lida e sai do navegador', () => {
    const trintaUmDias = 31 * 24 * 60 * 60 * 1000;
    const agora = Date.now();
    gravarLeitura('/auth/me', usuario(1), geracaoSessaoOffline(), agora - trintaUmDias);
    gravarLeitura('/colors', ['#ff0000'], geracaoSessaoOffline(), agora - trintaUmDias);
    gravarLeitura('/categories', [], geracaoSessaoOffline(), agora - 1000);
    expect(lerLeitura('/colors', agora)).toBeNull();
    expect(lerLeitura('/categories', agora)).not.toBeNull();
    podarLeituraVencida(agora);
    const guardado = JSON.parse(storage.getItem('caderno-de-bolso:leitura-offline:v1')!);
    expect(Object.keys(guardado.itens)).toEqual(['/categories']);
  });

  it('a data de uso é a mais antiga, não a mais recente', () => {
    gravarLeitura('/auth/me', usuario(1), geracaoSessaoOffline(), 1000);
    gravarLeitura('/colors', ['#ff0000'], geracaoSessaoOffline(), 9000);
    marcarUsoOffline('/colors', 9000);
    marcarUsoOffline('/notes?x', 4000);
    expect(usoOffline()).toBe(4000);
  });
});

describe('uso offline por caminho', () => {
  beforeEach(() => {
    reiniciarLeituraOfflineParaTestes();
  });

  it('cada caminho guarda a sua data; o aviso usa a mais antiga', () => {
    marcarUsoOffline('/colors', 1000);
    marcarUsoOffline('/categories', 2000);
    expect(usoOffline()).toBe(1000);
    limparUsoOffline('/colors');
    expect(usoOffline()).toBe(2000);
    limparUsoOffline('/categories');
    expect(usoOffline()).toBeNull();
  });

  it('zerar antes de uma releitura geral tira caminhos que não estão mais na tela', () => {
    marcarUsoOffline('/activities?from=a&to=b', 1000);
    zerarUsoOffline();
    expect(usoOffline()).toBeNull();
  });
});

describe('notas do diário offline', () => {
  let storage: ReturnType<typeof criarStorage>;

  beforeEach(() => {
    storage = criarStorage();
    (globalThis as { window?: unknown }).window = { localStorage: storage };
    reiniciarLeituraOfflineParaTestes();
    iniciarSessaoOffline(1);
  });

  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it('guarda só as notas abertas mais recentes', () => {
    for (let id = 1; id <= 12; id++) gravar(`/diary/${id}`, { id, body: 'x' }, T + id);
    expect(lerLeitura('/diary/12', T + 100)).not.toBeNull();
    expect(lerLeitura('/diary/1', T + 100)).toBeNull();
    expect(lerLeitura('/diary/2', T + 100)).toBeNull();
    expect(lerLeitura('/diary/3', T + 100)).not.toBeNull();
  });

  it('sem espaço, sai primeiro a nota aberta e não a lista de resumos', () => {
    gravar('/activities?from=2026-01-01&to=2026-12-31', { itens: 'a' }, T);
    gravar('/diary', [{ id: 1 }], T + 1);
    gravar('/diary/1', { body: 'x'.repeat(LIMITE_LEITURA_OFFLINE - 2000) }, T + 2);
    gravar('/diary/2', { body: 'y'.repeat(5000) }, T + 3);
    expect(lerLeitura('/diary', T + 4)).not.toBeNull();
    expect(lerLeitura('/activities?from=2026-01-01&to=2026-12-31', T + 4)).not.toBeNull();
  });
});
