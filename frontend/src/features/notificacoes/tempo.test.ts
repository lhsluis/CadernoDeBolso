import { describe, expect, it } from 'vitest';
import { agruparPorDia, grupoDoDia, nomeAcessivel, rotuloDiaHora, rotuloHaQuanto, textoContador } from './tempo';
import type { ItemNotificacao } from '../../api/notificacoes';

const item = (id: number, day: string): ItemNotificacao => ({
  id, activity_id: id, occurrence_date: day, day, start_time: '14:00', title: `T${id}`, color: '#a9c5a0', serie: false,
  fire_at: `${day}T16:00:00+00:00`, minutes_ago: 0, read: false,
});

describe('grupos do sino', () => {
  it('hoje, ontem e anteriores pelo dia da atividade', () => {
    expect(grupoDoDia('2027-03-10', '2027-03-10')).toBe('hoje');
    expect(grupoDoDia('2027-03-11', '2027-03-10')).toBe('hoje');
    expect(grupoDoDia('2027-03-09', '2027-03-10')).toBe('ontem');
    expect(grupoDoDia('2027-03-08', '2027-03-10')).toBe('anteriores');
    expect(grupoDoDia('2027-02-28', '2027-03-01')).toBe('ontem');
  });

  it('agrupa pelo dia em que o aviso chegou, mantendo a ordem da lista', () => {
    const aviso = (id: number, dia: string) => ({ ...item(id, '2027-03-20'), fire_at: `${dia}T12:00:00` });
    const g = agruparPorDia([aviso(1, '2027-03-10'), aviso(2, '2027-03-09'), aviso(3, '2027-03-01')], '2027-03-10');
    expect(g.hoje.map((i) => i.id)).toEqual([1]);
    expect(g.ontem.map((i) => i.id)).toEqual([2]);
    expect(g.anteriores.map((i) => i.id)).toEqual([3]);
  });
});

describe('rótulos do sino', () => {
  it('há quanto tempo avisou', () => {
    expect(rotuloHaQuanto(0)).toBe('agora');
    expect(rotuloHaQuanto(5)).toBe('há 5 min');
    expect(rotuloHaQuanto(150)).toBe('há 2 h');
    expect(rotuloHaQuanto(60 * 24)).toBe('há 1 dia');
    expect(rotuloHaQuanto(60 * 24 * 3)).toBe('há 3 dias');
  });

  it('contador: 9+ acima de nove, e nome acessível com plural', () => {
    expect(textoContador(0)).toBeNull();
    expect(textoContador(3)).toBe('3');
    expect(textoContador(9)).toBe('9');
    expect(textoContador(10)).toBe('9+');
    expect(nomeAcessivel(0)).toBe('Notificações');
    expect(nomeAcessivel(1)).toBe('Notificações, 1 não lida');
    expect(nomeAcessivel(3)).toBe('Notificações, 3 não lidas');
  });

  it('dia e horário do item', () => {
    expect(rotuloDiaHora('2027-03-10', '14:00')).toBe('10/03 · 14:00');
    expect(rotuloDiaHora('2027-03-10', null)).toBe('10/03 · dia inteiro');
  });
});
