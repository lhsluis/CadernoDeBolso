import { describe, expect, it } from 'vitest';
import { faixaImpressao, tituloImpressao } from './imprimir';

describe('período da impressão', () => {
  it('mês cobre as bordas que completam a grade (fev/2026 começa num domingo)', () => {
    expect(faixaImpressao('mes', '2026-02-10', 0)).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(faixaImpressao('mes', '2026-03-10', 0)).toEqual({ from: '2026-03-01', to: '2026-04-04' });
  });

  it('semana atravessa o mês e o ano', () => {
    expect(faixaImpressao('semana', '2027-01-01', 0)).toEqual({ from: '2026-12-27', to: '2027-01-02' });
    expect(faixaImpressao('semana', '2026-12-30', 1)).toEqual({ from: '2026-12-28', to: '2027-01-03' });
  });

  it('ano e dia', () => {
    expect(faixaImpressao('ano', '2026-05-05', 1)).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(faixaImpressao('dia', '2026-05-05', 1)).toEqual({ from: '2026-05-05', to: '2026-05-05' });
  });
});

describe('títulos', () => {
  it('mês, ano e dia', () => {
    expect(tituloImpressao('mes', '2026-03-10', 0)).toBe('Março de 2026');
    expect(tituloImpressao('ano', '2026-03-10', 0)).toBe('2026');
    expect(tituloImpressao('dia', '2026-03-03', 0)).toBe('Terça, 3 de março de 2026');
  });

  it('semana dentro de um mês e entre meses', () => {
    expect(tituloImpressao('semana', '2026-03-04', 0)).toBe('Semana de 1 a 7 de março de 2026');
    expect(tituloImpressao('semana', '2026-03-30', 0)).toBe('Semana de 29 de março a 4 de abril de 2026');
  });
});
