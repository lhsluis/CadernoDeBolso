import { describe, expect, it } from 'vitest';
import { postItFeriado, rotuloDataCurta } from './postItFeriados';
import type { Feriado } from './feriados';

const nacional = (nome: string, chave = '2026-11-20'): Feriado => ({ chave, nome, tipo: 'feriado', origem: 'nacional' });
const facultativo = (nome: string, chave = '2026-02-16'): Feriado => ({ chave, nome, tipo: 'facultativo', origem: 'nacional' });

describe('post-it de feriado', () => {
  it('monta a data curta com o dia da semana', () => {
    expect(rotuloDataCurta('2026-11-20')).toBe('Sex, 20 de novembro');
  });

  it('dia sem feriado não gera post-it', () => {
    expect(postItFeriado('2026-11-19', [], false)).toBeNull();
  });

  it('feriado comum: rótulo "Feriado", sem data fora da semana', () => {
    expect(postItFeriado('2026-11-20', [nacional('Dia Nacional de Zumbi e da Consciência Negra')], false)).toEqual({
      id: 'feriado-2026-11-20',
      rotulo: 'Feriado',
      data: undefined,
      nomes: ['Dia Nacional de Zumbi e da Consciência Negra'],
    });
  });

  it('ponto facultativo tira o tipo do nome', () => {
    const post = postItFeriado('2026-02-16', [facultativo('Carnaval (ponto facultativo)')], true);
    expect(post?.rotulo).toBe('Ponto facultativo');
    expect(post?.nomes).toEqual(['Carnaval']);
    expect(post?.data).toBe('Seg, 16 de fevereiro');
  });

  it('dois feriados no mesmo dia: um post-it com os dois nomes', () => {
    const post = postItFeriado('2026-02-16', [facultativo('Carnaval (ponto facultativo)'), nacional('Dia extra')], false);
    expect(post?.rotulo).toBe('Feriado e ponto facultativo');
    expect(post?.nomes).toEqual(['Carnaval', 'Dia extra']);
  });

  it('origem estadual aparece no nome', () => {
    const estadual: Feriado = { chave: '2026-07-09', nome: 'Revolução Constitucionalista', tipo: 'feriado', origem: 'estadual' };
    expect(postItFeriado('2026-07-09', [estadual], false)?.nomes).toEqual(['Revolução Constitucionalista (estadual)']);
  });
});
