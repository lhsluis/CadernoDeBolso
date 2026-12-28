import { describe, expect, it } from 'vitest';
import { criarArmazem, deveRelerAoVoltarFoco, LIMITE_CHAVES } from './armazem';
import { chaveIntervalo, faixaDaChave, faixaDoItem, faixasSeTocam, predicadoAfetado, CHAVE_UNICA } from './chaves';

function relogio(inicio = 1_000) {
  let agora = inicio;
  return { agora: () => agora, avancar: (ms: number) => (agora += ms) };
}

function adiada<T>() {
  let resolver!: (valor: T) => void;
  let rejeitar!: (erro: unknown) => void;
  const promessa = new Promise<T>((res, rej) => {
    resolver = res;
    rejeitar = rej;
  });
  return { promessa, resolver, rejeitar };
}

describe('chaves de intervalo', () => {
  it('monta e lê a faixa da chave', () => {
    expect(faixaDaChave(chaveIntervalo('2027-01-01', '2027-01-31'))).toEqual({ from: '2027-01-01', to: '2027-01-31' });
    expect(faixaDaChave(CHAVE_UNICA)).toBeNull();
  });

  it('detecta sobreposição de faixas, inclusive nas bordas', () => {
    const jan = { from: '2027-01-01', to: '2027-01-31' };
    expect(faixasSeTocam(jan, { from: '2027-01-31', to: '2027-02-10' })).toBe(true);
    expect(faixasSeTocam(jan, { from: '2027-02-01', to: '2027-02-10' })).toBe(false);
  });

  it('item de período usa a data final; sem período, um dia só', () => {
    expect(faixaDoItem('2027-03-05', null)).toEqual({ from: '2027-03-05', to: '2027-03-05' });
    expect(faixaDoItem('2027-03-05', '2027-03-08')).toEqual({ from: '2027-03-05', to: '2027-03-08' });
  });

  it('predicado invalida só intervalos que tocam; "todas" vale para intervalos de data', () => {
    const marco = chaveIntervalo('2027-03-01', '2027-03-31');
    const abril = chaveIntervalo('2027-04-01', '2027-04-30');
    const aMarco = predicadoAfetado([{ from: '2027-03-10', to: '2027-03-10' }]);
    expect(aMarco(marco)).toBe(true);
    expect(aMarco(abril)).toBe(false);
    expect(aMarco(CHAVE_UNICA)).toBe(false);
    expect(predicadoAfetado('todas')(abril)).toBe(true);
    expect(predicadoAfetado('todas')(CHAVE_UNICA)).toBe(false);
  });
});

describe('releitura ao voltar o foco', () => {
  it('só relê depois de 30 s desde o último pedido', () => {
    expect(deveRelerAoVoltarFoco(0, 29_999)).toBe(false);
    expect(deveRelerAoVoltarFoco(0, 30_000)).toBe(true);
  });
});

describe('criarArmazem', () => {
  it('carrega, guarda e marca o estado', async () => {
    const r = relogio();
    const arm = criarArmazem<number[]>(r.agora);
    await arm.carregar('a', async () => [1, 2]);
    const e = arm.ler('a');
    expect(e?.dados).toEqual([1, 2]);
    expect(e?.carregando).toBe(false);
    expect(e?.buscadoEm).toBe(1_000);
  });

  it('não dispara duas buscas para a mesma chave ao mesmo tempo', async () => {
    const arm = criarArmazem<number>();
    let chamadas = 0;
    const busca = () => {
      chamadas++;
      return Promise.resolve(1);
    };
    const p1 = arm.carregar('a', busca);
    const p2 = arm.carregar('a', busca);
    expect(p1).toBe(p2);
    await p1;
    expect(chamadas).toBe(1);
  });

  it('descarta resposta de busca superada pela invalidação', async () => {
    const arm = criarArmazem<string>();
    const lenta = adiada<string>();
    void arm.carregar('a', () => lenta.promessa);
    arm.invalidar((c) => c === 'a');
    await arm.carregar('a', async () => 'nova');
    lenta.resolver('velha');
    await lenta.promessa;
    await Promise.resolve();
    expect(arm.ler('a')?.dados).toBe('nova');
  });

  it('invalidar mantém os dados antigos visíveis e marca invalido', async () => {
    const arm = criarArmazem<number>();
    await arm.carregar('a', async () => 1);
    arm.invalidar((c) => c === 'a');
    expect(arm.ler('a')?.dados).toBe(1);
    expect(arm.ler('a')?.invalido).toBe(true);
  });

  it('erro fica na entrada sem rejeitar e mantém dados anteriores', async () => {
    const arm = criarArmazem<number>();
    await arm.carregar('a', async () => 1);
    await arm.carregar('a', async () => {
      throw new Error('falhou');
    });
    expect(arm.ler('a')?.dados).toBe(1);
    expect(arm.ler('a')?.erro).toBeInstanceOf(Error);
  });

  it('atualizarTodos muda só entradas com dados e notifica ouvintes', async () => {
    const arm = criarArmazem<number[]>();
    await arm.carregar('a', async () => [1]);
    arm.carregar('b', () => new Promise<number[]>(() => undefined));
    let avisos = 0;
    arm.assinar(() => avisos++);
    arm.atualizarTodos((d) => d.map((x) => x + 1));
    expect(arm.ler('a')?.dados).toEqual([2]);
    expect(arm.ler('b')?.dados).toBeUndefined();
    expect(avisos).toBe(1);
  });

  it('limita o número de chaves guardadas', async () => {
    const arm = criarArmazem<number>();
    for (let i = 0; i < LIMITE_CHAVES + 10; i++) await arm.carregar(`k${i}`, async () => i);
    let guardadas = 0;
    for (let i = 0; i < LIMITE_CHAVES + 10; i++) if (arm.ler(`k${i}`)) guardadas++;
    expect(guardadas).toBeLessThanOrEqual(LIMITE_CHAVES);
  });
});

describe('retenção, descarte de leituras e menos usado recentemente', () => {
  it('descartarLeituras: a resposta que chega depois não entra', async () => {
    const arm = criarArmazem<number>();
    let resolver!: (v: number) => void;
    void arm.carregar('a', () => new Promise<number>((r) => (resolver = r)));
    arm.descartarLeituras();
    resolver(5);
    await new Promise((r) => setTimeout(r, 0));
    expect(arm.ler('a')?.dados).toBeUndefined();
    expect(arm.ler('a')?.carregando).toBe(false);
  });

  it('chave com assinante ativo nunca é descartada', async () => {
    const arm = criarArmazem<number>();
    const soltar = arm.reter('visivel');
    await arm.carregar('visivel', async () => 1);
    for (let i = 0; i < LIMITE_CHAVES + 10; i++) await arm.carregar(`k${i}`, async () => i);
    expect(arm.ler('visivel')?.dados).toBe(1);
    soltar();
  });

  it('descarta o menos usado recentemente, não o primeiro inserido', async () => {
    const arm = criarArmazem<number>();
    for (let i = 0; i < LIMITE_CHAVES; i++) await arm.carregar(`k${i}`, async () => i);
    await arm.carregar('k0', async () => 0);
    await arm.carregar('novo', async () => 1);
    expect(arm.ler('k0')?.dados).toBe(0);
    expect(arm.ler('k1')).toBeUndefined();
  });
});
