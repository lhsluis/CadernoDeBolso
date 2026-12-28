import { describe, expect, it } from 'vitest';
import { formatInviteCode, lerConviteDoFragmento, normalizeInviteCode } from './inviteCode';

describe('formatInviteCode', () => {
  it('formata em grupos de quatro enquanto digita', () => {
    expect(formatInviteCode('a')).toBe('A');
    expect(formatInviteCode('abcd')).toBe('ABCD');
    expect(formatInviteCode('abcde')).toBe('ABCD-E');
    expect(formatInviteCode('abcdefgh')).toBe('ABCD-EFGH');
    expect(formatInviteCode('abcdefghijkl')).toBe('ABCD-EFGH-IJKL');
  });

  it('remove caracteres extras e corta no tamanho máximo', () => {
    expect(formatInviteCode('ab-cd ef.gh!!ij kl mn')).toBe('ABCD-EFGH-IJKL');
  });

  it('aceita a forma já formatada sem mudar nada', () => {
    expect(formatInviteCode('ABCD-EFGH-IJKL')).toBe('ABCD-EFGH-IJKL');
  });

  it('entrada vazia vira vazio', () => {
    expect(formatInviteCode('')).toBe('');
    expect(formatInviteCode('---')).toBe('');
  });
});

describe('normalizeInviteCode', () => {
  it('tira hífens e põe em maiúsculas', () => {
    expect(normalizeInviteCode('abcd-efgh-ijkl')).toBe('ABCDEFGHIJKL');
  });
});

describe('lerConviteDoFragmento', () => {
  it('lê o código do fragmento e formata', () => {
    expect(lerConviteDoFragmento('#convite=abcdefghijkl')).toBe('ABCD-EFGH-IJKL');
    expect(lerConviteDoFragmento('#convite=ABCD-EFGH-IJKL')).toBe('ABCD-EFGH-IJKL');
  });

  it('aceita o hash sem o #', () => {
    expect(lerConviteDoFragmento('convite=ABCDEFGHIJKL')).toBe('ABCD-EFGH-IJKL');
  });

  it('devolve null sem fragmento, sem parâmetro ou vazio', () => {
    expect(lerConviteDoFragmento('')).toBeNull();
    expect(lerConviteDoFragmento('#outro=1')).toBeNull();
    expect(lerConviteDoFragmento('#convite=')).toBeNull();
    expect(lerConviteDoFragmento('#convite=--')).toBeNull();
  });

  it('ignora o query string (o código só vale no fragmento)', () => {
    expect(lerConviteDoFragmento('?convite=ABCDEFGHIJKL')).toBeNull();
  });
});
