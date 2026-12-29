// A busca da Ajuda acha as novidades: "sino", "feriado", "imprimir" e "adesivo" aparecem em algum guia
// (pergunta, passos ou rótulos), e cada funcionalidade nova tem um guia próprio.
import { describe, expect, it } from 'vitest';
import { SECOES, normalizarBusca, type Guia } from './conteudoAjuda';

function todosGuias(): Guia[] {
  return SECOES.flatMap((secao) => (secao.blocos ?? []).flatMap((bloco) => bloco.guias));
}

function textoDoGuia(guia: Guia): string {
  return normalizarBusca([guia.pergunta, ...guia.passos, ...guia.rotulos].join(' | '));
}

function guiasQueContem(termo: string): string[] {
  const t = normalizarBusca(termo);
  return todosGuias()
    .filter((guia) => textoDoGuia(guia).includes(t))
    .map((guia) => guia.id);
}

describe('busca da Ajuda acha as novidades', () => {
  it.each(['sino', 'feriado', 'imprimir', 'adesivo'])('encontra "%s" em algum guia', (termo) => {
    expect(guiasQueContem(termo).length).toBeGreaterThan(0);
  });

  it('cada novidade tem um guia próprio', () => {
    const ids = todosGuias().map((guia) => guia.id);
    for (const id of ['sino-avisos', 'ver-feriados', 'imprimir-pdf', 'adesivos', 'enfeitar-pagina']) {
      expect(ids, id).toContain(id);
    }
  });
});
