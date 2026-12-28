import { describe, expect, it } from 'vitest';
import { escolherLugarLivre, fracaoNaCaixa, regiaoSobPonto, type Retangulo } from './lugar';

const caixa = (esquerda: number, topo: number, direita: number, base: number): Retangulo => ({ esquerda, topo, direita, base });

describe('região sob o ponto', () => {
  const regioes = [
    { nome: 'cabecalho', caixa: caixa(0, 0, 500, 100) },
    { nome: 'semana-dia-2', caixa: caixa(100, 120, 180, 400) },
  ];

  it('escolhe a região menor que contém o ponto', () => {
    expect(regiaoSobPonto(regioes, 150, 200)?.nome).toBe('semana-dia-2');
    expect(regiaoSobPonto(regioes, 20, 50)?.nome).toBe('cabecalho');
  });

  it('fora de todas, nenhuma', () => {
    expect(regiaoSobPonto(regioes, 900, 900)).toBeNull();
  });

  it('fração dentro da caixa, com prendimento de 0 a 1', () => {
    expect(fracaoNaCaixa(caixa(100, 120, 180, 400), 140, 260)).toEqual({ x: 0.5, y: 0.5 });
    expect(fracaoNaCaixa(caixa(100, 120, 180, 400), 900, -50)).toEqual({ x: 1, y: 0 });
  });
});

describe('lugar livre sem texto', () => {
  const candidato = (regiao: string, x: number, y: number) => ({ regiao, tela: { x, y }, caixa: caixa(0, 0, 400, 800) });

  it('não escolhe ponto em cima de texto (com folga)', () => {
    const textos = [caixa(0, 0, 400, 300)]; // cabeçalho inteiro é texto
    const escolhido = escolherLugarLivre([candidato('cabecalho', 50, 100), candidato('horas', 50, 500)], textos, []);
    expect(escolhido?.regiao).toBe('horas');
  });

  it('entre os livres, o mais longe dos adesivos já colados', () => {
    const livres = [candidato('horas', 50, 500), candidato('postits', 350, 700)];
    const escolhido = escolherLugarLivre(livres, [], [{ x: 50, y: 500 }]);
    expect(escolhido?.regiao).toBe('postits');
  });

  it('se tudo cai em texto, o ponto com menos textos por cima', () => {
    const textos = [caixa(0, 0, 400, 800), caixa(0, 0, 200, 200)];
    const escolhido = escolherLugarLivre([candidato('horas', 50, 100), candidato('horas', 300, 700)], textos, []);
    expect(escolhido?.tela).toEqual({ x: 300, y: 700 });
  });

  it('sem candidatos, nulo', () => {
    expect(escolherLugarLivre([], [], [])).toBeNull();
  });
});
