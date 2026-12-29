import { describe, expect, it } from 'vitest';
import { aplicarBadge } from './icone';

describe('marca no ícone do app', () => {
  it('mostra o total de não lidas quando há', async () => {
    const chamadas: Array<['set' | 'clear', number?]> = [];
    await aplicarBadge(
      { setAppBadge: async (n) => void chamadas.push(['set', n]), clearAppBadge: async () => void chamadas.push(['clear']) },
      3,
    );
    expect(chamadas).toEqual([['set', 3]]);
  });

  it('limpa a marca quando não há não lidas', async () => {
    const chamadas: string[] = [];
    await aplicarBadge({ setAppBadge: async () => void chamadas.push('set'), clearAppBadge: async () => void chamadas.push('clear') }, 0);
    expect(chamadas).toEqual(['clear']);
  });

  it('sem suporte, não faz nada e não quebra', async () => {
    await expect(aplicarBadge({}, 5)).resolves.toBeUndefined();
    await expect(aplicarBadge({}, 0)).resolves.toBeUndefined();
  });

  it('se o navegador recusar, a falha é engolida', async () => {
    await expect(aplicarBadge({ setAppBadge: async () => Promise.reject(new Error('negado')) }, 2)).resolves.toBeUndefined();
  });
});
