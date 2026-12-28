import { describe, expect, it } from 'vitest';
import { contrastRatio, hexToHsv, hsvToHex, luminance, normalizeHex, textColorFor } from './color';

const PASTEIS = {
  salvia: '#A9C5A0',
  ceu: '#B5D3E0',
  pessego: '#F3C6A8',
  'rosa-cha': '#E9B7BE',
  lavanda: '#C9BFE0',
  manteiga: '#F2DE9B',
};

describe('normalizeHex', () => {
  it('aceita forma curta, sem # e maiúsculas', () => {
    expect(normalizeHex('#ABC')).toBe('#aabbcc');
    expect(normalizeHex('a9c5a0')).toBe('#a9c5a0');
    expect(normalizeHex('  #FFFFFF ')).toBe('#ffffff');
  });

  it('devolve null para entrada inválida', () => {
    expect(normalizeHex('#12')).toBeNull();
    expect(normalizeHex('#zzzzzz')).toBeNull();
    expect(normalizeHex('')).toBeNull();
  });
});

describe('hex <-> HSV', () => {
  it('converte cores puras', () => {
    expect(hexToHsv('#ff0000')).toEqual({ h: 0, s: 1, v: 1 });
    expect(hexToHsv('#00ff00').h).toBe(120);
    expect(hexToHsv('#0000ff').h).toBe(240);
    expect(hexToHsv('#000000')).toEqual({ h: 0, s: 0, v: 0 });
  });

  it('volta ao mesmo hex nos pastéis e no cinza', () => {
    for (const hex of [...Object.values(PASTEIS), '#808080', '#ffffff', '#000000']) {
      expect(hsvToHex(hexToHsv(hex))).toBe(hex.toLowerCase());
    }
  });
});

describe('luminância e contraste', () => {
  it('preto e branco nos extremos', () => {
    expect(luminance('#000000')).toBe(0);
    expect(luminance('#ffffff')).toBeCloseTo(1, 5);
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });
});

describe('textColorFor', () => {
  it('nos pastéis escolhe tinta ou papel claro com pelo menos 4.5:1', () => {
    for (const [nome, hex] of Object.entries(PASTEIS)) {
      const texto = textColorFor(hex);
      expect(['#3f4a5a', '#fffdf7'], nome).toContain(texto);
      expect(contrastRatio(texto, hex), nome).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('preto ganha do papel claro sobre preto', () => {
    expect(textColorFor('#000000')).toBe('#fffdf7');
  });

  it('branco puro usa a tinta (maior contraste)', () => {
    expect(textColorFor('#ffffff')).toBe('#3f4a5a');
  });

  it('cinza médio cai no preto puro, pois nenhuma opção suave chega a 4.5:1', () => {
    expect(textColorFor('#808080')).toBe('#000000');
    expect(contrastRatio('#000000', '#808080')).toBeGreaterThanOrEqual(4.5);
  });

  it('rejeita cor inválida', () => {
    expect(() => textColorFor('nope')).toThrow();
  });
});
