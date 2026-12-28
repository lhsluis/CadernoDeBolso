import { describe, expect, it } from 'vitest';
import { chaveData } from '../../lib/calendario';
import { feriadosDoAno, indiceFeriados, pascoa } from './feriados';
import { feriadosEstaduais } from './estados';

// Tabela conhecida (datas conferidas com calendário de referência), 2024 a 2030.
const TABELA: Record<number, { pascoa: string; sextaSanta: string; carnaval: [string, string]; cinzas: string; corpusChristi: string }> = {
  2024: { pascoa: '2024-03-31', sextaSanta: '2024-03-29', carnaval: ['2024-02-12', '2024-02-13'], cinzas: '2024-02-14', corpusChristi: '2024-05-30' },
  2025: { pascoa: '2025-04-20', sextaSanta: '2025-04-18', carnaval: ['2025-03-03', '2025-03-04'], cinzas: '2025-03-05', corpusChristi: '2025-06-19' },
  2026: { pascoa: '2026-04-05', sextaSanta: '2026-04-03', carnaval: ['2026-02-16', '2026-02-17'], cinzas: '2026-02-18', corpusChristi: '2026-06-04' },
  2027: { pascoa: '2027-03-28', sextaSanta: '2027-03-26', carnaval: ['2027-02-08', '2027-02-09'], cinzas: '2027-02-10', corpusChristi: '2027-05-27' },
  2028: { pascoa: '2028-04-16', sextaSanta: '2028-04-14', carnaval: ['2028-02-28', '2028-02-29'], cinzas: '2028-03-01', corpusChristi: '2028-06-15' },
  2029: { pascoa: '2029-04-01', sextaSanta: '2029-03-30', carnaval: ['2029-02-12', '2029-02-13'], cinzas: '2029-02-14', corpusChristi: '2029-05-31' },
  2030: { pascoa: '2030-04-21', sextaSanta: '2030-04-19', carnaval: ['2030-03-04', '2030-03-05'], cinzas: '2030-03-06', corpusChristi: '2030-06-20' },
};

const chaves = (ano: number, cidade: Parameters<typeof feriadosDoAno>[1] = null) => feriadosDoAno(ano, cidade).map((f) => f.chave);

describe('pascoa', () => {
  it.each(Object.entries(TABELA))('calcula a Páscoa de %s', (ano, esperado) => {
    expect(chaveData({ ...pascoa(Number(ano)) })).toBe(esperado.pascoa);
  });
});

describe('feriados nacionais e pontos facultativos (2024 a 2030)', () => {
  it.each(Object.entries(TABELA))('%s: Sexta-feira Santa, Carnaval, Quarta-feira de Cinzas e Corpus Christi', (ano, t) => {
    const lista = feriadosDoAno(Number(ano), null);
    const por = (chave: string) => lista.find((f) => f.chave === chave);
    expect(por(t.sextaSanta)?.tipo).toBe('feriado');
    expect(por(t.carnaval[0])?.tipo).toBe('facultativo');
    expect(por(t.carnaval[1])?.tipo).toBe('facultativo');
    expect(por(t.cinzas)?.tipo).toBe('facultativo');
    expect(por(t.cinzas)?.nome).toBe('Quarta-feira de Cinzas (ponto facultativo)');
    expect(por(t.corpusChristi)?.tipo).toBe('facultativo');
    // O domingo de Páscoa não é listado como feriado (em 2030 ele cai junto com Tiradentes, que é outro feriado).
    expect(lista.some((f) => f.nome === 'Páscoa')).toBe(false);
  });

  it.each(Object.keys(TABELA).map(Number))('%s: fixos nacionais, incluindo 20 de novembro', (ano) => {
    const c = chaves(ano);
    for (const data of ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25']) {
      expect(c).toContain(`${ano}-${data}`);
    }
  });

  it('não repete o mesmo dia para Carnaval e Quarta-feira de Cinzas', () => {
    const lista = feriadosDoAno(2026, null);
    expect(new Set(lista.map((f) => f.chave)).size).toBe(lista.length);
  });

  it('virada de ano: 31/12 e 01/01 não somem nem se repetem', () => {
    expect(chaves(2026).filter((c) => c === '2026-01-01')).toHaveLength(1);
    expect(chaves(2026).filter((c) => c === '2026-12-25')).toHaveLength(1);
    expect(chaves(2027).filter((c) => c === '2027-01-01')).toHaveLength(1);
  });

  it('semanas entre meses: Carnaval de 2029 começa no fim de fevereiro na grade', () => {
    expect(chaves(2029)).toContain('2029-02-12');
    expect(chaves(2029)).toContain('2029-02-14');
  });
});

describe('cidade e estado', () => {
  it('sem cidade: só nacionais, sem estaduais', () => {
    expect(feriadosDoAno(2026, null).every((f) => f.origem === 'nacional')).toBe(true);
  });

  it('cidade em SP inclui 9 de julho como estadual', () => {
    const lista = feriadosDoAno(2026, { region: 'São Paulo', country: 'Brasil' });
    const sp = lista.find((f) => f.chave === '2026-07-09');
    expect(sp?.origem).toBe('estadual');
  });

  it('estado com nome sem acento também resolve', () => {
    expect(chaves(2026, { region: 'Sao Paulo', country: 'Brasil' })).toContain('2026-07-09');
  });

  it('Pernambuco: 6 de março como estadual (Lei 16.059/2017)', () => {
    expect(feriadosDoAno(2026, { region: 'Pernambuco', country: 'Brasil' }).find((f) => f.chave === '2026-03-06')?.origem).toBe('estadual');
  });

  it('todo estado listado tem lei e fonte oficial', () => {
    for (const regiao of ['Acre', 'Amazonas', 'São Paulo', 'Pernambuco', 'Piauí', 'Rio Grande do Norte', 'Rondônia']) {
      const itens = feriadosEstaduais(regiao);
      expect(itens.length).toBeGreaterThan(0);
      for (const item of itens) expect(item.fonte).toMatch(/^https:\/\//);
    }
  });

  it('estado sem lista (Ceará) mantém só os nacionais', () => {
    expect(feriadosDoAno(2026, { region: 'Ceará', country: 'Brasil' }).some((f) => f.origem === 'estadual')).toBe(false);
  });

  it('país diferente de Brasil: nenhum feriado', () => {
    expect(feriadosDoAno(2026, { region: 'Lisboa', country: 'Portugal' })).toEqual([]);
  });

  it('indiceFeriados agrupa por dia', () => {
    const indice = indiceFeriados(feriadosDoAno(2026, { region: 'São Paulo', country: 'Brasil' }));
    expect(indice['2026-07-09']?.[0].nome).toContain('Revolução');
    expect(indice['2026-01-01']?.[0].nome).toBe('Confraternização Universal');
  });
});
