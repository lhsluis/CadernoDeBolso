import { describe, expect, it } from 'vitest';
import { caminhoDoLembrete, montarNotificacao, planoDeClique, tagDoLembrete, TITULO_OCULTO } from './notificacao';

const base = { t: 'Dentista', b: '10/03 às 14:00', id: 7, occ: '', ant: '30m', dia: '2027-03-10' };

describe('notificação de lembrete', () => {
  it('dois avisos da mesma ocorrência têm tags diferentes (o segundo não substitui o primeiro)', () => {
    const umDiaAntes = tagDoLembrete({ ...base, ant: '1d' });
    const dezMinAntes = tagDoLembrete({ ...base, ant: '10m' });
    expect(umDiaAntes).not.toBe(dezMinAntes);
  });

  it('a notificação alerta de novo mesmo com a mesma tag (renotify)', () => {
    expect(montarNotificacao(base).opcoes.renotify).toBe(true);
  });

  it('título e horário vêm do servidor; sem dados, usa o texto genérico', () => {
    const n = montarNotificacao(base);
    expect(n.titulo).toBe('Dentista');
    expect(n.opcoes.body).toBe('10/03 às 14:00');
    expect(montarNotificacao({}).titulo).toBe(TITULO_OCULTO);
  });

  it('o toque leva ao dia, com id, ocorrência e dia (sem título na URL)', () => {
    const url = caminhoDoLembrete({ ...base, occ: '2027-03-10' });
    expect(url).toBe('/?visao=dia&data=2027-03-10&lembrete=7%7C2027-03-10%7C2027-03-10');
    expect(url).not.toContain('Dentista');
    expect(caminhoDoLembrete({})).toBe('/');
  });
});

describe('toque na notificação', () => {
  it('com aba aberta, foca e manda a rota para dentro do app (sem recarregar a página)', () => {
    expect(planoDeClique(1)).toBe('focar-e-avisar');
    expect(planoDeClique(3)).toBe('focar-e-avisar');
  });

  it('sem aba aberta, abre uma janela nova', () => {
    expect(planoDeClique(0)).toBe('abrir-janela');
  });
});
