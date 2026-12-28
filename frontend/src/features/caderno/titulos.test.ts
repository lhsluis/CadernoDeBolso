import { describe, expect, it } from 'vitest';
import { diaAoEscolherMes, passoDaVisao } from './titulos';

describe('passoDaVisao', () => {
  it('mês anda pelo calendário e ajusta o dia ao mês seguinte', () => {
    expect(passoDaVisao('mes', '2026-12-31', 1)).toBe('2027-01-31');
    expect(passoDaVisao('mes', '2027-01-31', 1)).toBe('2027-02-28');
    expect(passoDaVisao('mes', '2027-01-15', -1)).toBe('2026-12-15');
  });

  it('ano mantém mês e dia, e ajusta 29/02', () => {
    expect(passoDaVisao('ano', '2028-02-29', 1)).toBe('2029-02-28');
    expect(passoDaVisao('ano', '2026-12-28', -1)).toBe('2025-12-28');
  });

  it('semana anda 7 dias; dia anda 1', () => {
    expect(passoDaVisao('semana', '2026-12-28', 1)).toBe('2027-01-04');
    expect(passoDaVisao('dia', '2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('diaAoEscolherMes', () => {
  it('no mês atual leva a hoje; nos outros, ao dia 1', () => {
    expect(diaAoEscolherMes(2026, 11, { ano: 2026, mes: 11, dia: 28 })).toBe('2026-12-28');
    expect(diaAoEscolherMes(2026, 2, { ano: 2026, mes: 11, dia: 28 })).toBe('2026-03-01');
  });
});
