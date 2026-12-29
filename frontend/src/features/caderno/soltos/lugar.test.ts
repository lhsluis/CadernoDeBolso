import { describe, expect, it } from 'vitest';
import {
  acharRegiaoNaDirecao,
  andarNaTela,
  destinoDoSolto,
  escolherLugarLivre,
  fracaoNaCaixa,
  regiaoMaisProxima,
  regiaoSobPonto,
  velocidadeDeRolagem,
  type Retangulo,
} from './lugar';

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

describe('arraste livre entre páginas', () => {
  // Página esquerda (0 a 480), dobra (480 a 500, sem região), página direita com um bloco menor dentro.
  const regioes = [
    { nome: 'mes-grade', caixa: caixa(20, 100, 460, 700) },
    { nome: 'cabecalho', caixa: caixa(20, 20, 460, 90) },
    { nome: 'pagina-direita', caixa: caixa(520, 20, 960, 700) },
    { nome: 'postits', caixa: caixa(540, 600, 940, 680) },
  ];

  it('solto numa região, vai para ela com a fração dela', () => {
    expect(destinoDoSolto(regioes, 740, 300)).toEqual({ regiao: 'pagina-direita', x: 0.5, y: 0.412 });
    expect(destinoDoSolto(regioes, 740, 640)).toEqual({ regiao: 'postits', x: 0.5, y: 0.5 });
  });

  it('solto na dobra ou fora, vai para a região mais próxima com a posição presa nas bordas', () => {
    expect(destinoDoSolto(regioes, 470, 300)).toEqual({ regiao: 'mes-grade', x: 1, y: 0.333 });
    expect(destinoDoSolto(regioes, 1200, 300)).toEqual({ regiao: 'pagina-direita', x: 1, y: 0.412 });
  });

  it('sem nenhuma região, null', () => {
    expect(destinoDoSolto([], 10, 10)).toBeNull();
  });

  it('região mais próxima ignora regiões sem área', () => {
    const comVazia = [...regioes, { nome: 'vazia', caixa: caixa(0, 0, 0, 0) }];
    expect(regiaoMaisProxima(comVazia, 0, 0)?.nome).toBe('cabecalho');
  });

  it('o passo da seta cai numa região: anda normalmente', () => {
    const ponto = andarNaTela(regioes, { x: 300, y: 300 }, 1, 0, 0.1);
    expect(ponto.x).toBeCloseTo(300 + 0.1 * 440);
    expect(regiaoSobPonto(regioes, ponto.x, ponto.y)?.nome).toBe('mes-grade');
  });

  it('o passo da seta cai na dobra: vai para a página direita (região vizinha)', () => {
    const ponto = andarNaTela(regioes, { x: 455, y: 300 }, 1, 0, 0.1);
    expect(ponto.x).toBeGreaterThan(520);
    expect(regiaoSobPonto(regioes, ponto.x, ponto.y)?.nome).toBe('pagina-direita');
  });

  it('sem vizinha na direção, o adesivo fica onde está', () => {
    expect(andarNaTela(regioes, { x: 300, y: 650 }, 0, 1, 0.1)).toEqual({ x: 300, y: 650 });
  });

  it('procura a região na direção, a partir de um ponto fora delas', () => {
    expect(acharRegiaoNaDirecao(regioes, 490, 300, 1, 0)).toEqual({ x: 522, y: 300 });
    expect(acharRegiaoNaDirecao(regioes, 490, 300, -1, 0, 10)).toBeNull();
  });
});

describe('rolagem automática perto da borda', () => {
  it('no meio da tela, parada', () => {
    expect(velocidadeDeRolagem(400, 0, 800)).toBe(0);
  });

  it('perto da borda de baixo, desce; perto da de cima (abaixo da barra fixa), sobe', () => {
    expect(velocidadeDeRolagem(790, 0, 800)).toBeGreaterThan(0);
    expect(velocidadeDeRolagem(10, 60, 800)).toBeLessThan(0);
    expect(velocidadeDeRolagem(400, 60, 800)).toBe(0);
  });
});
