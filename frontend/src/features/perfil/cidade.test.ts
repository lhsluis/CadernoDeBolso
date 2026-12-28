import { describe, expect, it } from 'vitest';
import { deveBuscar, proximoIndice, rotuloCidade } from './cidade';

describe('deveBuscar', () => {
  it('exige duas letras sem contar espaços', () => {
    expect(deveBuscar('a')).toBe(false);
    expect(deveBuscar(' a ')).toBe(false);
    expect(deveBuscar('sa')).toBe(true);
  });
});

describe('rotuloCidade', () => {
  it('monta Nome, Estado, País', () => {
    expect(rotuloCidade({ name: 'Campinas', region: 'São Paulo', country: 'Brasil' })).toBe('Campinas, São Paulo, Brasil');
  });

  it('ignora campos vazios', () => {
    expect(rotuloCidade({ name: 'Vaduz', region: '', country: 'Liechtenstein' })).toBe('Vaduz, Liechtenstein');
  });
});

describe('proximoIndice', () => {
  it('circula com setas', () => {
    expect(proximoIndice(-1, 3, 'ArrowDown')).toBe(0);
    expect(proximoIndice(2, 3, 'ArrowDown')).toBe(0);
    expect(proximoIndice(0, 3, 'ArrowUp')).toBe(2);
    expect(proximoIndice(1, 3, 'ArrowUp')).toBe(0);
  });

  it('Home e End vão às pontas e outras teclas não movem', () => {
    expect(proximoIndice(1, 3, 'End')).toBe(2);
    expect(proximoIndice(1, 3, 'Home')).toBe(0);
    expect(proximoIndice(1, 3, 'a')).toBe(-1);
    expect(proximoIndice(0, 0, 'ArrowDown')).toBe(-1);
  });
});
