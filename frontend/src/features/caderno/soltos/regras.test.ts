import { describe, expect, it } from 'vitest';
import type { AdesivoSolto } from '../../../api/types';
import {
  andarSelecao,
  descreverAdesivo,
  descreverPosicao,
  girarPara,
  gradeCandidatos,
  ordemDaFrente,
  posicaoLivre,
  prender,
  tamanhoVizinho,
} from './regras';

describe('posição e giro', () => {
  it('prende a fração entre 0 e 1 com três casas', () => {
    expect(prender(-0.2)).toBe(0);
    expect(prender(1.7)).toBe(1);
    expect(prender(0.123456)).toBe(0.123);
    expect(prender(Number.NaN)).toBe(0.5);
  });

  it('gira em passos de 15 graus e volta dentro de -180..180', () => {
    expect(girarPara(0, 1)).toBe(15);
    expect(girarPara(0, -1)).toBe(-15);
    expect(girarPara(170, 1)).toBe(-175);
    expect(girarPara(-170, -1)).toBe(175);
    expect(girarPara(165, 1)).toBe(180);
  });

  it('tamanho anda na escala e para nas pontas', () => {
    expect(tamanhoVizinho('pequeno', -1)).toBe('pequeno');
    expect(tamanhoVizinho('medio', 1)).toBe('grande');
    expect(tamanhoVizinho('grande', 1)).toBe('grande');
  });
});

describe('ordem e seleção', () => {
  const item = (ordem: number) => ({ ordem }) as Pick<AdesivoSolto, 'ordem'>;

  it('trazer para frente dá a maior ordem mais um', () => {
    expect(ordemDaFrente([])).toBe(0);
    expect(ordemDaFrente([item(0), item(4), item(2)])).toBe(5);
  });

  it('Tab percorre os adesivos em volta da lista', () => {
    expect(andarSelecao([10, 11, 12], null, 1)).toBe(10);
    expect(andarSelecao([10, 11, 12], 12, 1)).toBe(10);
    expect(andarSelecao([10, 11, 12], 10, -1)).toBe(12);
    expect(andarSelecao([], null, 1)).toBeNull();
  });
});

describe('lugar livre', () => {
  it('escolhe o candidato mais longe dos adesivos já colados', () => {
    const candidatos = gradeCandidatos({ x0: 0, y0: 0, x1: 1, y1: 1 }, 5, 5);
    const ocupadas = [{ x: 0.1, y: 0.1 }];
    const escolhido = posicaoLivre(ocupadas, candidatos);
    expect(escolhido).not.toBeNull();
    expect(escolhido!.x).toBeGreaterThan(0.5);
    expect(escolhido!.y).toBeGreaterThan(0.5);
  });

  it('sem nada colado, o primeiro candidato; sem candidatos, nulo', () => {
    expect(posicaoLivre([], [{ x: 0.3, y: 0.4 }])).toEqual({ x: 0.3, y: 0.4 });
    expect(posicaoLivre([], [])).toBeNull();
  });

  it('a grade fica dentro da área pedida', () => {
    const pontos = gradeCandidatos({ x0: 0.2, y0: 0.5, x1: 0.6, y1: 0.9 }, 4, 4);
    expect(pontos).toHaveLength(16);
    for (const ponto of pontos) {
      expect(ponto.x).toBeGreaterThanOrEqual(0.2);
      expect(ponto.x).toBeLessThanOrEqual(0.6);
      expect(ponto.y).toBeGreaterThanOrEqual(0.5);
      expect(ponto.y).toBeLessThanOrEqual(0.9);
    }
  });
});

describe('textos para leitor de tela', () => {
  it('descreve a posição aproximada', () => {
    expect(descreverPosicao(0.1, 0.1)).toBe('no alto à esquerda');
    expect(descreverPosicao(0.5, 0.5)).toBe('no centro');
    expect(descreverPosicao(0.9, 0.5)).toBe('no meio, à direita');
    expect(descreverPosicao(0.8, 0.9)).toBe('embaixo à direita');
  });

  it('anuncia emoji, posição, tamanho e giro', () => {
    const texto = descreverAdesivo({ emoji: '🌻', x: 0.1, y: 0.1, tamanho: 'grande', giro: -30 });
    expect(texto).toBe('Adesivo 🌻, no alto à esquerda, tamanho grande, girado 30 graus para a esquerda');
    expect(descreverAdesivo({ emoji: '🌙', x: 0.5, y: 0.5, tamanho: 'medio', giro: 0 })).toContain('reto');
  });
});
