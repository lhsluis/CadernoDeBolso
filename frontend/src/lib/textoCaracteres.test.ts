import { describe, expect, it } from 'vitest';
import { contarCaracteres, limitarCaracteres } from './textoCaracteres';

describe('contagem de caracteres (como a API)', () => {
  it('conta code points, não unidades UTF-16', () => {
    expect(contarCaracteres('a😀')).toBe(2);
    expect(contarCaracteres('👨‍👩‍👧')).toBe(5);
    expect(contarCaracteres('🇧🇷')).toBe(2);
  });

  it('corta sem partir um emoji composto', () => {
    const familia = '👨‍👩‍👧';
    expect(limitarCaracteres(`ab${familia}`, 4)).toBe('ab');
    expect(limitarCaracteres(`ab${familia}`, 7)).toBe(`ab${familia}`);
    expect(contarCaracteres(limitarCaracteres('😀'.repeat(10), 3))).toBe(3);
  });

  it('devolve o texto inteiro quando cabe', () => {
    expect(limitarCaracteres('oi 😀', 10)).toBe('oi 😀');
  });
});
