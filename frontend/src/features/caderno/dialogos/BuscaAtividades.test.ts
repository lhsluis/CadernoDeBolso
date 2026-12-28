import { describe, expect, it } from 'vitest';
import type { Atividade } from '../../../api/types';
import { itemDoDia } from '../periodos';
import { alvoDaBusca } from './BuscaAtividades';

const base: Atividade = {
  id: 7, occurrence_date: null, title: 'Dentista', note: '', date: '2026-12-28', end_date: null,
  start_time: '23:00', end_time: null, category_id: null, color: '#fff', own_color: null, done: false,
  position: 0, recurrence: null,
};

describe('alvoDaBusca', () => {
  it('sem ocorrência, abre o primeiro dia da atividade', () => {
    expect(alvoDaBusca(base)).toEqual({ id: '7||2026-12-28', dia: '2026-12-28', titulo: 'Dentista' });
  });

  it('com ocorrência, abre o dia da ocorrência', () => {
    const repetida = { ...base, occurrence_date: '2027-01-04' };
    expect(alvoDaBusca(repetida).dia).toBe('2027-01-04');
  });

  it('o id é o mesmo que o item do dia recebe na tela', () => {
    for (const atividade of [base, { ...base, occurrence_date: '2027-01-04' }]) {
      const alvo = alvoDaBusca(atividade);
      expect(itemDoDia(atividade, alvo.dia).id).toBe(alvo.id);
    }
  });
});
