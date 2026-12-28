import { describe, expect, it } from 'vitest';
import type { Atividade, Categoria } from '../../../api/types';
import { aplicarCampos, alvoDe, camposDeCor } from './otimismo';

function atividade(partial: Partial<Atividade>): Atividade {
  return {
    id: 1,
    occurrence_date: null,
    title: 'Tarefa',
    note: '',
    date: '2027-03-05',
    end_date: null,
    start_time: null,
    end_time: null,
    category_id: null,
    color: '#a9c5a0',
    own_color: null,
    done: false,
    position: 0,
    recurrence: null,
    ...partial,
  };
}

describe('aplicarCampos', () => {
  it('concluir uma ocorrência não muda as outras da mesma série', () => {
    const itens = [
      atividade({ id: 7, occurrence_date: '2027-03-05' }),
      atividade({ id: 7, occurrence_date: '2027-03-12' }),
    ];
    const novos = aplicarCampos(itens, { id: 7, occurrence_date: '2027-03-05' }, { done: true });
    expect(novos[0].done).toBe(true);
    expect(novos[1].done).toBe(false);
  });

  it('alvo ausente devolve a mesma lista', () => {
    const itens = [atividade({ id: 1 })];
    expect(aplicarCampos(itens, { id: 99, occurrence_date: null }, { done: true })).toBe(itens);
  });

  it('reverter é aplicar os valores antigos', () => {
    const original = atividade({ id: 3, done: false, date: '2027-03-05' });
    const alvo = alvoDe(original);
    const feito = aplicarCampos([original], alvo, { done: true, date: '2027-03-09' });
    const revertido = aplicarCampos(feito, alvo, { done: original.done, date: original.date });
    expect(revertido[0]).toEqual(original);
  });
});

describe('camposDeCor', () => {
  const categorias: Categoria[] = [{ id: 2, name: 'Saúde', color: '#f4c2c2', position: 0 }];

  it('cor própria vai para own_color e color', () => {
    expect(camposDeCor('#112233', 2, categorias)).toEqual({ own_color: '#112233', color: '#112233' });
  });

  it('cor nula herda a cor da categoria quando ela é conhecida', () => {
    expect(camposDeCor(null, 2, categorias)).toEqual({ own_color: null, color: '#f4c2c2' });
  });

  it('cor nula sem categoria conhecida só limpa own_color', () => {
    expect(camposDeCor(null, 2, undefined)).toEqual({ own_color: null });
    expect(camposDeCor(null, null, categorias)).toEqual({ own_color: null });
  });
});

describe('aplicarCorDaSerie', () => {
  it('pinta as ocorrências que herdam e a série não repetida; exceções ficam', async () => {
    const { aplicarCorDaSerie } = await import('./otimismo');
    const itens = [
      atividade({ id: 7, occurrence_date: '2027-03-05', own_color: null }),
      atividade({ id: 7, occurrence_date: '2027-03-12', own_color: '#111111', color: '#111111' }),
      atividade({ id: 9, occurrence_date: null, own_color: null }),
      atividade({ id: 10, occurrence_date: null, own_color: null }),
    ];
    const novos = aplicarCorDaSerie(itens, 7, '#222222', undefined);
    expect(novos[0].color).toBe('#222222');
    expect(novos[1].color).toBe('#111111');
    expect(novos[2]).toBe(itens[2]);
    expect(novos[3]).toBe(itens[3]);
  });
});

