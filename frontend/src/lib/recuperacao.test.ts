import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ESPERAS_DE_VOLTA_MS, relerAteVoltar } from './recuperacao';

describe('relerAteVoltar (releitura ao voltar a rede)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('relê de novo logo depois de uma falha e para quando a leitura dá certo', () => {
    const reler = vi.fn();
    let comUso = true;
    relerAteVoltar(reler, () => comUso);
    expect(reler).toHaveBeenCalledTimes(1);

    // A primeira releitura falhou (cópia continua em uso): a segunda sai na primeira espera, não em 30 s.
    vi.advanceTimersByTime(ESPERAS_DE_VOLTA_MS[0]);
    expect(reler).toHaveBeenCalledTimes(2);

    comUso = false; // a segunda deu certo
    vi.advanceTimersByTime(60_000);
    expect(reler).toHaveBeenCalledTimes(2);
  });

  it('a primeira nova tentativa acontece em menos de 5 s', () => {
    expect(ESPERAS_DE_VOLTA_MS[0]).toBeLessThan(5_000);
  });

  it('desiste depois da última espera, mesmo se ainda houver falha (o intervalo de 30 s cuida do resto)', () => {
    const reler = vi.fn();
    relerAteVoltar(reler, () => true);
    vi.advanceTimersByTime(60_000);
    expect(reler).toHaveBeenCalledTimes(1 + ESPERAS_DE_VOLTA_MS.length);
  });

  it('cancelar desliga as tentativas pendentes', () => {
    const reler = vi.fn();
    const cancelar = relerAteVoltar(reler, () => true);
    cancelar();
    vi.advanceTimersByTime(60_000);
    expect(reler).toHaveBeenCalledTimes(1);
  });
});
