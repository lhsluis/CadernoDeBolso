import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useAuthOpcional } from '../../../features/auth/AuthContext';
import type { AdesivoCatalogo, CategoriaId } from './catalogo';
import type * as CatalogoModulo from './catalogo';
import { ehUmEmoji, guardarRecente, lerRecentes, normalizarBusca } from './util';
import './adesivos.css';

type Aba = 'todos' | 'recentes' | CategoriaId;

interface ItemSeletor {
  emoji: string;
  nome: string;
  palavras: string;
  categoria: CategoriaId | null;
}

export interface SeletorAdesivoProps {
  /** Escolheu um emoji (da grade, dos recentes ou colado). */
  onEscolher: (emoji: string) => void;
  onFechar: () => void;
}

/**
 * Painel para escolher um adesivo: busca sem acento, categorias, recentes da conta e um campo para
 * colar ou digitar qualquer emoji. O catálogo carrega só quando o painel abre (import dinâmico).
 * Setas movem entre os emojis (um só ponto de Tab); no celular o painel sobe como folha de baixo.
 */
export function SeletorAdesivo({ onEscolher, onFechar }: SeletorAdesivoProps) {
  const idBase = useId();
  const conta = useAuthOpcional();
  const chaveConta = conta?.user ? `usuario-${conta.user.id}` : 'sem-conta';
  const [catalogo, setCatalogo] = useState<typeof CatalogoModulo | null>(null);
  const [falhaCarga, setFalhaCarga] = useState(false);
  const [busca, setBusca] = useState('');
  const [aba, setAba] = useState<Aba>('todos');
  const [recentes, setRecentes] = useState<string[]>(() => lerRecentes(chaveConta));
  const [colar, setColar] = useState('');
  const [erroColar, setErroColar] = useState<string | null>(null);
  const [foco, setFoco] = useState(0);
  const grade = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let vivo = true;
    import('./catalogo')
      .then((modulo) => {
        if (vivo) setCatalogo(modulo);
      })
      .catch(() => {
        if (vivo) setFalhaCarga(true);
      });
    return () => {
      vivo = false;
    };
  }, []);

  const lista = useMemo<ItemSeletor[]>(() => {
    if (!catalogo) return [];
    const porEmoji = new Map(catalogo.ADESIVOS.map((item) => [item.emoji, item]));
    const base: ItemSeletor[] =
      aba === 'recentes'
        ? recentes.map((emoji) => {
            const item: AdesivoCatalogo | undefined = porEmoji.get(emoji);
            return { emoji, nome: item?.nome ?? 'Adesivo recente', palavras: item?.palavras ?? '', categoria: item?.categoria ?? null };
          })
        : catalogo.ADESIVOS.filter((item) => aba === 'todos' || item.categoria === aba);
    const termos = normalizarBusca(busca).split(/\s+/).filter(Boolean);
    if (termos.length === 0) return base;
    return base.filter((item) => {
      const texto = normalizarBusca(`${item.nome} ${item.palavras}`);
      return termos.every((termo) => texto.includes(termo));
    });
  }, [catalogo, aba, busca, recentes]);

  function escolher(emoji: string) {
    setRecentes(guardarRecente(chaveConta, emoji));
    onEscolher(emoji);
  }

  function tentarColar() {
    const valor = colar.trim();
    if (!ehUmEmoji(valor)) {
      setErroColar('Use exatamente um emoji.');
      return;
    }
    setErroColar(null);
    escolher(valor);
  }

  function teclarNaGrade(evento: KeyboardEvent<HTMLDivElement>) {
    const celulas = Array.from(grade.current?.querySelectorAll<HTMLButtonElement>('button[data-celula]') ?? []);
    if (celulas.length === 0) return;
    const colunas = Math.max(1, celulas.findIndex((celula) => celula.offsetTop !== celulas[0].offsetTop) || celulas.length);
    const passos: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: colunas, ArrowUp: -colunas };
    let destino: number | null = null;
    if (evento.key in passos) destino = Math.min(celulas.length - 1, Math.max(0, foco + passos[evento.key]));
    if (evento.key === 'Home') destino = 0;
    if (evento.key === 'End') destino = celulas.length - 1;
    if (destino === null) return;
    evento.preventDefault();
    setFoco(destino);
    celulas[destino].focus();
  }

  const abas: Array<{ id: Aba; nome: string }> = [
    { id: 'todos', nome: 'Todos' },
    ...(recentes.length > 0 ? [{ id: 'recentes' as Aba, nome: 'Recentes' }] : []),
    ...(catalogo?.CATEGORIAS_ADESIVOS ?? []).map((categoria) => ({ id: categoria.id as Aba, nome: categoria.nome })),
  ];

  return (
    <div className="seletor-adesivo" role="dialog" aria-labelledby={`${idBase}-titulo`}>
      <header className="seletor-adesivo__topo">
        <h3 id={`${idBase}-titulo`} className="seletor-adesivo__titulo">
          Adesivos
        </h3>
        <button type="button" className="seletor-adesivo__botao" onClick={onFechar}>
          Fechar
        </button>
      </header>

      <input
        type="search"
        className="seletor-adesivo__busca"
        aria-label="Buscar adesivo"
        placeholder="Buscar: sol, coração, festa…"
        value={busca}
        onChange={(evento) => setBusca(evento.target.value)}
      />

      <div className="seletor-adesivo__categorias" role="group" aria-label="Categorias">
        {abas.map((item) => (
          <button
            key={item.id}
            type="button"
            className="seletor-adesivo__categoria"
            aria-pressed={aba === item.id}
            onClick={() => {
              setAba(item.id);
              setFoco(0);
            }}
          >
            {item.nome}
          </button>
        ))}
      </div>

      {falhaCarga && (
        <p className="seletor-adesivo__aviso" role="alert">
          Não consegui carregar os adesivos. Feche e abra de novo.
        </p>
      )}
      {!catalogo && !falhaCarga && <p className="seletor-adesivo__vazio">Carregando adesivos…</p>}

      {catalogo && lista.length === 0 && (
        <p className="seletor-adesivo__vazio">Nenhum adesivo para essa busca. Cole ou digite outro emoji abaixo.</p>
      )}

      <div ref={grade} className="seletor-adesivo__grade" role="group" aria-label="Adesivos" onKeyDown={teclarNaGrade}>
        {lista.map((item, indice) => (
          <button
            key={item.emoji}
            type="button"
            data-celula
            className="seletor-adesivo__celula"
            aria-label={item.nome}
            title={item.nome}
            tabIndex={indice === Math.min(foco, lista.length - 1) ? 0 : -1}
            onFocus={() => setFoco(indice)}
            onClick={() => escolher(item.emoji)}
          >
            {item.emoji}
          </button>
        ))}
      </div>

      {/* Sem <form>: o seletor pode estar dentro do formulário da atividade (form aninhado quebra o envio). */}
      <div className="seletor-adesivo__colar-linha">
        <input
          type="text"
          className="seletor-adesivo__colar"
          aria-label="Colar ou digitar outro emoji"
          placeholder="Cole ou digite um emoji"
          value={colar}
          aria-invalid={erroColar ? true : undefined}
          aria-describedby={erroColar ? `${idBase}-erro` : undefined}
          onChange={(evento) => {
            setColar(evento.target.value);
            setErroColar(null);
          }}
          onKeyDown={(evento) => {
            if (evento.key !== 'Enter') return;
            evento.preventDefault();
            tentarColar();
          }}
        />
        <button type="button" className="seletor-adesivo__botao" onClick={tentarColar}>
          Usar
        </button>
      </div>
      {erroColar && (
        <p id={`${idBase}-erro`} className="seletor-adesivo__aviso" role="alert">
          {erroColar}
        </p>
      )}
    </div>
  );
}
