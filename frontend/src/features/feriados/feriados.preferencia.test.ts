import { afterEach, describe, expect, it, vi } from 'vitest';
import { gravarPreferenciaFeriados, lerPreferenciaFeriados } from './preferencia';
import { nomeCurtoFeriado } from './feriados';

afterEach(() => vi.unstubAllGlobals());

describe('preferência de feriados', () => {
  it('ligado por padrão', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
    expect(lerPreferenciaFeriados(7)).toBe(true);
  });

  it('grava e lê por conta', () => {
    const guardado = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => guardado.get(k) ?? null,
      setItem: (k: string, v: string) => void guardado.set(k, v),
    });
    gravarPreferenciaFeriados(7, false);
    expect(lerPreferenciaFeriados(7)).toBe(false);
    expect(lerPreferenciaFeriados(8)).toBe(true);
  });

  it('armazenamento que falha vira o padrão, sem lançar erro', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => {
        throw new Error('bloqueado');
      },
    });
    expect(lerPreferenciaFeriados(1)).toBe(true);
    expect(() => gravarPreferenciaFeriados(1, false)).not.toThrow();
  });
});

describe('nome curto do feriado', () => {
  it('encurta nomes longos e tira o "ponto facultativo"', () => {
    expect(nomeCurtoFeriado({ chave: 'x', nome: 'Tiradentes', tipo: 'feriado', origem: 'nacional' })).toBe('Tiradentes');
    expect(nomeCurtoFeriado({ chave: 'x', nome: 'Carnaval (ponto facultativo)', tipo: 'facultativo', origem: 'nacional' })).toBe('Carnaval');
    expect(nomeCurtoFeriado({ chave: 'x', nome: 'Dia Nacional de Zumbi e da Consciência Negra', tipo: 'feriado', origem: 'nacional' }).endsWith('…')).toBe(true);
  });
});
