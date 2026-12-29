import { describe, expect, it } from 'vitest';
import { chaveParaBytes, nomeDoAparelho } from './navegador';
import { lembretesEscolhidos, opcoesParaAtividade, valorCompativel } from './opcoes';

describe('opções de lembrete', () => {
  it('com horário oferece na hora, antecedências e um dia antes; sem horário, dia às 8h e véspera às 20h', () => {
    expect(opcoesParaAtividade(true).map((o) => o.valor)).toEqual(['', 'at', '10m', '30m', '1h', '1d']);
    expect(opcoesParaAtividade(false).map((o) => o.valor)).toEqual(['', 'day8', 'eve20']);
  });

  it('um valor que não cabe no tipo atual vira Nenhum', () => {
    expect(valorCompativel('1h', false)).toBe('');
    expect(valorCompativel('day8', true)).toBe('');
    expect(valorCompativel('30m', true)).toBe('30m');
  });

  it('a lista enviada não tem vazios, repetidos, nem mais de dois', () => {
    expect(lembretesEscolhidos(['', 'at', 'at'])).toEqual(['at']);
    expect(lembretesEscolhidos(['1h', '', '10m'])).toEqual(['1h', '10m']);
    expect(lembretesEscolhidos(['1h', '10m', '1d'])).toEqual(['1h', '10m']);
    expect(lembretesEscolhidos([])).toEqual([]);
  });
});

describe('aparelho', () => {
  it('nome amigável com navegador e sistema, sem dados pessoais', () => {
    expect(nomeDoAparelho('Mozilla/5.0 (Windows NT 10.0; Win64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36')).toBe(
      'Chrome no Windows',
    );
    expect(nomeDoAparelho('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1')).toBe(
      'Safari no iPhone',
    );
    expect(nomeDoAparelho('Mozilla/5.0 (Linux; Android 14) Chrome/126.0 Mobile Safari/537.36 Edg/126.0')).toBe('Edge no Android');
    expect(nomeDoAparelho('algo estranho')).toBe('Navegador');
  });

  it('converte a chave pública base64url para bytes', () => {
    // 0xfb 0xff -> "-_8" em base64url (sem preenchimento)
    expect(Array.from(chaveParaBytes('-_8'))).toEqual([0xfb, 0xff]);
    expect(Array.from(chaveParaBytes('AQI'))).toEqual([1, 2]);
  });
});
