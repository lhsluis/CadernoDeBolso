import { describe, expect, it } from 'vitest';
import type { Atividade, AtividadeCorpo } from '../../../api/types';
import { corpoDeAtividade, corpoDeOcorrencia, diferencasDeSerie } from './corpo';

function item(p: Partial<Atividade> = {}): Atividade {
  return {
    id: 1,
    occurrence_date: null,
    title: 'Consulta',
    note: '',
    date: '2027-03-05',
    end_date: null,
    start_time: '09:00',
    end_time: '10:00',
    category_id: 2,
    color: '#a9c5a0',
    own_color: null,
    done: false,
    position: 0,
    recurrence: { freq: 'weekly', interval: 1, weekdays: [1, 3], until: null },
    ...p,
  };
}

function corpo(p: Partial<AtividadeCorpo> = {}): AtividadeCorpo {
  return corpoDeAtividade(item()) && { ...corpoDeAtividade(item()), ...p };
}

describe('corpoDeAtividade', () => {
  it('usa a cor própria (nula herda) como color', () => {
    expect(corpoDeAtividade(item({ own_color: '#112233' })).color).toBe('#112233');
    expect(corpoDeAtividade(item({ own_color: null })).color).toBeNull();
  });
});

describe('diferencasDeSerie', () => {
  it('manda só os campos mudados', () => {
    const original = corpoDeAtividade(item());
    expect(diferencasDeSerie(original, { ...original, title: 'Retorno' })).toEqual({ title: 'Retorno' });
  });

  it('sem mudança, corpo vazio', () => {
    const original = corpoDeAtividade(item());
    expect(diferencasDeSerie(original, { ...original })).toEqual({});
  });

  it('dias da semana na mesma ordem não contam como mudança', () => {
    const original = corpoDeAtividade(item());
    const novo = { ...original, recurrence: { ...original.recurrence!, weekdays: [3, 1] } };
    expect(diferencasDeSerie(original, novo)).toEqual({});
  });

  it('mudar a recorrência manda recurrence inteiro', () => {
    const original = corpoDeAtividade(item());
    const novo = { ...original, recurrence: { ...original.recurrence!, until: '2027-06-30' } };
    expect(diferencasDeSerie(original, novo)).toEqual({ recurrence: novo.recurrence });
  });

  it('não repete o início da série ao mudar só a cor', () => {
    const original = corpoDeAtividade(item());
    expect(Object.keys(diferencasDeSerie(original, { ...original, color: '#ffffff' }))).toEqual(['color']);
  });
});

describe('corpoDeOcorrencia', () => {
  it('só title, note, date, start_time, end_time e color, e só os mudados', () => {
    const original = item({ occurrence_date: '2027-03-12' });
    expect(corpoDeOcorrencia(original, corpo({ title: 'Retorno' }))).toEqual({ title: 'Retorno' });
  });

  it('nunca leva recorrência, período ou categoria', () => {
    const original = item({ occurrence_date: '2027-03-12' });
    const novo = corpo({ recurrence: null, end_date: '2027-03-09', category_id: 9, title: 'X' });
    expect(corpoDeOcorrencia(original, novo)).toEqual({ title: 'X' });
  });

  it('limpar a hora manda null (herda da série)', () => {
    const original = item({ occurrence_date: '2027-03-12' });
    expect(corpoDeOcorrencia(original, corpo({ start_time: null, end_time: null }))).toEqual({ start_time: null, end_time: null });
  });

  it('voltar a cor própria para herdar manda color null', () => {
    const original = item({ occurrence_date: '2027-03-12', own_color: '#112233' });
    expect(corpoDeOcorrencia(original, corpo({ color: null }))).toEqual({ color: null });
  });

  it('mover a ocorrência manda date', () => {
    const original = item({ occurrence_date: '2027-03-12' });
    expect(corpoDeOcorrencia(original, corpo({ date: '2027-03-13' }))).toEqual({ date: '2027-03-13' });
  });
});
