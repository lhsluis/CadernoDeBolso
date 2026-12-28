import { describe, expect, it } from 'vitest';
import type { Atividade, Nota } from '../../api/types';
import { diasDaFaixa, faixaDaSemana, faixaDoMes, itensPorDia, notasDaSemana, notasDoDia, segundaDaSemana } from './periodos';

function atividade(parcial: Partial<Atividade> & Pick<Atividade, 'id' | 'date'>): Atividade {
  return {
    occurrence_date: null,
    title: 'Tarefa',
    note: '',
    end_date: null,
    start_time: null,
    end_time: null,
    category_id: null,
    color: '#a9c5a0',
    own_color: null,
    done: false,
    position: 0,
    recurrence: null,
    ...parcial,
  };
}

describe('faixas', () => {
  it('o mês inclui os dias das bordas que completam a grade (domingo primeiro)', () => {
    // Dezembro de 2026 começa numa terça: a grade começa no domingo 29/11.
    expect(faixaDoMes(2026, 11, 0)).toEqual({ from: '2026-11-29', to: '2027-01-02' });
  });

  it('a semana segue o início configurado (segunda)', () => {
    expect(faixaDaSemana('2026-12-28', 1)).toEqual({ from: '2026-12-28', to: '2027-01-03' });
    expect(faixaDaSemana('2026-12-28', 0)).toEqual({ from: '2026-12-27', to: '2027-01-02' });
  });

  it('diasDaFaixa atravessa o ano novo', () => {
    expect(diasDaFaixa({ from: '2026-12-30', to: '2027-01-02' })).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });

  it('segunda da semana: com semana de domingo, 04/01/2027 fica na semana cuja segunda é 04/01', () => {
    expect(segundaDaSemana('2027-01-03', 1)).toBe('2026-12-28');
    expect(segundaDaSemana('2027-01-03', 0)).toBe('2027-01-04');
  });
});

describe('itensPorDia', () => {
  const faixa = { from: '2026-12-27', to: '2027-01-02' };

  it('atividade de vários dias aparece em cada dia que cobre, dentro da faixa', () => {
    const itens = itensPorDia([atividade({ id: 1, date: '2026-12-29', end_date: '2027-01-01' })], faixa);
    expect(Object.keys(itens).sort()).toEqual(['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']);
    expect(itens['2026-12-30'][0].origem.id).toBe(1);
  });

  it('período que começou antes da faixa aparece a partir do primeiro dia visível', () => {
    const itens = itensPorDia([atividade({ id: 2, date: '2026-12-20', end_date: '2026-12-28' })], faixa);
    expect(Object.keys(itens).sort()).toEqual(['2026-12-27', '2026-12-28']);
  });

  it('ids são únicos por dia, mesmo para o mesmo item', () => {
    const itens = itensPorDia([atividade({ id: 3, date: '2026-12-29', end_date: '2026-12-30' })], faixa);
    expect(itens['2026-12-29'][0].id).not.toBe(itens['2026-12-30'][0].id);
  });

  it('duração vem de início e fim; sem fim válido fica indefinida', () => {
    const itens = itensPorDia(
      [
        atividade({ id: 4, date: '2026-12-28', start_time: '09:00', end_time: '10:30' }),
        atividade({ id: 5, date: '2026-12-28', start_time: '09:00', end_time: null }),
      ],
      faixa,
    );
    const [com, sem] = itens['2026-12-28'];
    expect(com.duracao).toBe(90);
    expect(sem.duracao).toBeUndefined();
  });

  it('ocorrência de série usa a data efetiva (item.date) e nunca a original', () => {
    const itens = itensPorDia(
      [atividade({ id: 6, occurrence_date: '2026-12-28', date: '2026-12-30', recurrence: { freq: 'weekly', interval: 1, weekdays: [], until: null } })],
      faixa,
    );
    expect(Object.keys(itens)).toEqual(['2026-12-30']);
  });
});

describe('post-its', () => {
  const notas: Nota[] = [
    { id: 1, scope: 'day', date: '2026-12-28', text: 'Dia', color: null, position: 0 },
    { id: 2, scope: 'week', date: '2026-12-28', text: 'Semana', color: '#c5d8f0', position: 0 },
  ];

  it('separa post-its de dia e de semana', () => {
    expect(notasDoDia(notas, '2026-12-28')).toEqual([{ id: '1', texto: 'Dia', cor: '#f2de9b', adesivos: [] }]);
    expect(notasDaSemana(notas, '2026-12-28')).toEqual([{ id: '2', texto: 'Semana', cor: '#c5d8f0', adesivos: [] }]);
  });
});
