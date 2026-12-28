import { describe, expect, it } from 'vitest';
import { condicoesDoDia, diaAnterior, escolherDicas, grupoDoTempo, type PrevisaoDia } from './clima';
import { DICAS, type CondicaoClima } from './dicasClima';

const base: PrevisaoDia = { date: '2026-12-28', min: 16, max: 18, rain_probability: 10, code: 3, summary: '' };
const TODAS: CondicaoClima[] = [
  'trovoada', 'calorExtremo', 'umidadeMuitoBaixa', 'ventoForte', 'uvMuitoAlto', 'chuvaForte', 'geada',
  'chuvaProvavel', 'frioIntenso', 'calor', 'abafado', 'frio', 'uvAlto', 'garoa', 'neblina', 'amplitude',
  'porDoSol', 'ameno', 'geral',
];

describe('grupoDoTempo', () => {
  it('agrupa os códigos WMO nos desenhos', () => {
    expect(grupoDoTempo(0)).toBe('sol');
    expect(grupoDoTempo(2)).toBe('parcial');
    expect(grupoDoTempo(3)).toBe('nublado');
    expect(grupoDoTempo(48)).toBe('neblina');
    expect(grupoDoTempo(63)).toBe('chuva');
    expect(grupoDoTempo(81)).toBe('chuva');
    expect(grupoDoTempo(73)).toBe('neve');
    expect(grupoDoTempo(96)).toBe('tempestade');
    expect(grupoDoTempo(999)).toBe('nublado');
  });
});

describe('condicoesDoDia', () => {
  it('dia comum cai na condição geral', () => {
    expect(condicoesDoDia(base)).toEqual(['geral']);
  });

  it('usa os limiares documentados', () => {
    expect(condicoesDoDia({ ...base, max: 30, code: 3 })).toContain('calor');
    expect(condicoesDoDia({ ...base, max: 35 })).toContain('calorExtremo');
    expect(condicoesDoDia({ ...base, max: 35 })).not.toContain('calor');
    expect(condicoesDoDia({ ...base, min: 12 })).toContain('frio');
    expect(condicoesDoDia({ ...base, min: 5 })).toContain('frioIntenso');
    expect(condicoesDoDia({ ...base, min: 3 })).toContain('geada');
    expect(condicoesDoDia({ ...base, min: 8, max: 21 })).toContain('amplitude');
    expect(condicoesDoDia({ ...base, rain_probability: 50 })).toContain('chuvaProvavel');
  });

  it('umidade, UV, chuva em volume e vento vêm dos campos novos', () => {
    expect(condicoesDoDia({ ...base, humidity_min: 29 })).toContain('umidadeMuitoBaixa');
    expect(condicoesDoDia({ ...base, humidity_min: 30 })).not.toContain('umidadeMuitoBaixa');
    expect(condicoesDoDia({ ...base, uv_max: 6 })).toContain('uvAlto');
    expect(condicoesDoDia({ ...base, uv_max: 8 })).toContain('uvMuitoAlto');
    expect(condicoesDoDia({ ...base, uv_max: 11 })).toContain('uvMuitoAlto');
    expect(condicoesDoDia({ ...base, precipitation_sum: 10 })).toContain('chuvaForte');
    expect(condicoesDoDia({ ...base, wind_gust_max: 50 })).toContain('ventoForte');
    expect(condicoesDoDia({ ...base, humidity_mean: 70, max: 28 })).toContain('abafado');
    expect(condicoesDoDia({ ...base, code: 1, sunset: '2026-12-28T18:55' })).toContain('porDoSol');
  });

  it('campos ausentes ou nulos não disparam condição', () => {
    const antigo = { ...base, humidity_min: null, uv_max: null, precipitation_sum: null, wind_gust_max: null };
    expect(condicoesDoDia(antigo)).toEqual(['geral']);
  });

  it('códigos WMO disparam garoa, neblina e trovoada', () => {
    expect(condicoesDoDia({ ...base, code: 53 })).toContain('garoa');
    expect(condicoesDoDia({ ...base, code: 45 })).toContain('neblina');
    expect(condicoesDoDia({ ...base, code: 96 })).toContain('trovoada');
  });
});

describe('coleção de dicas', () => {
  it('tem pelo menos 70 dicas, todas com id único e até 90 caracteres', () => {
    expect(DICAS.length).toBeGreaterThanOrEqual(70);
    expect(new Set(DICAS.map((d) => d.id)).size).toBe(DICAS.length);
    for (const dica of DICAS) expect(dica.texto.length).toBeLessThanOrEqual(90);
  });

  it('cada condição tem dica útil e dica bem-humorada', () => {
    for (const condicao of TODAS) {
      expect(DICAS.some((d) => d.condicao === condicao && d.tipo === 'util')).toBe(true);
      expect(DICAS.some((d) => d.condicao === condicao && d.tipo === 'humor')).toBe(true);
    }
  });
});

describe('escolherDicas', () => {
  it('é estável no mesmo dia e cidade', () => {
    const a = escolherDicas(base, 'São Paulo');
    const b = escolherDicas(base, 'São Paulo');
    expect(a.util.id).toBe(b.util.id);
    expect(a.humor?.id).toBe(b.humor?.id);
  });

  it('a dica útil vem da condição mais importante: trovoada antes de calor', () => {
    const dia = { ...base, code: 95, max: 36, min: 25 };
    const escolha = escolherDicas(dia, 'Recife');
    expect(escolha.util.condicao).toBe('trovoada');
    expect(escolha.util.tipo).toBe('util');
    expect(escolha.risco).toBe(true);
  });

  it('com risco, a piada não minimiza: nada de dia ameno ou pôr do sol', () => {
    const dia = { ...base, max: 24, min: 18, rain_probability: 10, code: 0, sunset: '2026-12-28T18:55',
                  humidity_min: 25 };
    for (const cidade of ['A', 'B', 'C', 'D', 'E', 'F']) {
      const escolha = escolherDicas(dia, cidade);
      expect(escolha.risco).toBe(true);
      expect(escolha.util.condicao).toBe('umidadeMuitoBaixa');
      expect(['ameno', 'porDoSol', 'geral']).not.toContain(escolha.humor?.condicao);
    }
  });

  it('dia de risco sem piada segura não inventa humor', () => {
    const escolha = escolherDicas({ ...base, code: 95 }, 'X');
    expect(escolha.humor?.condicao).not.toBe('geral');
  });

  it('muda entre dias e não repete a dica do dia anterior', () => {
    const dias = Array.from({ length: 20 }, (_, i) => ({ ...base, date: `2026-12-${String(i + 1).padStart(2, '0')}`, max: 31 }));
    const escolhas = dias.map((d) => escolherDicas(d, 'Porto Alegre').util.id);
    for (let i = 1; i < escolhas.length; i += 1) {
      expect(escolhas[i]).not.toBe(escolhas[i - 1]);
    }
  });

  it('o botão "outra dica" troca a escolha', () => {
    const dia = { ...base, max: 31, code: 0 };
    const ids = new Set([0, 1, 2, 3, 4].map((v) => escolherDicas(dia, 'Recife', v).util.id));
    expect(ids.size).toBeGreaterThan(1);
  });

  it('dia sem condição especial cai na geral, com útil e bem-humorada', () => {
    const escolha = escolherDicas(base, 'Recife');
    expect(escolha.condicoes).toEqual(['geral']);
    expect(escolha.util.condicao).toBe('geral');
    expect(escolha.humor?.condicao).toBe('geral');
  });
});

describe('diaAnterior', () => {
  it('volta um dia, inclusive na virada de mês e ano', () => {
    expect(diaAnterior('2026-12-28')).toBe('2026-12-27');
    expect(diaAnterior('2027-01-01')).toBe('2026-12-31');
    expect(diaAnterior('2026-03-01')).toBe('2026-02-28');
  });
});
