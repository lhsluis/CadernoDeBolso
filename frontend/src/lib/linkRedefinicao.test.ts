import { describe, expect, it } from 'vitest';
import { lerTokenDoFragmento } from './linkRedefinicao';

describe('lerTokenDoFragmento', () => {
  it('lê o token do fragmento', () => {
    expect(lerTokenDoFragmento('#token=abc_DEF-123')).toBe('abc_DEF-123');
  });

  it('não aceita query string (o token não pode ir ao servidor)', () => {
    expect(lerTokenDoFragmento('?token=abc')).toBeNull();
  });

  it('sem token ou vazio devolve null', () => {
    expect(lerTokenDoFragmento('')).toBeNull();
    expect(lerTokenDoFragmento('#outro=1')).toBeNull();
    expect(lerTokenDoFragmento('#token=%20')).toBeNull();
  });
});
