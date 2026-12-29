import { beforeEach, describe, expect, it } from 'vitest';
import { escreverOtimista } from './escritas';
import { iniciarSessaoOffline, reiniciarLeituraOfflineParaTestes } from '../../../lib/leituraOffline';

const turno = () => new Promise<void>((r) => setTimeout(r, 0));

describe('escreverOtimista', () => {
  it('serializa escritas do mesmo item e termina no último estado', async () => {
    const enviados: boolean[] = [];
    const liberar: Array<() => void> = [];
    const tela = { done: false };
    const enviar = (valor: boolean) => () =>
      new Promise<void>((resolver) => {
        enviados.push(valor);
        liberar.push(resolver);
      });
    const aplicar = (c: { done: boolean }) => {
      tela.done = c.done;
    };
    const p1 = escreverOtimista({ chave: 's1', campos: { done: true }, base: { done: false }, aplicar, enviar: enviar(true), finalizar: () => undefined });
    const p2 = escreverOtimista({ chave: 's1', campos: { done: false }, base: { done: false }, aplicar, enviar: enviar(false), finalizar: () => undefined });
    expect(tela.done).toBe(false);
    await turno();
    expect(enviados).toEqual([true]);
    liberar[0]();
    await turno();
    expect(enviados).toEqual([true, false]);
    liberar[1]();
    expect(await p1).toBe(true);
    expect(await p2).toBe(true);
    expect(tela.done).toBe(false);
  });

  it('falha de uma escrita com outra pendente não reverte a tela; a última que falha volta ao último confirmado', async () => {
    const tela = { done: false };
    const aplicar = (c: { done: boolean }) => {
      tela.done = c.done;
    };
    const falha = async () => {
      throw new Error('x');
    };
    const ok = async () => undefined;
    let finais = 0;
    const fim = () => {
      finais++;
    };
    // 1) primeira falha, segunda ok: fica com o valor da segunda.
    const a1 = escreverOtimista({ chave: 'a', campos: { done: true }, base: { done: false }, aplicar, enviar: falha, finalizar: fim });
    const a2 = escreverOtimista({ chave: 'a', campos: { done: false }, base: { done: false }, aplicar, enviar: ok, finalizar: fim });
    expect([await a1, await a2]).toEqual([false, true]);
    expect(tela.done).toBe(false);
    expect(finais).toBe(1);

    // 2) primeira ok (confirma true), segunda falha: volta a true.
    tela.done = false;
    const b1 = escreverOtimista({ chave: 'b', campos: { done: true }, base: { done: false }, aplicar, enviar: ok, finalizar: fim });
    const b2 = escreverOtimista({ chave: 'b', campos: { done: false }, base: { done: false }, aplicar, enviar: falha, finalizar: fim });
    await b1;
    await b2;
    expect(tela.done).toBe(true);

    // 3) as duas falham: volta à base.
    tela.done = false;
    const c1 = escreverOtimista({ chave: 'c', campos: { done: true }, base: { done: false }, aplicar, enviar: falha, finalizar: fim });
    const c2 = escreverOtimista({ chave: 'c', campos: { done: false }, base: { done: false }, aplicar, enviar: falha, finalizar: fim });
    await c1;
    await c2;
    expect(tela.done).toBe(false);
  });
});

describe('escritas de sessões diferentes', () => {
  beforeEach(() => {
    (globalThis as { window?: unknown }).window = { localStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } };
    reiniciarLeituraOfflineParaTestes();
  });

  it('a escrita da conta nova não espera a escrita da conta anterior que ainda está em voo no mesmo item', async () => {
    iniciarSessaoOffline(1);
    let liberarPrimeira: () => void = () => undefined;
    const enviarPrimeira = () => new Promise<void>((r) => (liberarPrimeira = r));
    const enviarSegunda = async () => undefined;
    const primeira = escreverOtimista({ chave: 'atividade:5', campos: true, base: false, aplicar: () => undefined, enviar: enviarPrimeira, finalizar: () => undefined });
    iniciarSessaoOffline(2); // conta 2 entra enquanto a escrita da conta 1 ainda está em voo
    let enviouSegunda = false;
    const segunda = escreverOtimista({ chave: 'atividade:5', campos: false, base: true, aplicar: () => undefined, enviar: async () => { enviouSegunda = true; await enviarSegunda(); }, finalizar: () => undefined });
    await turno();
    expect(enviouSegunda, 'a escrita da conta 2 deve ser enviada sem esperar a da conta 1').toBe(true);
    expect(await segunda).toBe(true);
    liberarPrimeira();
    await primeira;
  });
});

describe('escrita que ainda está na fila quando a sessão muda', () => {
  beforeEach(() => {
    (globalThis as { window?: unknown }).window = { localStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } };
    reiniciarLeituraOfflineParaTestes();
  });

  it('a segunda escrita do mesmo alvo não é enviada depois da troca de conta', async () => {
    iniciarSessaoOffline(1);
    let liberarPrimeira: () => void = () => undefined;
    const primeira = escreverOtimista({ chave: 'atividade:9', campos: 'a', base: 'x', aplicar: () => undefined, enviar: () => new Promise<void>((r) => (liberarPrimeira = r)), finalizar: () => undefined });
    let enviouSegunda = false;
    const segunda = escreverOtimista({ chave: 'atividade:9', campos: 'b', base: 'x', aplicar: () => undefined, enviar: async () => { enviouSegunda = true; }, finalizar: () => undefined });
    iniciarSessaoOffline(2); // a conta 2 entra com a primeira ainda em voo e a segunda na fila
    liberarPrimeira();
    await primeira;
    await turno();
    expect(enviouSegunda, 'a escrita da conta 1 não pode sair com a sessão da conta 2').toBe(false);
    expect(await segunda).toBe(false);
  });
});
