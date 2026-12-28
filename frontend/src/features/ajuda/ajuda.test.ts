// Protege a página de Ajuda de envelhecer: rótulos citados têm de existir no código, rotas têm de existir,
// âncoras são únicas e o que é só de administrador ou depende de adesivos fica escondido quando deve.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SECOES, normalizarBusca, secoesVisiveis, type Guia, type Item } from './conteudoAjuda';
import { TODOS_OS_ROTULOS } from './diagramas/rotulos';
import { FIGURAS_DA_SECAO, FIGURAS_DO_GUIA } from './diagramas/registro';

const SRC = fileURLToPath(new URL('../..', import.meta.url));

function arquivosFonte(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) return arquivosFonte(caminho);
    return /\.(ts|tsx)$/.test(nome) && !/\.test\.tsx?$/.test(nome) ? [caminho] : [];
  });
}

// Código do app sem a própria ajuda: um rótulo só conta se existe de verdade na tela.
const codigoDoApp = arquivosFonte(SRC)
  .filter((arquivo) => !arquivo.includes(join('features', 'ajuda')))
  .map((arquivo) => readFileSync(arquivo, 'utf8'))
  .join('\n');

const rotasDoApp = [...readFileSync(join(SRC, 'App.tsx'), 'utf8').matchAll(/path="([^"]+)"/g)].map((m) => m[1]);

function todosGuias(): Guia[] {
  return SECOES.flatMap((secao) => (secao.blocos ?? []).flatMap((bloco) => bloco.guias));
}

function todosItens(): Item[] {
  return SECOES.flatMap((secao) => secao.itens ?? []);
}

describe('conteúdo da ajuda', () => {
  it('todo rótulo citado existe no código do app', () => {
    const rotulos = [
      ...SECOES.flatMap((secao) => secao.rotulos ?? []),
      ...todosItens().flatMap((item) => item.rotulos ?? []),
      ...todosGuias().flatMap((guia) => guia.rotulos),
    ];
    const ausentes = rotulos.filter((rotulo) => !codigoDoApp.includes(rotulo));
    expect(ausentes).toEqual([]);
  });

  it('todo botão "Abrir" leva a uma rota que existe', () => {
    const destinos = todosGuias()
      .map((guia) => guia.ver?.rota)
      .filter((rota): rota is NonNullable<typeof rota> => rota !== undefined);
    expect(destinos.length).toBeGreaterThan(0);
    for (const rota of destinos) {
      expect(rotasDoApp).toContain(rota);
    }
  });

  it('seções, blocos e guias têm âncoras únicas e em formato de id', () => {
    const ids = [
      ...SECOES.map((secao) => secao.id),
      ...SECOES.flatMap((secao) => (secao.blocos ?? []).map((bloco) => bloco.id)),
      ...todosGuias().map((guia) => guia.id),
    ];
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it('cada seção tem título, intro e algum conteúdo', () => {
    for (const secao of SECOES) {
      expect(secao.titulo.length).toBeGreaterThan(0);
      expect(secao.intro.length).toBeGreaterThan(0);
      expect((secao.blocos?.length ?? 0) + (secao.itens?.length ?? 0) + (secao.passos?.length ?? 0)).toBeGreaterThan(0);
    }
  });

  it('cada guia tem uma pergunta e de 1 a 5 passos', () => {
    for (const guia of todosGuias()) {
      expect(guia.pergunta.endsWith('?') || guia.pergunta.startsWith('Quero')).toBe(true);
      expect(guia.passos.length, guia.id).toBeGreaterThanOrEqual(1);
      expect(guia.passos.length, guia.id).toBeLessThanOrEqual(5);
    }
  });

  it('nenhum texto da ajuda cita o botão "+" pelo nome acessível em vez do que se vê', () => {
    const textos = [...todosGuias().flatMap((g) => g.passos), ...SECOES.flatMap((s) => s.passos ?? [])];
    expect(textos.some((t) => t.includes('"Nova tarefa"'))).toBe(false);
  });
});

describe('desenhos da ajuda', () => {
  it('todo rótulo desenhado existe no código do app', () => {
    const ausentes = TODOS_OS_ROTULOS.filter((rotulo) => !codigoDoApp.includes(rotulo));
    expect(ausentes).toEqual([]);
  });

  it('os registros apontam só para seções e guias que existem', () => {
    const secoes = new Set(SECOES.map((secao) => secao.id));
    const guias = new Set(todosGuias().map((guia) => guia.id));
    for (const id of Object.keys(FIGURAS_DA_SECAO)) expect(secoes.has(id), id).toBe(true);
    for (const id of Object.keys(FIGURAS_DO_GUIA)) expect(guias.has(id), id).toBe(true);
  });

  it('nenhum desenho usa data: URI (CSP) nem HTML cru', () => {
    const pasta = join(SRC, 'features', 'ajuda', 'diagramas');
    for (const arquivo of readdirSync(pasta).filter((nome) => /\.(ts|tsx|css)$/.test(nome))) {
      const texto = readFileSync(join(pasta, arquivo), 'utf8');
      expect(texto, arquivo).not.toMatch(/data:/);
      expect(texto, arquivo).not.toMatch(/dangerouslySetInnerHTML/);
    }
  });
});

describe('filtros da ajuda', () => {
  it('convites só aparecem para administrador', () => {
    const naoAdmin = secoesVisiveis(false).flatMap((s) => s.blocos ?? []).flatMap((b) => b.guias).map((g) => g.id);
    const admin = secoesVisiveis(true).flatMap((s) => s.blocos ?? []).flatMap((b) => b.guias).map((g) => g.id);
    expect(naoAdmin).not.toContain('convites');
    expect(admin).toContain('convites');
  });

  it('esqueci a senha: a versão de administrador some para quem não é administrador', () => {
    const naoAdmin = secoesVisiveis(false).flatMap((s) => s.itens ?? []).map((i) => i.titulo);
    const admin = secoesVisiveis(true).flatMap((s) => s.itens ?? []).map((i) => i.titulo);
    expect(naoAdmin).not.toContain('Esqueci a senha (para quem administra)');
    expect(admin).toContain('Esqueci a senha (para quem administra)');
  });

  // Conferência do rótulo da tela de entrada: fica ligada só quando o botão existir no código.
  const esqueceuExiste = codigoDoApp.includes('Esqueceu a senha?');
  it.skipIf(!esqueceuExiste)('o rótulo "Esqueceu a senha?" da entrada existe e a Ajuda o cita', () => {
    const texto = JSON.stringify(SECOES);
    expect(texto).toContain('Esqueceu a senha?');
  });
});

describe('busca da ajuda', () => {
  it('ignora acento e caixa', () => {
    expect(normalizarBusca('Horário')).toBe('horario');
    expect(normalizarBusca('  Post-it ')).toBe('post-it');
  });
});
