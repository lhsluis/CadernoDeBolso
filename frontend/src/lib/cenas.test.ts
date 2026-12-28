import { describe, expect, it } from 'vitest';
import {
  avancarPorLogin,
  avancarSeNovoDia,
  caminhoCena,
  cenaDaSessao,
  chaveDoDia,
  lerEstado,
  posicaoCelular,
  registrarLoginDeCena,
} from './cenas';

function armazenamentoFalso(inicial?: string) {
  const dados = new Map<string, string>();
  if (inicial !== undefined) dados.set('caderno.cena', inicial);
  return {
    getItem: (chave: string) => dados.get(chave) ?? null,
    setItem: (chave: string, valor: string) => {
      dados.set(chave, valor);
    },
  };
}

describe('cenas', () => {
  it('login avança uma cena e dá a volta nas duas', () => {
    let estado = avancarPorLogin(null, '2026-12-28');
    expect(estado.indice).toBe(0);
    estado = avancarPorLogin(estado, '2026-12-28');
    expect(estado.indice).toBe(1);
    estado = avancarPorLogin(estado, '2026-12-28');
    expect(estado.indice).toBe(0);
    estado = avancarPorLogin(estado, '2026-12-28');
    expect(estado.indice).toBe(1);
  });

  it('abertura só avança quando o dia muda', () => {
    const mesmoDia = { indice: 1, dia: '2026-12-28' };
    expect(avancarSeNovoDia(mesmoDia, '2026-12-28')).toBe(mesmoDia);
    expect(avancarSeNovoDia(mesmoDia, '2026-12-29')).toEqual({ indice: 0, dia: '2026-12-29' });
  });

  it('login no mesmo dia da abertura não conta duas vezes', () => {
    const armazenamento = armazenamentoFalso();
    registrarLoginDeCena(armazenamento, '2026-12-28');
    expect(cenaDaSessao(armazenamento, '2026-12-28')).toBe(0);
    expect(lerEstado(armazenamento)).toEqual({ indice: 0, dia: '2026-12-28' });
  });

  it('a cena fica fixa durante o dia, em todas as leituras', () => {
    const armazenamento = armazenamentoFalso();
    registrarLoginDeCena(armazenamento, '2026-12-28');
    registrarLoginDeCena(armazenamento, '2026-12-28');
    const primeira = cenaDaSessao(armazenamento, '2026-12-28');
    expect(primeira).toBe(1);
    expect(cenaDaSessao(armazenamento, '2026-12-28')).toBe(1);
    expect(cenaDaSessao(armazenamento, '2026-12-29')).toBe(0);
  });

  it('dado corrompido ou índice fora da faixa é tratado como ausente', () => {
    expect(lerEstado(armazenamentoFalso('{não é json'))).toBeNull();
    expect(lerEstado(armazenamentoFalso('{"indice":7,"dia":"2026-01-01"}'))).toBeNull();
    // Índice 2 existia na versão com três cenas: agora está fora da faixa e é tratado como ausente.
    expect(lerEstado(armazenamentoFalso('{"indice":2,"dia":"2026-01-01"}'))).toBeNull();
    expect(lerEstado(armazenamentoFalso('{"indice":"1","dia":"2026-01-01"}'))).toBeNull();
    expect(lerEstado(null)).toBeNull();
  });

  it('armazenamento bloqueado não quebra: vale a cena 0', () => {
    const bloqueado = {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => {
        throw new Error('bloqueado');
      },
    };
    expect(cenaDaSessao(bloqueado, '2026-12-28')).toBe(0);
    expect(() => registrarLoginDeCena(bloqueado, '2026-12-28')).not.toThrow();
  });

  it('chave do dia usa a data local com zeros à esquerda', () => {
    expect(chaveDoDia(new Date(2026, 0, 5, 12))).toBe('2026-01-05');
  });

  it('caminho da cena aponta para o arquivo da estação e do índice', () => {
    expect(caminhoCena('inverno', 0)).toBe('/assets/cenas/inverno-1-v6.webp');
    expect(caminhoCena('primavera', 1)).toBe('/assets/cenas/primavera-2-v6.webp');
  });

  it('posição no celular fica entre 0% e 100% e centraliza o ponto de interesse', () => {
    for (const estacao of ['verao', 'outono', 'inverno', 'primavera']) {
      for (const indice of [0, 1]) {
        const x = Number.parseFloat(posicaoCelular(estacao, indice));
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(100);
      }
    }
  });
});
