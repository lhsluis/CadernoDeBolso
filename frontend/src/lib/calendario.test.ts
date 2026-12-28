import { describe, expect, it } from 'vitest';
import {
  chaveData,
  dataPorExtenso,
  diaDaSemana,
  diasNoMes,
  ehBissexto,
  estacaoDoMes,
  gradeDoMes,
  letrasDaSemana,
  semanaDe,
  semanaIso,
  somarDias,
  somarMeses,
} from './calendario';

describe('ehBissexto', () => {
  it('segue a regra gregoriana', () => {
    expect(ehBissexto(2024)).toBe(true);
    expect(ehBissexto(2026)).toBe(false);
    expect(ehBissexto(1900)).toBe(false);
    expect(ehBissexto(2000)).toBe(true);
  });
});

describe('diasNoMes', () => {
  it('fevereiro bissexto tem 29 dias e não bissexto tem 28', () => {
    expect(diasNoMes(2028, 1)).toBe(29);
    expect(diasNoMes(2027, 1)).toBe(28);
    expect(diasNoMes(2100, 1)).toBe(28);
    expect(diasNoMes(2000, 1)).toBe(29);
  });

  it('meses de 30 e 31 dias', () => {
    expect(diasNoMes(2026, 0)).toBe(31);
    expect(diasNoMes(2026, 3)).toBe(30);
    expect(diasNoMes(2026, 11)).toBe(31);
  });
});

describe('diaDaSemana', () => {
  it('1 de janeiro de 2026 é quinta-feira', () => {
    expect(diaDaSemana({ ano: 2026, mes: 0, dia: 1 })).toBe(4);
  });
});

describe('somarDias', () => {
  it('atravessa fevereiro bissexto', () => {
    expect(somarDias({ ano: 2028, mes: 1, dia: 28 }, 1)).toEqual({ ano: 2028, mes: 1, dia: 29 });
    expect(somarDias({ ano: 2027, mes: 1, dia: 28 }, 1)).toEqual({ ano: 2027, mes: 2, dia: 1 });
  });

  it('virada de ano para trás e para frente', () => {
    expect(somarDias({ ano: 2026, mes: 11, dia: 31 }, 1)).toEqual({ ano: 2027, mes: 0, dia: 1 });
    expect(somarDias({ ano: 2026, mes: 0, dia: 1 }, -1)).toEqual({ ano: 2025, mes: 11, dia: 31 });
  });
});

describe('somarMeses', () => {
  it('vira o ano nos dois sentidos', () => {
    expect(somarMeses(2026, 11, 1)).toEqual({ ano: 2027, mes: 0 });
    expect(somarMeses(2026, 0, -1)).toEqual({ ano: 2025, mes: 11 });
    expect(somarMeses(2026, 5, 14)).toEqual({ ano: 2027, mes: 7 });
  });
});

describe('chaveData', () => {
  it('formata AAAA-MM-DD com zeros', () => {
    expect(chaveData({ ano: 2026, mes: 0, dia: 5 })).toBe('2026-01-05');
  });
});

describe('letrasDaSemana', () => {
  it('muda a ordem conforme o início', () => {
    expect(letrasDaSemana(0)).toEqual(['D', 'S', 'T', 'Q', 'Q', 'S', 'S']);
    expect(letrasDaSemana(1)).toEqual(['S', 'T', 'Q', 'Q', 'S', 'S', 'D']);
  });
});

describe('gradeDoMes', () => {
  it('sempre tem semanas completas de 7 células', () => {
    for (const inicio of [0, 1] as const) {
      for (let mes = 0; mes < 12; mes++) {
        const grade = gradeDoMes(2026, mes, inicio);
        expect(grade.length % 7).toBe(0);
        expect(grade.length).toBeGreaterThanOrEqual(28);
        expect(grade.length).toBeLessThanOrEqual(42);
      }
    }
  });

  it('começa no domingo quando inicio = 0 (fevereiro de 2026 começa num domingo)', () => {
    const grade = gradeDoMes(2026, 1, 0);
    expect(grade[0].chave).toBe('2026-02-01');
    expect(grade[0].diaSemana).toBe(0);
    expect(grade.filter((d) => d.doMes)).toHaveLength(28);
  });

  it('começa na segunda quando inicio = 1 e preenche o mês anterior', () => {
    // 1 de fevereiro de 2026 é domingo: com semana de segunda, a grade começa em 26 de janeiro.
    const grade = gradeDoMes(2026, 1, 1);
    expect(grade[0].chave).toBe('2026-01-26');
    expect(grade[0].doMes).toBe(false);
    expect(grade[0].diaSemana).toBe(1);
    expect(grade[6].diaSemana).toBe(0);
  });

  it('fevereiro bissexto mostra 29 dias do mês', () => {
    const grade = gradeDoMes(2028, 1, 0);
    expect(grade.filter((d) => d.doMes)).toHaveLength(29);
    expect(grade.some((d) => d.chave === '2028-02-29' && d.doMes)).toBe(true);
  });

  it('dezembro de 2026 completa a grade com janeiro de 2027', () => {
    const grade = gradeDoMes(2026, 11, 0);
    const ultimo = grade[grade.length - 1];
    expect(ultimo.doMes).toBe(false);
    expect(ultimo.ano).toBe(2027);
    expect(ultimo.mes).toBe(0);
  });
});

describe('semanaDe', () => {
  it('devolve sete dias começando no início configurado', () => {
    // 28 de dezembro de 2026 é segunda-feira
    const data = { ano: 2026, mes: 11, dia: 28 };
    const domingo = semanaDe(data, 0);
    expect(domingo[0].chave).toBe('2026-12-27');
    expect(domingo[6].chave).toBe('2027-01-02');

    const segunda = semanaDe(data, 1);
    expect(segunda[0].chave).toBe('2026-12-28');
    expect(segunda[6].chave).toBe('2027-01-03');
  });
});

describe('estacaoDoMes', () => {
  it('no hemisfério sul: dezembro a fevereiro é verão, e assim por diante', () => {
    expect(estacaoDoMes(11)).toBe('verao');
    expect(estacaoDoMes(0)).toBe('verao');
    expect(estacaoDoMes(1)).toBe('verao');
    expect(estacaoDoMes(2)).toBe('outono');
    expect(estacaoDoMes(4)).toBe('outono');
    expect(estacaoDoMes(5)).toBe('inverno');
    expect(estacaoDoMes(7)).toBe('inverno');
    expect(estacaoDoMes(8)).toBe('primavera');
    expect(estacaoDoMes(10)).toBe('primavera');
  });
});

describe('semanaIso', () => {
  it('conta pela quinta-feira da semana, com semana iniciando no domingo', () => {
    expect(semanaIso({ ano: 2026, mes: 11, dia: 28 }, 0)).toBe(53);
    expect(semanaIso({ ano: 2027, mes: 0, dia: 3 }, 0)).toBe(1);
    expect(semanaIso({ ano: 2027, mes: 0, dia: 4 }, 0)).toBe(1);
    expect(semanaIso({ ano: 2024, mes: 11, dia: 30 }, 0)).toBe(1);
  });

  it('conta pela quinta-feira da semana, com semana iniciando na segunda', () => {
    expect(semanaIso({ ano: 2027, mes: 0, dia: 3 }, 1)).toBe(53);
    expect(semanaIso({ ano: 2027, mes: 0, dia: 4 }, 1)).toBe(1);
    expect(semanaIso({ ano: 2026, mes: 11, dia: 28 }, 1)).toBe(53);
    expect(semanaIso({ ano: 2024, mes: 11, dia: 30 }, 1)).toBe(1);
  });
});

describe('dataPorExtenso', () => {
  it('escreve dia da semana por extenso com inicial maiúscula', () => {
    expect(dataPorExtenso({ ano: 2026, mes: 11, dia: 28 })).toBe('Segunda-feira, 28 de dezembro de 2026');
    expect(dataPorExtenso({ ano: 2027, mes: 0, dia: 3 })).toBe('Domingo, 3 de janeiro de 2027');
  });
});
