import { describe, expect, it } from 'vitest';
import { diferencaEmDias, ehDataValida, rascunhoNovo, rascunhoParaCorpo, validarRascunho, type RascunhoAtividade } from './rascunhoAtividade';

function base(extra: Partial<RascunhoAtividade> = {}): RascunhoAtividade {
  return { ...rascunhoNovo('2027-03-05'), titulo: 'Consulta', ...extra };
}

describe('datas', () => {
  it('aceita só datas civis reais', () => {
    expect(ehDataValida('2028-02-29')).toBe(true);
    expect(ehDataValida('2027-02-29')).toBe(false);
    expect(ehDataValida('2027-13-01')).toBe(false);
    expect(ehDataValida('05/03/2027')).toBe(false);
  });

  it('conta dias entre datas', () => {
    expect(diferencaEmDias('2027-03-05', '2027-03-08')).toBe(3);
    expect(diferencaEmDias('2027-03-05', '2027-03-01')).toBe(-4);
  });
});

describe('validarRascunho', () => {
  it('exige título', () => {
    expect(validarRascunho(base({ titulo: '   ' })).title).toMatch(/título/);
  });

  it('limita título a 120 e observação a 2000', () => {
    expect(validarRascunho(base({ titulo: 'a'.repeat(121) })).title).toMatch(/120/);
    expect(validarRascunho(base({ nota: 'a'.repeat(2001) })).note).toMatch(/2000/);
  });

  it('fim da hora exige início e vem depois dele', () => {
    expect(validarRascunho(base({ horaFim: '10:00' })).end_time).toMatch(/início/);
    expect(validarRascunho(base({ horaInicio: '10:00', horaFim: '10:00' })).end_time).toMatch(/depois/);
    expect(validarRascunho(base({ horaInicio: '09:00', horaFim: '10:00' })).end_time).toBeUndefined();
  });

  it('formato de hora HH:MM', () => {
    expect(validarRascunho(base({ horaInicio: '9:00' })).start_time).toMatch(/HH:MM/);
  });

  it('período não pode começar depois de terminar nem passar de 366 dias', () => {
    expect(validarRascunho(base({ dataFim: '2027-03-01' })).end_date).toMatch(/antes/);
    expect(validarRascunho(base({ dataFim: '2028-03-06' })).end_date).toMatch(/366/);
    expect(validarRascunho(base({ dataFim: '2028-03-05' })).end_date).toBeUndefined();
  });

  it('atividade repetida não tem período', () => {
    const erros = validarRascunho(base({ repeticao: 'daily', dataFim: '2027-03-06' }));
    expect(erros.end_date).toMatch(/repetida/);
  });

  it('intervalo de 1 a 52 e "até" não antes do início', () => {
    expect(validarRascunho(base({ repeticao: 'weekly', intervalo: '0' })).interval).toMatch(/1 a 52/);
    expect(validarRascunho(base({ repeticao: 'weekly', intervalo: '53' })).interval).toMatch(/1 a 52/);
    expect(validarRascunho(base({ repeticao: 'weekly', intervalo: '2' })).interval).toBeUndefined();
    expect(validarRascunho(base({ repeticao: 'weekly', ate: '2027-03-01' })).until).toMatch(/antes/);
  });

  it('cor precisa ser #rrggbb ou nula', () => {
    expect(validarRascunho(base({ cor: '#abc' })).color).toMatch(/cor/);
    expect(validarRascunho(base({ cor: null })).color).toBeUndefined();
  });
});

describe('rascunhoParaCorpo', () => {
  it('atividade simples: sem hora, sem período e sem repetição', () => {
    const r = rascunhoParaCorpo(base({ categoriaId: 4 }));
    expect(r).toEqual({
      ok: true,
      corpo: {
        title: 'Consulta',
        note: '',
        date: '2027-03-05',
        end_date: null,
        start_time: null,
        sticker: null,
        end_time: null,
        category_id: 4,
        color: null,
        recurrence: null,
      },
    });
  });

  it('repetição semanal com dias ordenados e sem duplicados', () => {
    const r = rascunhoParaCorpo(base({ repeticao: 'weekly', diasSemana: [3, 1, 3], ate: '2027-06-30', intervalo: '1' }));
    expect(r.ok && r.corpo.recurrence).toEqual({ freq: 'weekly', interval: 1, weekdays: [1, 3], until: '2027-06-30' });
  });

  it('dias da semana só valem para semanal', () => {
    const r = rascunhoParaCorpo(base({ repeticao: 'monthly', diasSemana: [1] }));
    expect(r.ok && r.corpo.recurrence?.weekdays).toEqual([]);
  });

  it('cor vai em minúsculas e nula herda', () => {
    const r = rascunhoParaCorpo(base({ cor: '#F4C2C2' }));
    expect(r.ok && r.corpo.color).toBe('#f4c2c2');
  });

  it('erros voltam por campo e sem corpo', () => {
    const r = rascunhoParaCorpo(base({ titulo: '' }));
    expect(r).toEqual({ ok: false, erros: { title: expect.any(String) } });
  });
});

describe('somarDias', () => {
  it('desloca em dias civis, inclusive virada de mês e para trás', async () => {
    const { somarDias } = await import('./rascunhoAtividade');
    expect(somarDias('2027-03-05', 3)).toBe('2027-03-08');
    expect(somarDias('2027-02-28', 1)).toBe('2027-03-01');
    expect(somarDias('2027-03-01', -1)).toBe('2027-02-28');
  });
});
