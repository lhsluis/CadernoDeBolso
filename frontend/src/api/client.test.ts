import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getJson } from './client';
import { ApiError } from './client';
import { geracaoSessaoOffline, gravarLeitura, iniciarSessaoOffline, reiniciarLeituraOfflineParaTestes, usoOffline, zerarUsoOffline } from '../lib/leituraOffline';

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
