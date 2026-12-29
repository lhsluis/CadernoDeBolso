import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearCsrfToken, getJson, sendJson, setUnauthorizedHandler } from './client';
import { notificacoesApi } from './notificacoes';
import { adesivosSoltosApi } from './adesivosSoltos';
import { ApiError } from './client';
import { apagarLeituraOffline, geracaoSessaoOffline, gravarLeitura, iniciarSessaoOffline, reiniciarLeituraOfflineParaTestes, usoOffline, zerarUsoOffline } from '../lib/leituraOffline';

// Respostas do servidor simuladas: a API (JSON) e o proxy do Synology (HTML) quando o container está parado.
function criarStorage() {
  const dados = new Map<string, string>();
  return {
    getItem: (chave: string) => dados.get(chave) ?? null,
    setItem: (chave: string, valor: string) => void dados.set(chave, valor),
    removeItem: (chave: string) => void dados.delete(chave),
  };
}

const T = Date.now();

describe('leitura com servidor com problema', () => {
  let fetchOriginal: typeof fetch;

  beforeEach(() => {
    (globalThis as { window?: unknown }).window = { localStorage: criarStorage() };
    reiniciarLeituraOfflineParaTestes();
    iniciarSessaoOffline(1);
    gravarLeitura('/colors', ['#ff0000'], geracaoSessaoOffline(), T + 1000);
    gravarLeitura('/categories', [], geracaoSessaoOffline(), T + 5000);
    fetchOriginal = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = fetchOriginal;
    delete (globalThis as { window?: unknown }).window;
  });

  it('proxy do Synology responde 503 com HTML: usa a cópia guardada', async () => {
    globalThis.fetch = vi.fn(async () => new Response('<html>Serviço indisponível</html>', { status: 503, headers: { 'content-type': 'text/html' } }));
    await expect(getJson('/colors')).resolves.toEqual(['#ff0000']);
    expect(usoOffline()).toBe(T + 1000);
  });

  it('proxy responde 502 e 504 com HTML: também usa a cópia', async () => {
    for (const status of [502, 504]) {
      reiniciarLeituraOfflineParaTestes();
      iniciarSessaoOffline(1);
      gravarLeitura('/colors', ['#ff0000'], geracaoSessaoOffline(), T + 1000);
      globalThis.fetch = vi.fn(async () => new Response('<html>erro</html>', { status, headers: { 'content-type': 'text/html' } }));
      await expect(getJson('/colors')).resolves.toEqual(['#ff0000']);
    }
  });

  it('503 em JSON da própria API (WEATHER_UNAVAILABLE) é erro normal, não usa a cópia', async () => {
    globalThis.fetch = vi.fn(
      async () => new Response(JSON.stringify({ error: { code: 'WEATHER_UNAVAILABLE', message: 'x' } }), { status: 503, headers: { 'content-type': 'application/json' } }),
    );
    const erro = await getJson('/colors').catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ApiError);
    expect((erro as ApiError).code).toBe('WEATHER_UNAVAILABLE');
    expect(usoOffline()).toBeNull();
  });

  it('sucesso de um caminho limpa só o aviso dele', async () => {
    globalThis.fetch = vi.fn(async () => new Response('<html>x</html>', { status: 503, headers: { 'content-type': 'text/html' } }));
    await getJson('/colors');
    await getJson('/categories');
    expect(usoOffline()).toBe(T + 1000);
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify(['#00ff00']), { status: 200, headers: { 'content-type': 'application/json' } }));
    await getJson('/colors');
    // Categorias ainda vêm da cópia: o aviso continua, com a data dela.
    expect(usoOffline()).toBe(T + 5000);
    zerarUsoOffline();
    expect(usoOffline()).toBeNull();
  });
});

describe('401 de um pedido de sessão anterior', () => {
  let fetchOriginal: typeof fetch;

  beforeEach(() => {
    (globalThis as { window?: unknown }).window = { localStorage: criarStorage() };
    reiniciarLeituraOfflineParaTestes();
    fetchOriginal = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = fetchOriginal;
    setUnauthorizedHandler(null);
    delete (globalThis as { window?: unknown }).window;
  });

  // Resposta 401 que só chega quando o teste liberar (simula rede lenta).
  function respostaAtrasada401() {
    let liberar: () => void = () => undefined;
    globalThis.fetch = vi.fn(
      () =>
        new Promise<Response>((resolver) => {
          liberar = () => resolver(new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: '' } }), { status: 401, headers: { 'Content-Type': 'application/json' } }));
        }),
    ) as unknown as typeof fetch;
    return () => liberar();
  }

  it('um 401 que chega depois da entrada de outra conta não derruba a sessão atual', async () => {
    iniciarSessaoOffline(1);
    const derrubar = vi.fn();
    setUnauthorizedHandler(derrubar);
    const liberar = respostaAtrasada401();
    const pedido = getJson('/categories').catch(() => null);
    iniciarSessaoOffline(2); // a conta 2 entra antes da resposta do pedido da conta 1
    liberar();
    await pedido;
    expect(derrubar).not.toHaveBeenCalled();
  });

  it('um 401 que chega depois da saída não apaga a leitura de quem entrou depois', async () => {
    iniciarSessaoOffline(1);
    const derrubar = vi.fn();
    setUnauthorizedHandler(derrubar);
    const liberar = respostaAtrasada401();
    const pedido = getJson('/categories').catch(() => null);
    apagarLeituraOffline(); // saída
    iniciarSessaoOffline(2);
    gravarLeitura('/colors', ['#00ff00'], geracaoSessaoOffline(), T + 9000);
    liberar();
    await pedido;
    expect(derrubar).not.toHaveBeenCalled();
    expect(usoOffline()).toBeNull();
  });

  it('um 401 da sessão atual continua derrubando (sessão expirada)', async () => {
    iniciarSessaoOffline(1);
    const derrubar = vi.fn();
    setUnauthorizedHandler(derrubar);
    const liberar = respostaAtrasada401();
    const pedido = getJson('/categories').catch(() => null);
    liberar();
    await pedido;
    expect(derrubar).toHaveBeenCalledTimes(1);
  });
});

describe('escrita atrasada e sessão trocada', () => {
  let fetchOriginal: typeof fetch;

  beforeEach(() => {
    clearCsrfToken();
    (globalThis as { window?: unknown }).window = { localStorage: criarStorage() };
    reiniciarLeituraOfflineParaTestes();
    fetchOriginal = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = fetchOriginal;
    setUnauthorizedHandler(null);
    delete (globalThis as { window?: unknown }).window;
  });

  it('403 de CSRF que chega depois da troca de conta não reenvia a escrita com a sessão nova', async () => {
    iniciarSessaoOffline(1);
    const chamadas: string[] = [];
    let liberarPost: () => void = () => undefined;
    globalThis.fetch = vi.fn((url: string | URL | Request, init?: RequestInit) => {
      const caminho = String(url);
      const metodo = init?.method ?? 'GET';
      chamadas.push(`${metodo} ${caminho}`);
      if (caminho.endsWith('/auth/csrf')) return Promise.resolve(new Response(JSON.stringify({ csrf_token: 'token-1' }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      return new Promise<Response>((resolver) => {
        liberarPost = () => resolver(new Response(JSON.stringify({ error: { code: 'CSRF_INVALID', message: '' } }), { status: 403, headers: { 'Content-Type': 'application/json' } }));
      });
    }) as unknown as typeof fetch;
    const pedido = sendJson('POST', '/activities', { title: 'Conta 1' }).then(
      () => 'ok',
      (erro: ApiError) => erro.code,
    );
    await new Promise((r) => setTimeout(r, 0));
    iniciarSessaoOffline(2); // a conta 2 entra antes da resposta 403 da conta 1
    liberarPost();
    expect(await pedido).toBe('SESSAO_TROCADA');
    expect(chamadas.filter((c) => c.startsWith('POST /api/v1/activities'))).toHaveLength(1);
  });

  it('token CSRF pedido antes da troca de conta não é guardado para a conta nova', async () => {
    iniciarSessaoOffline(1);
    let liberarCsrf: () => void = () => undefined;
    const chamadasCsrf: number[] = [];
    let n = 0;
    globalThis.fetch = vi.fn((url: string | URL | Request) => {
      const caminho = String(url);
      if (caminho.endsWith('/auth/csrf')) {
        chamadasCsrf.push(++n);
        const resposta = () => new Response(JSON.stringify({ csrf_token: `token-${n}` }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        // Só o primeiro pedido de token fica em voo (chega depois da troca de conta); os seguintes respondem na hora.
        if (n === 1) return new Promise<Response>((resolver) => (liberarCsrf = () => resolver(resposta())));
        return Promise.resolve(resposta());
      }
      return Promise.resolve(new Response(JSON.stringify({ id: 1 }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }) as unknown as typeof fetch;
    const primeiro = sendJson('POST', '/activities', { title: 'antiga' }).catch(() => null);
    await new Promise((r) => setTimeout(r, 0));
    iniciarSessaoOffline(2);
    liberarCsrf(); // token da sessão 1 chega depois da troca
    await primeiro;
    await new Promise((r) => setTimeout(r, 0));
    await sendJson('POST', '/activities', { title: 'nova' });
    // A conta 2 precisa de um token novo, não o da conta 1.
    expect(chamadasCsrf.length).toBe(2);
  });
});

describe('escritas do sino e dos adesivos soltos seguem a mesma proteção', () => {
  let fetchOriginal: typeof fetch;

  beforeEach(() => {
    (globalThis as { window?: unknown }).window = { localStorage: criarStorage() };
    reiniciarLeituraOfflineParaTestes();
    clearCsrfToken();
    fetchOriginal = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = fetchOriginal;
    delete (globalThis as { window?: unknown }).window;
  });

  for (const [nome, escrever] of [
    ['marcar lida no sino', () => notificacoesApi.marcarLida(3)],
    ['apagar notificação', () => notificacoesApi.apagar(3)],
    ['colar adesivo solto', () => adesivosSoltosApi.criar({ tipo: 'emoji', data: '2027-01-01', emoji: '⭐', regiao: 'pagina', x: 0.5, y: 0.5, tamanho: 'medio' } as never)],
  ] as const) {
    it(`${nome}: pedido que ainda espera o token CSRF não sai com a conta nova`, async () => {
      iniciarSessaoOffline(1);
      const chamadas: string[] = [];
      let liberarCsrf: () => void = () => undefined;
      globalThis.fetch = vi.fn((url: string | URL | Request, init?: RequestInit) => {
        const caminho = String(url);
        chamadas.push(`${init?.method ?? 'GET'} ${caminho}`);
        if (caminho.endsWith('/auth/csrf')) {
          return new Promise<Response>((resolver) => (liberarCsrf = () => resolver(new Response(JSON.stringify({ csrf_token: 't' }), { status: 200, headers: { 'Content-Type': 'application/json' } }))));
        }
        return Promise.resolve(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }) as unknown as typeof fetch;
      const pedido = escrever().then(() => 'ok', (erro: ApiError) => erro.code);
      await new Promise((r) => setTimeout(r, 0));
      iniciarSessaoOffline(2); // a conta 2 entra enquanto o pedido espera o token
      liberarCsrf();
      expect(await pedido).toBe('SESSAO_TROCADA');
      expect(chamadas.some((c) => c.startsWith('POST') || c.startsWith('PUT') || c.startsWith('PATCH') || c.startsWith('DELETE'))).toBe(false);
    });
  }
});
