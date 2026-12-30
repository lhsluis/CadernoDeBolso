import { describe, expect, it } from 'vitest';
import { montarLinhas, paginarLinhas, porFolhaDaAltura, primeiraVisivel, rotuloDiaCurto, trechoDoCorpo, type LinhaLista } from './paginacao';
import type { ResumoNota } from './tipos';

function nota(id: string, chave: string, criadaEm = 0): ResumoNota {
  return { id, chave, titulo: `Nota ${id}`, trecho: 'texto', criadaEm };
}

describe('montarLinhas', () => {
  it('põe as notas mais recentes primeiro e um rótulo por mês', () => {
    const linhas = montarLinhas([nota('a', '2026-11-03'), nota('b', '2026-12-29', 1), nota('c', '2026-12-29', 2)]);
    expect(linhas.map((l) => (l.tipo === 'mes' ? l.rotulo : l.nota.id))).toEqual([
      'Dezembro 2026',
      'c',
      'b',
      'Novembro 2026',
      'a',
    ]);
  });

  it('lista vazia não tem linhas', () => {
    expect(montarLinhas([])).toEqual([]);
  });
});

describe('paginarLinhas', () => {
  it('nenhuma folha passa da capacidade e nada se perde ou se repete', () => {
    const notas = Array.from({ length: 23 }, (_, i) => nota(`n${i}`, `2026-${String((i % 6) + 1).padStart(2, '0')}-10`, i));
    const linhas = montarLinhas(notas);
    const folhas = paginarLinhas(linhas, 5);
    expect(folhas.every((folha) => folha.length <= 5)).toBe(true);
    const achatadas = folhas.flat().filter((l): l is Extract<LinhaLista, { tipo: 'nota' }> => l.tipo === 'nota');
    expect(achatadas.map((l) => l.nota.id)).toEqual(linhas.filter((l) => l.tipo === 'nota').map((l) => (l as { nota: ResumoNota }).nota.id));
  });

  it('um rótulo de mês nunca fica no fim de uma folha', () => {
    const notas = [nota('a', '2026-10-01'), nota('b', '2026-10-02'), nota('c', '2026-09-30')];
    const folhas = paginarLinhas(montarLinhas(notas), 3);
    for (const folha of folhas) {
      const ultima = folha[folha.length - 1];
      expect(ultima.tipo).toBe('nota');
    }
  });

  it('sem notas, não há folhas', () => {
    expect(paginarLinhas([], 6)).toEqual([]);
  });
});

describe('porFolhaDaAltura', () => {
  it('conta só linhas inteiras', () => {
    expect(porFolhaDaAltura(320)).toBe(10);
    expect(porFolhaDaAltura(351)).toBe(10);
    expect(porFolhaDaAltura(31)).toBe(0);
  });
});

describe('trechoDoCorpo', () => {
  it('junta espaços e corta com reticências', () => {
    expect(trechoDoCorpo('  Um   texto\n\ncurto ')).toBe('Um texto curto');
    expect(trechoDoCorpo('a'.repeat(100), 10)).toBe('aaaaaaaaaa…');
  });
});

describe('rotuloDiaCurto', () => {
  it('dá o dia da semana abreviado e o número', () => {
    expect(rotuloDiaCurto({ ano: 2026, mes: 11, dia: 28 })).toBe('Seg 28');
  });
});

describe('primeiraVisivel', () => {
  it('em duas páginas começa sempre numa folha par e não passa do fim', () => {
    expect(primeiraVisivel(3, 7, true)).toBe(2);
    expect(primeiraVisivel(9, 4, true)).toBe(2);
    expect(primeiraVisivel(-1, 4, false)).toBe(0);
    expect(primeiraVisivel(5, 4, false)).toBe(3);
  });
});
