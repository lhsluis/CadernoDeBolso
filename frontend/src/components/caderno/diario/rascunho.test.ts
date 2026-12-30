import { beforeEach, describe, expect, it } from 'vitest';
import {
  apagarRascunhoDiario,
  apagarRascunhosDoDiario,
  encerrarRascunhoDiario,
  gravarRascunhoDiario,
  IDADE_MAXIMA_RASCUNHO_MS,
  lerRascunhoDiario,
  rascunhosNovosNoIntervalo,
  reabrirRascunhoDiario,
} from './rascunho';

// Armazenamento em memória no lugar do localStorage (o teste roda em node).
function criarStorage() {
  const dados = new Map<string, string>();
  return {
    getItem: (chave: string) => dados.get(chave) ?? null,
    setItem: (chave: string, valor: string) => void dados.set(chave, valor),
    removeItem: (chave: string) => void dados.delete(chave),
    key: (indice: number) => [...dados.keys()][indice] ?? null,
    get length() {
      return dados.size;
    },
  };
}

const NOVA = { tipo: 'nova', chave: '2028-03-10' } as const;
const EDITAR = { tipo: 'editar', id: 7 } as const;
const T = 1_800_000_000_000;

describe('rascunho das notas do diário', () => {
  beforeEach(() => {
    (globalThis as { window?: unknown }).window = { localStorage: criarStorage() };
    apagarRascunhosDoDiario();
  });

  it('guarda e lê o rascunho da conta, sem misturar com outra conta', () => {
    gravarRascunhoDiario(1, NOVA, { titulo: 'Ideia', corpo: 'Linha' }, T);
    expect(lerRascunhoDiario(1, NOVA, T)).toMatchObject({ titulo: 'Ideia', corpo: 'Linha' });
    expect(lerRascunhoDiario(2, NOVA, T)).toBeNull();
  });

  it('texto vazio apaga o rascunho', () => {
    gravarRascunhoDiario(1, NOVA, { titulo: 'Ideia', corpo: 'Linha' }, T);
    gravarRascunhoDiario(1, NOVA, { titulo: '  ', corpo: '' }, T);
    expect(lerRascunhoDiario(1, NOVA, T)).toBeNull();
  });

  it('nova nota e edição têm rascunhos separados', () => {
    gravarRascunhoDiario(1, NOVA, { titulo: 'Nova', corpo: 'a' }, T);
    gravarRascunhoDiario(1, EDITAR, { titulo: 'Editada', corpo: 'b' }, T);
    expect(lerRascunhoDiario(1, NOVA, T)?.titulo).toBe('Nova');
    expect(lerRascunhoDiario(1, EDITAR, T)?.titulo).toBe('Editada');
  });

  it('depois de encerrada (salva, descartada ou apagada), gravações atrasadas não voltam', () => {
    gravarRascunhoDiario(1, NOVA, { titulo: 'Ideia', corpo: 'Linha' }, T);
    encerrarRascunhoDiario(1, NOVA);
    gravarRascunhoDiario(1, NOVA, { titulo: 'Ideia', corpo: 'Linha' }, T + 1);
    expect(lerRascunhoDiario(1, NOVA, T)).toBeNull();
    reabrirRascunhoDiario(1, NOVA);
    gravarRascunhoDiario(1, NOVA, { titulo: 'De novo', corpo: 'x' }, T + 2);
    expect(lerRascunhoDiario(1, NOVA, T)?.titulo).toBe('De novo');
  });

  it('rascunho com mais de 30 dias é descartado', () => {
    gravarRascunhoDiario(1, NOVA, { titulo: 'Antigo', corpo: 'x' }, T);
    expect(lerRascunhoDiario(1, NOVA, T + IDADE_MAXIMA_RASCUNHO_MS + 1)).toBeNull();
    expect(lerRascunhoDiario(1, NOVA, T)).toBeNull();
  });

  it('apagar um alvo não mexe nos outros', () => {
    gravarRascunhoDiario(1, NOVA, { titulo: 'A', corpo: 'x' }, T);
    gravarRascunhoDiario(1, EDITAR, { titulo: 'B', corpo: 'y' }, T);
    apagarRascunhoDiario(1, NOVA);
    expect(lerRascunhoDiario(1, NOVA, T)).toBeNull();
    expect(lerRascunhoDiario(1, EDITAR, T)?.titulo).toBe('B');
  });

  it('lista só os rascunhos de notas novas do intervalo, em ordem de dia', () => {
    gravarRascunhoDiario(1, { tipo: 'nova', chave: '2028-03-12' }, { titulo: 'Quarta', corpo: 'x' }, T);
    gravarRascunhoDiario(1, { tipo: 'nova', chave: '2028-03-10' }, { titulo: 'Segunda', corpo: 'x' }, T);
    gravarRascunhoDiario(1, { tipo: 'nova', chave: '2028-03-20' }, { titulo: 'Fora', corpo: 'x' }, T);
    gravarRascunhoDiario(1, EDITAR, { titulo: 'Editar', corpo: 'x' }, T);
    const lista = rascunhosNovosNoIntervalo(1, '2028-03-10', '2028-03-16', T);
    expect(lista.map((item) => item.chave)).toEqual(['2028-03-10', '2028-03-12']);
  });

  it('sair da conta apaga os rascunhos de todas as contas deste aparelho', () => {
    gravarRascunhoDiario(1, NOVA, { titulo: 'A', corpo: 'x' }, T);
    gravarRascunhoDiario(2, NOVA, { titulo: 'B', corpo: 'y' }, T);
    apagarRascunhosDoDiario();
    expect(lerRascunhoDiario(1, NOVA, T)).toBeNull();
    expect(lerRascunhoDiario(2, NOVA, T)).toBeNull();
  });

  it('falha do armazenamento não quebra: nada é guardado e nada lança erro', () => {
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: () => {
          throw new Error('bloqueado');
        },
        setItem: () => {
          throw new Error('cheio');
        },
        removeItem: () => {
          throw new Error('bloqueado');
        },
        key: () => null,
        length: 0,
      },
    };
    expect(() => gravarRascunhoDiario(1, NOVA, { titulo: 'A', corpo: 'x' }, T)).not.toThrow();
    expect(lerRascunhoDiario(1, NOVA, T)).toBeNull();
  });
});
