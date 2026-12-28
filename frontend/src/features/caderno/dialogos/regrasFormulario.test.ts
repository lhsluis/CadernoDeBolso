import { describe, expect, it } from 'vitest';
import type { Atividade } from '../../../api/types';
import { rascunhoDeAtividade, rascunhoNovo } from '../dados/rascunhoAtividade';
import { camposVisiveis, errosDoModo } from './regrasFormulario';

const base: Atividade = {
  id: 9,
  occurrence_date: '2026-12-28',
  title: 'Academia',
  note: '',
  date: '2026-12-28',
  end_date: null,
  start_time: '07:00',
  end_time: '08:00',
  category_id: 1,
  color: '#a9c5a0',
  own_color: null,
  done: false,
  position: 0,
  recurrence: { freq: 'weekly', interval: 1, weekdays: [1, 3], until: null },
};

describe('errosDoModo', () => {
  it('na ocorrência, apagar a hora que a série define é recusado junto ao campo', () => {
    const rascunho = { ...rascunhoDeAtividade(base), horaInicio: '', horaFim: '' };
    const erros = errosDoModo(rascunho, { tipo: 'ocorrencia', item: base });
    expect(erros.start_time).toMatch(/edite a série/);
    expect(erros.end_time).toMatch(/edite a série/);
  });

  it('na série, apagar a hora é permitido', () => {
    const rascunho = { ...rascunhoDeAtividade(base), horaInicio: '', horaFim: '' };
    expect(errosDoModo(rascunho, { tipo: 'serie', serie: base })).toEqual({});
  });

  it('na ocorrência, erros de repetição e período não aparecem', () => {
    const rascunho = { ...rascunhoDeAtividade(base), intervalo: '0' };
    expect(errosDoModo(rascunho, { tipo: 'ocorrencia', item: base }).interval).toBeUndefined();
    expect(errosDoModo(rascunho, { tipo: 'serie', serie: base }).interval).toBeDefined();
  });

  it('nova atividade sem título tem erro de título', () => {
    expect(errosDoModo(rascunhoNovo('2026-12-28'), { tipo: 'nova' }).title).toBeDefined();
  });
});

describe('camposVisiveis', () => {
  it('a ocorrência só oferece título, observação, data, horários e cor', () => {
    expect(camposVisiveis({ tipo: 'ocorrencia', item: base })).toEqual({ categoria: false, repeticao: false, periodo: false });
    expect(camposVisiveis({ tipo: 'serie', serie: base })).toEqual({ categoria: true, repeticao: true, periodo: true });
  });
});
