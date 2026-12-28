import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADESIVOS, CATEGORIAS_ADESIVOS } from './catalogo';
import { ehUmEmoji, giroDoId, guardarRecente, lerRecentes, normalizarBusca } from './util';

describe('catálogo de adesivos', () => {
  it('tem entre 150 e 250 emojis, sem repetir', () => {
    expect(ADESIVOS.length).toBeGreaterThanOrEqual(150);
    expect(ADESIVOS.length).toBeLessThanOrEqual(250);
    expect(new Set(ADESIVOS.map((a) => a.emoji)).size).toBe(ADESIVOS.length);
  });

  it('cada emoji é um só e passa na regra do cliente', () => {
    for (const adesivo of ADESIVOS) expect(ehUmEmoji(adesivo.emoji), adesivo.nome).toBe(true);
  });

  it('todo item pertence a uma categoria existente e tem palavras-chave', () => {
    const ids = new Set(CATEGORIAS_ADESIVOS.map((c) => c.id));
    for (const adesivo of ADESIVOS) {
      expect(ids.has(adesivo.categoria)).toBe(true);
      expect(adesivo.palavras.length).toBeGreaterThan(0);
    }
  });
});

describe('ehUmEmoji', () => {
  it('aceita emoji composto e recusa texto, HTML e mais de um emoji', () => {
    expect(ehUmEmoji('👨‍👩‍👧')).toBe(true);
    expect(ehUmEmoji('🇧🇷')).toBe(true);
    expect(ehUmEmoji('1️⃣')).toBe(true);
    expect(ehUmEmoji('a')).toBe(false);
    expect(ehUmEmoji('1')).toBe(false);
    expect(ehUmEmoji('<b>')).toBe(false);
    expect(ehUmEmoji('😀😀')).toBe(false);
    expect(ehUmEmoji('')).toBe(false);
  });
});

describe('giroDoId', () => {
  it('é estável e fica entre -4 e 4 graus', () => {
    expect(giroDoId(42)).toBe(giroDoId(42));
    for (let id = 1; id < 200; id += 1) {
      const giro = giroDoId(id);
      expect(giro).toBeGreaterThanOrEqual(-4);
      expect(giro).toBeLessThanOrEqual(4);
    }
  });
});

describe('busca e recentes', () => {
  it('normaliza sem acento e sem caixa', () => {
    expect(normalizarBusca('Coração')).toBe('coracao');
    expect(normalizarBusca('  Árvore ')).toBe('arvore');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('guarda recentes por conta, sem repetir e no início', () => {
    const guardado = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (chave: string) => guardado.get(chave) ?? null,
      setItem: (chave: string, valor: string) => void guardado.set(chave, valor),
    });
    guardarRecente('conta-1', '⭐');
    guardarRecente('conta-1', '🌙');
    expect(guardarRecente('conta-1', '⭐')).toEqual(['⭐', '🌙']);
    expect(lerRecentes('conta-2')).toEqual([]);
  });
});
