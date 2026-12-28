import { useEffect, useId, useMemo, useState, type CSSProperties, type SyntheticEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { normalizarBusca, secoesVisiveis, type Guia, type Secao } from './conteudoAjuda';
import './Ajuda.css';
import './diagramas/Diagramas.css';
import { FIGURAS_DA_SECAO, FIGURAS_DO_GUIA } from './diagramas/registro';
import { SecaoCelular } from './diagramas/SecaoCelular';

/** Modo visual da lista de itens de cada seção: post-its coloridos, ou lista simples sem caixas. */
const MODO_DOS_ITENS: Readonly<Record<string, 'postits' | 'lista'>> = {
  'tire-proveito': 'postits',
  duvidas: 'lista',
};

interface ResultadoBusca {
  chave: string;
  secao: Secao;
  /** Guia aberto ao escolher o resultado (vazio para item de texto simples). */
  guiaId?: string;
  titulo: string;
  trecho: string;
  ancora: string;
}

/** Guias e itens que contêm o texto buscado (pergunta, passos, rótulos ou texto). */
function buscar(secoes: Secao[], termo: string): ResultadoBusca[] {
  const t = normalizarBusca(termo);
  if (!t) return [];
  const resultados: ResultadoBusca[] = [];
  for (const secao of secoes) {
    for (const bloco of secao.blocos ?? []) {
      for (const guia of bloco.guias) {
        const corpo = normalizarBusca([guia.pergunta, ...guia.passos, ...guia.rotulos].join(' '));
        if (corpo.includes(t)) {
          resultados.push({ chave: guia.id, secao, guiaId: guia.id, titulo: guia.pergunta, trecho: guia.passos[0], ancora: guia.id });
        }
      }
    }
    for (const item of secao.itens ?? []) {
      if (normalizarBusca(`${item.titulo} ${item.texto}`).includes(t)) {
        resultados.push({ chave: `${secao.id}-${item.titulo}`, secao, titulo: item.titulo, trecho: item.texto, ancora: secao.id });
      }
    }
  }
  return resultados;
}

const SUGESTOES = ['post-it', 'horário', 'senha', 'repetir', 'cidade'];

export default function AjudaPage() {
  const { user } = useAuth();
  const secoes = useMemo(() => secoesVisiveis(Boolean(user?.is_admin)), [user?.is_admin]);
  const [termo, setTermo] = useState('');
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set());
  const [imprimindo, setImprimindo] = useState(false);
  const idBusca = useId();
  const resultados = useMemo(() => buscar(secoes, termo), [secoes, termo]);
  const buscando = termo.trim() !== '';

  // Impressão: todos os guias saem abertos.
  useEffect(() => {
    const antes = () => setImprimindo(true);
    const depois = () => setImprimindo(false);
    window.addEventListener('beforeprint', antes);
    window.addEventListener('afterprint', depois);
    return () => {
      window.removeEventListener('beforeprint', antes);
      window.removeEventListener('afterprint', depois);
    };
  }, []);

  // Âncora (#guia) abre o guia certo antes de rolar até ele.
  useEffect(() => {
    const abrirDaAncora = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!id) return;
      setAbertos((atual) => (atual.has(id) ? atual : new Set(atual).add(id)));
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }));
    };
    abrirDaAncora();
    window.addEventListener('hashchange', abrirDaAncora);
    return () => window.removeEventListener('hashchange', abrirDaAncora);
  }, []);

  function alternar(id: string, aberto: boolean) {
    setAbertos((atual) => {
      const proximo = new Set(atual);
      if (aberto) proximo.add(id);
      else proximo.delete(id);
      return proximo;
    });
  }

  return (
    <main className="ajuda">
      <header className="ajuda__capa">
        <p className="ajuda__kicker">Caderno de Bolso</p>
        <h1 className="ajuda__titulo">Ajuda</h1>
        <p className="ajuda__lead">Escolha uma pergunta, ou procure um assunto. Cada resposta são poucos passos.</p>
        <div className="ajuda__busca" role="search">
          <label htmlFor={`${idBusca}-campo`} className="ajuda__busca-rotulo">
            Buscar na ajuda
          </label>
          <input
            id={`${idBusca}-campo`}
            type="search"
            className="ajuda__busca-campo"
            placeholder="Ex.: post-it, horário, senha"
            value={termo}
            onChange={(evento) => setTermo(evento.target.value)}
          />
        </div>
      </header>

      <div className="ajuda__corpo">
        {!buscando && (
          <nav className="ajuda__abas" aria-label="Índice da ajuda">
            <ol>
              {secoes.map((secao, indice) => (
                <li key={secao.id} style={{ '--i': indice } as CSSProperties}>
                  <a href={`#${secao.id}`} className="ajuda__aba">
                    {secao.abas}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        )}

        <div className="ajuda__conteudo">
          {buscando ? (
            <section className="ajuda__resultados" aria-live="polite" aria-label="Resultados da busca na ajuda">
              {resultados.length === 0 ? (
                <div className="ajuda__vazio">
                  <p>Nada encontrado para &ldquo;{termo.trim()}&rdquo;.</p>
                  <p>Tente um destes assuntos:</p>
                  <ul className="ajuda__sugestoes">
                    {SUGESTOES.map((sugestao) => (
                      <li key={sugestao}>
                        <button type="button" className="ajuda__sugestao" onClick={() => setTermo(sugestao)}>
                          {sugestao}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <ul className="ajuda__lista-resultados">
                  {resultados.map((resultado) => (
                    <li key={resultado.chave}>
                      <a
                        href={`#${resultado.ancora}`}
                        className="ajuda__resultado"
                        onClick={() => {
                          if (resultado.guiaId) setAbertos((atual) => new Set(atual).add(resultado.guiaId as string));
                          setTermo('');
                        }}
                      >
                        <span className="ajuda__resultado-secao">{resultado.secao.titulo}</span>
                        <span className="ajuda__resultado-titulo">{resultado.titulo}</span>
                        <span className="ajuda__resultado-trecho">{resultado.trecho}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : (
            secoes.map((secao) => (
              <SecaoAjuda key={secao.id} secao={secao} abertos={abertos} imprimindo={imprimindo} onAlternar={alternar} />
            ))
          )}

          <p className="ajuda__rodape">
            Não achou o que procurava? Volte ao <Link to="/">caderno</Link> ou veja o <Link to="/perfil">Perfil</Link>.
          </p>
        </div>
      </div>
    </main>
  );
}

interface SecaoProps {
  secao: Secao;
  abertos: Set<string>;
  imprimindo: boolean;
  onAlternar: (id: string, aberto: boolean) => void;
}

function SecaoAjuda({ secao, abertos, imprimindo, onAlternar }: SecaoProps) {
  const FiguraDaSecao = FIGURAS_DA_SECAO[secao.id];
  return (
    <section id={secao.id} className="ajuda__secao" aria-labelledby={`${secao.id}-titulo`}>
      <h2 id={`${secao.id}-titulo`} className="ajuda__secao-titulo">
        {secao.titulo}
      </h2>
      <p className="ajuda__secao-intro">{secao.intro}</p>

      {FiguraDaSecao && <FiguraDaSecao />}

      {secao.passos && (
        <ol className="ajuda__passos-mao">
          {secao.passos.map((passo) => (
            <li key={passo}>{passo}</li>
          ))}
        </ol>
      )}

      {secao.blocos?.map((bloco) => (
        <div key={bloco.id} id={bloco.id} className="ajuda__bloco">
          <h3 className="ajuda__bloco-titulo">{bloco.titulo}</h3>
          {bloco.guias.map((guia) => (
            <GuiaAjuda
              key={guia.id}
              guia={guia}
              aberto={imprimindo || abertos.has(guia.id)}
              imprimindo={imprimindo}
              onAlternar={onAlternar}
            />
          ))}
        </div>
      ))}

      {secao.id === 'celular' && secao.itens && <SecaoCelular itens={secao.itens} />}
      {secao.id !== 'celular' && secao.itens && (
        <dl className={`ajuda__itens ajuda__itens--${MODO_DOS_ITENS[secao.id] ?? 'caixas'}`}>
          {secao.itens.map((item) => (
            <div key={item.titulo} className="ajuda__item">
              <dt>{item.titulo}</dt>
              <dd>{item.texto}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

function GuiaAjuda({ guia, aberto, imprimindo, onAlternar }: { guia: Guia; aberto: boolean; imprimindo: boolean; onAlternar: (id: string, aberto: boolean) => void }) {
  return (
    <details
      id={guia.id}
      className="ajuda__guia"
      open={aberto}
      onToggle={(evento: SyntheticEvent<HTMLDetailsElement>) => {
        // Abertura forçada pela impressão não grava estado.
        if (!imprimindo) onAlternar(guia.id, evento.currentTarget.open);
      }}
    >
      <summary className="ajuda__pergunta">{guia.pergunta}</summary>
      <ol className="ajuda__passos">
        {guia.passos.map((passo) => (
          <li key={passo}>{passo}</li>
        ))}
      </ol>
      {FIGURAS_DO_GUIA[guia.id]?.map((Figura, indice) => (
        <Figura key={indice} />
      ))}
      {guia.ver && (
        <Link to={guia.ver.rota} className="ajuda__abrir">
          {guia.ver.rotulo}
        </Link>
      )}
    </details>
  );
}
