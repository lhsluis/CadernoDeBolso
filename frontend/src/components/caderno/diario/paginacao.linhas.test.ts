import { describe, expect, it } from 'vitest';
import { linhasDaJanela, LINHAS_MAXIMAS, LINHAS_MINIMAS } from './paginacao';

// Oito tamanhos (320x640, 360x640, 390x844, 412x915, 780x360, 810x1080, 1080x810, 1366x768) com o topo do livro
// medido na tela de Notas (cabeçalho do app 80 ou 112 px, barra de 52 px).
describe('linhasDaJanela', () => {
  const casos: Array<[string, number, number, number]> = [
    ['320x640', 640, 176, LINHAS_MINIMAS],
    ['360x640', 640, 176, LINHAS_MINIMAS],
    ['390x844', 844, 176, 13],
    ['412x915', 915, 176, 15],
    ['780x360', 360, 144, LINHAS_MINIMAS],
    ['810x1080', 1080, 144, 21],
    ['1080x810', 810, 144, 13],
    ['1366x768', 768, 144, 12],
  ];
  for (const [nome, altura, topo, esperado] of casos) {
    it(`${nome}: ${esperado} linhas`, () => {
      expect(linhasDaJanela(altura, topo)).toBe(esperado);
    });
  }

  it('nunca passa do mínimo nem do máximo', () => {
    expect(linhasDaJanela(100, 500)).toBe(LINHAS_MINIMAS);
    expect(linhasDaJanela(5000, 0)).toBe(LINHAS_MAXIMAS);
  });

  it('janela mais alta cabe mais linhas, sem nunca diminuir', () => {
    let anterior = 0;
    for (let altura = 500; altura <= 1200; altura += 40) {
      const atual = linhasDaJanela(altura, 150);
      expect(atual).toBeGreaterThanOrEqual(anterior);
      anterior = atual;
    }
  });
});
