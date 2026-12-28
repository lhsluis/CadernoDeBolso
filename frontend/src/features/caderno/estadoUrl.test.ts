import { describe, expect, it } from 'vitest';
import { estadoDaUrl, paramsDoEstado } from './estadoUrl';

const HOJE = '2026-12-28';

describe('estadoDaUrl', () => {
  it('usa mês e hoje quando a URL não tem parâmetros', () => {
    expect(estadoDaUrl(new URLSearchParams(''), HOJE)).toEqual({ visao: 'mes', data: HOJE });
  });

  it('lê visão e data válidas', () => {
    expect(estadoDaUrl(new URLSearchParams('visao=semana&data=2026-12-28'), HOJE)).toEqual({ visao: 'semana', data: '2026-12-28' });
  });

  it('cai no padrão para visão desconhecida', () => {
    expect(estadoDaUrl(new URLSearchParams('visao=anual&data=2027-01-03'), HOJE)).toEqual({ visao: 'mes', data: '2027-01-03' });
  });

  it('cai em hoje para data inválida ou inexistente', () => {
    expect(estadoDaUrl(new URLSearchParams('visao=dia&data=2026-02-30'), HOJE).data).toBe(HOJE);
    expect(estadoDaUrl(new URLSearchParams('visao=dia&data=ontem'), HOJE).data).toBe(HOJE);
    expect(estadoDaUrl(new URLSearchParams('visao=dia&data=2026-13-01'), HOJE).data).toBe(HOJE);
  });

  it('aceita o ano bissexto em 29/02', () => {
    expect(estadoDaUrl(new URLSearchParams('data=2028-02-29'), HOJE).data).toBe('2028-02-29');
    expect(estadoDaUrl(new URLSearchParams('data=2027-02-29'), HOJE).data).toBe(HOJE);
  });
});

describe('paramsDoEstado', () => {
  it('leva visão e data, e a leitura volta ao mesmo estado', () => {
    const estado = { visao: 'ano' as const, data: '2026-07-04' };
    const params = paramsDoEstado(estado);
    expect(params.get('visao')).toBe('ano');
    expect(estadoDaUrl(params, HOJE)).toEqual(estado);
  });
});
