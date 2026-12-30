import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { notaDaApi, resumoDaApi } from './mapeamento';
import { DURACAO_VIRADA_MS } from './paginacao';

const resumo = {
  id: 7,
  date: '2026-12-29',
  title: 'Conversa com a irmã',
  excerpt: 'Ficou decidido: vamos de carro.',
  created_at: '2026-12-29T09:15:00Z',
  updated_at: '2026-12-29T09:15:00Z',
};

describe('mapeamento das notas do diário', () => {
  it('converte o resumo: id como texto, dia como chave e criação em milissegundos', () => {
    expect(resumoDaApi(resumo)).toEqual({
      id: '7',
      chave: '2026-12-29',
      titulo: 'Conversa com a irmã',
      trecho: 'Ficou decidido: vamos de carro.',
      criadaEm: Date.parse('2026-12-29T09:15:00Z'),
    });
  });

  it('a nota completa traz o corpo', () => {
    expect(notaDaApi({ ...resumo, body: 'Linha 1\nLinha 2' })).toMatchObject({ id: '7', corpo: 'Linha 1\nLinha 2' });
  });

  it('data de criação inválida vira 0 (ordem de desempate, sem erro)', () => {
    expect(resumoDaApi({ ...resumo, created_at: 'nao-e-data' }).criadaEm).toBe(0);
  });
});

describe('virada de página do diário', () => {
  it('a constante em JS é a mesma duração da variável CSS (850 ms)', () => {
    const css = readFileSync(new URL('./diario.css', import.meta.url), 'utf8');
    expect(css).toMatch(/--diario-virada:\s*850ms;/);
    expect(DURACAO_VIRADA_MS).toBe(850);
  });
});
