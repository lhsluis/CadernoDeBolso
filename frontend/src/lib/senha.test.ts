import { describe, expect, it } from 'vitest';
import { validarSenha } from './senha';

describe('validarSenha', () => {
  it('aceita senha com as quatro classes e 10 caracteres', () => {
    expect(validarSenha('Abcdefg1!x')).toBeUndefined();
  });

  it('exige no mínimo 10 caracteres', () => {
    expect(validarSenha('Abc1!xy')).toMatch(/10 caracteres/);
  });

  it('exige maiúscula, minúscula, número e símbolo', () => {
    expect(validarSenha('abcdefgh1!')).toBeDefined();
    expect(validarSenha('ABCDEFGH1!')).toBeDefined();
    expect(validarSenha('Abcdefghi!')).toBeDefined();
    expect(validarSenha('Abcdefgh12')).toBeDefined();
  });
});
