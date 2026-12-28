import { describe, expect, it } from 'vitest';
import { descreverRepeticao } from './repeticao';

const base = { freq: 'weekly' as const, interval: 1, weekdays: [1, 3], until: '2027-06-30' };

describe('descreverRepeticao', () => {
  it('semanal com dias e fim, como no pedido', () => {
    expect(descreverRepeticao(base)).toBe('Toda segunda e quarta, até 30/06/2027');
  });

  it('diária, mensal e anual', () => {
    expect(descreverRepeticao({ freq: 'daily', interval: 1, weekdays: [], until: null })).toBe('Todo dia');
    expect(descreverRepeticao({ freq: 'daily', interval: 3, weekdays: [], until: null })).toBe('A cada 3 dias');
    expect(descreverRepeticao({ freq: 'monthly', interval: 1, weekdays: [], until: null })).toBe('Todo mês');
    expect(descreverRepeticao({ freq: 'yearly', interval: 2, weekdays: [], until: null })).toBe('A cada 2 anos');
  });

  it('semanal sem dias, intervalo de semanas e domingo', () => {
    expect(descreverRepeticao({ freq: 'weekly', interval: 1, weekdays: [], until: null })).toBe('Toda semana');
    expect(descreverRepeticao({ freq: 'weekly', interval: 1, weekdays: [0], until: null })).toBe('Todo domingo');
    expect(descreverRepeticao({ freq: 'weekly', interval: 2, weekdays: [5], until: null })).toBe('A cada 2 semanas, sexta');
  });

  it('ordena os dias e junta três com vírgula', () => {
    expect(descreverRepeticao({ freq: 'weekly', interval: 1, weekdays: [5, 1, 3], until: null })).toBe('Toda segunda, quarta e sexta');
  });
});
