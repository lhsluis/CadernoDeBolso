import { useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { CORES_PRONTAS } from '../cor/paleta';
import { contarCaracteres, limitarCaracteres } from '../../lib/textoCaracteres';
import type { AdesivoPostIt } from '../../api/types';
import type { PostItFeriado } from '../../features/feriados/postItFeriados';
import { Dialogo } from './Dialogo';
import { Adesivo } from './adesivos/Adesivo';
import { SeletorAdesivo } from './adesivos/SeletorAdesivo';
import './caderno.css';
import './adesivos/adesivos.css';

export interface PostItNota {
  id: string;
  /** Texto manuscrito, até 1000 caracteres. */
  texto: string;
  /** Cor pastel de fundo, em hex. */
  cor: string;
  /** Adesivos colados (até 3), com posição em fração do papel. */
  adesivos?: AdesivoPostIt[];
}

export interface DadosPostIt {
  texto: string;
  cor: string;
  adesivos: AdesivoPostIt[];
}

export interface PostItsProps {
  notas: PostItNota[];
  onCriar: (dados: DadosPostIt) => void | Promise<void>;
  onEditar: (id: string, dados: DadosPostIt) => void | Promise<void>;
  onExcluir: (id: string) => void | Promise<void>;
  /** Entrada do modo de adesivos, no cabeçalho (fica fora do caminho do texto). */
  entradaAdesivos?: ReactNode;
  /** Feriados do período, só leitura: saem antes dos post-its do usuário e não contam no limite. */
  feriados?: PostItFeriado[];
  /** Botão extra ao lado de "+ post-it" (ex.: Nota do diário). Sem ele, o cabeçalho não muda. */
  acaoNota?: ReactNode;
}

const LIMITE_TEXTO = 1000;
/** Papel dos feriados: verde-cinza pastel, fora das cores do usuário e do azul do tempo. */
const COR_FERIADO = '#cfd9c4';
export const MAXIMO_ADESIVOS_POSTIT = 3;
/** Pastéis do caderno para o post-it (índices da paleta principal). */
const CORES_POST_IT = [5, 3, 6, 8, 4, 2].map((indice) => CORES_PRONTAS[indice]);
/** Altura mínima do papel com adesivos: a faixa de baixo fica reservada e o texto segue com seis linhas. */
const ALTURA_PAPEL_COM_ADESIVOS = 250;
/** Distância do centro do adesivo até a borda, em px: a metade dos 36 px mais uma folga. */
const MARGEM_ADESIVO = 26;
const PASSO_TECLADO = 0.02;
const PASSO_TECLADO_GRANDE = 0.1;

interface Editor {
  /** Null quando é um post-it novo. */
  id: string | null;
  texto: string;
  cor: string;
  adesivos: AdesivoPostIt[];
}

function prender(valor: number): number {
  return Math.round(Math.min(1, Math.max(0, valor)) * 1000) / 1000;
}

/**
 * Canto livre onde o adesivo novo cai, em ordem: inferior direito, inferior esquerdo e superior direito.
 * São os cantos que o texto não ocupa (a faixa reservada e a margem à direita).
 */
function posicaoInicial(indice: number, largura: number, altura: number): [number, number] {
  const cantos: Array<[number, number]> = [
    [largura - MARGEM_ADESIVO, altura - MARGEM_ADESIVO],
    [MARGEM_ADESIVO, altura - MARGEM_ADESIVO],
    [largura - MARGEM_ADESIVO, MARGEM_ADESIVO],
  ];
  const [px, py] = cantos[indice] ?? cantos[0];
  return [prender(px / largura), prender(py / altura)];
}

/**
 * Lista de post-its do dia (ou da semana). "+ post-it" abre um papel editável com cor pastel,
 * guardar e excluir; clicar num post-it abre o mesmo papel para editar. No papel, até três
 * adesivos: arrastar (mouse ou toque), setas do teclado ou botões. Se a ação falhar (por exemplo,
 * limite de post-its), a mensagem aparece no papel e ele continua aberto.
 */
export function PostIts({ notas, onCriar, onEditar, onExcluir, entradaAdesivos, feriados = [], acaoNota }: PostItsProps) {
  const idBase = useId();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [escolhendo, setEscolhendo] = useState(false);
  const retorno = useRef<HTMLElement | null>(null);
  const area = useRef<HTMLDivElement | null>(null);
  const arrasto = useRef<{ indice: number; ponteiro: number } | null>(null);

  function abrir(novo: Editor, origem: HTMLElement | null) {
    retorno.current = origem;
    setErro(null);
    setEscolhendo(false);
    setEditor(novo);
  }

  function fechar() {
    if (ocupado) return;
    setEditor(null);
    retorno.current?.focus?.();
  }

  async function guardar() {
    if (!editor || ocupado) return;
    const texto = editor.texto.trim();
    if (texto === '') return;
    setOcupado(true);
    setErro(null);
    const dados: DadosPostIt = { texto, cor: editor.cor, adesivos: editor.adesivos };
    try {
      if (editor.id) await onEditar(editor.id, dados);
      else await onCriar(dados);
      setOcupado(false);
      setEditor(null);
      retorno.current?.focus?.();
    } catch (falha) {
      setOcupado(false);
      setErro(falha instanceof Error && falha.message ? falha.message : 'Não consegui guardar o post-it. Tente de novo.');
    }
  }

  async function excluir() {
    if (!editor?.id || ocupado) return;
    setOcupado(true);
    setErro(null);
    try {
      await onExcluir(editor.id);
      setOcupado(false);
      setEditor(null);
      retorno.current?.focus?.();
    } catch (falha) {
      setOcupado(false);
      setErro(falha instanceof Error && falha.message ? falha.message : 'Não consegui excluir o post-it. Tente de novo.');
    }
  }

  // ----- Adesivos do papel -----

  function alterarAdesivos(mudanca: (atuais: AdesivoPostIt[]) => AdesivoPostIt[]) {
    setEditor((atual) => (atual ? { ...atual, adesivos: mudanca(atual.adesivos) } : atual));
  }

  function adicionarAdesivo(emoji: string) {
    setEscolhendo(false);
    // Medido com a altura que o papel terá com adesivos (a faixa reservada já conta).
    const quadro = area.current;
    const largura = quadro?.clientWidth || 360;
    const altura = Math.max(quadro?.clientHeight ?? 0, ALTURA_PAPEL_COM_ADESIVOS);
    alterarAdesivos((atuais) => {
      if (atuais.length >= MAXIMO_ADESIVOS_POSTIT) return atuais;
      const [x, y] = posicaoInicial(atuais.length, largura, altura);
      return [...atuais, { emoji, x, y }];
    });
  }

  function removerAdesivo(indice: number) {
    alterarAdesivos((atuais) => atuais.filter((_, i) => i !== indice));
  }

  function moverAdesivo(indice: number, x: number, y: number) {
    alterarAdesivos((atuais) => atuais.map((item, i) => (i === indice ? { ...item, x: prender(x), y: prender(y) } : item)));
  }

  function comecarArrasto(evento: PointerEvent<HTMLButtonElement>, indice: number) {
    evento.currentTarget.setPointerCapture(evento.pointerId);
    arrasto.current = { indice, ponteiro: evento.pointerId };
  }

  function arrastar(evento: PointerEvent<HTMLButtonElement>) {
    const atual = arrasto.current;
    const quadro = area.current?.getBoundingClientRect();
    if (!atual || atual.ponteiro !== evento.pointerId || !quadro || quadro.width === 0 || quadro.height === 0) return;
    moverAdesivo(atual.indice, (evento.clientX - quadro.left) / quadro.width, (evento.clientY - quadro.top) / quadro.height);
  }

  function soltarArrasto(evento: PointerEvent<HTMLButtonElement>) {
    if (arrasto.current?.ponteiro === evento.pointerId) arrasto.current = null;
  }

  function teclarAdesivo(evento: KeyboardEvent<HTMLButtonElement>, indice: number, item: AdesivoPostIt) {
    const passo = evento.shiftKey ? PASSO_TECLADO_GRANDE : PASSO_TECLADO;
    const deslocamento: Record<string, [number, number]> = {
      ArrowLeft: [-passo, 0],
      ArrowRight: [passo, 0],
      ArrowUp: [0, -passo],
      ArrowDown: [0, passo],
    };
    const delta = deslocamento[evento.key];
    if (!delta) return;
    evento.preventDefault();
    moverAdesivo(indice, item.x + delta[0], item.y + delta[1]);
  }

  return (
    <section className="postits" data-soltos-regiao="postits" aria-labelledby={`${idBase}-titulo`}>
      <header className="postits__cabecalho">
        <h3 id={`${idBase}-titulo`} className="postits__titulo">
          Post-its
        </h3>
        <div className={acaoNota ? 'postits__acoes postits__acoes--com-nota' : 'postits__acoes'}>
          {entradaAdesivos}
          {acaoNota}
          <button
            type="button"
            className="postits__novo"
            onClick={(evento) => abrir({ id: null, texto: '', cor: CORES_POST_IT[0].hex, adesivos: [] }, evento.currentTarget)}
          >
            + post-it
          </button>
        </div>
      </header>

      {notas.length === 0 && feriados.length === 0 ? (
        <p className="postits__vazio">Nenhum post-it por aqui ainda.</p>
      ) : (
        <ul className="postits__lista">
          {feriados.map((feriado) => (
            <li key={feriado.id}>
              <div
                className="postit postit-feriado"
                role="group"
                style={{ '--cor-postit': COR_FERIADO, '--giro': '0.8deg' } as CSSProperties}
                aria-label={`${feriado.rotulo}${feriado.data ? `, ${feriado.data}` : ''}: ${feriado.nomes.join('; ')}`}
              >
                <svg className="postit-feriado__bandeirinhas" viewBox="0 0 64 12" aria-hidden="true" focusable="false">
                  <path d="M2 2 H62" className="postit-feriado__fio" />
                  <path d="M6 2 L12 2 L9 9 Z M38 2 L44 2 L41 9 Z" className="postit-feriado__bandeira postit-feriado__bandeira--a" />
                  <path d="M22 2 L28 2 L25 9 Z M54 2 L60 2 L57 9 Z" className="postit-feriado__bandeira postit-feriado__bandeira--b" />
                </svg>
                <p className="postit-feriado__rotulo">{feriado.rotulo}</p>
                {feriado.data && <p className="postit-feriado__data">{feriado.data}</p>}
                <ul className="postit-feriado__nomes">
                  {feriado.nomes.map((nome, i) => (
                    <li key={`${nome}-${i}`}>{nome}</li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
          {notas.map((nota, indice) => (
            <li key={nota.id}>
              <button
                type="button"
                className="postit"
                style={{ '--cor-postit': nota.cor, '--giro': `${indice % 2 === 0 ? -1.2 : 1}deg` } as CSSProperties}
                aria-label={`Editar post-it: ${nota.texto.slice(0, 60)}`}
                onClick={(evento) =>
                  abrir({ id: nota.id, texto: nota.texto, cor: nota.cor, adesivos: nota.adesivos ?? [] }, evento.currentTarget)
                }
              >
                <span className="postit__texto">{nota.texto}</span>
                {(nota.adesivos ?? []).length > 0 && (
                  <span className="postit__adesivos" aria-hidden="true">
                    {(nota.adesivos ?? []).map((item, i) => (
                      <span
                        key={`${item.emoji}-${i}`}
                        className="postit__adesivo"
                        style={{ left: `${item.x * 100}%`, top: `${item.y * 100}%` }}
                      >
                        <Adesivo emoji={item.emoji} chave={`${nota.id}-${i}`} tamanho="grande" />
                      </span>
                    ))}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      {editor && (
        <Dialogo rotulo={editor.id ? 'Editar post-it' : 'Novo post-it'} onFechar={fechar}>
          <div className="papel-postit" style={{ '--cor-postit': editor.cor } as CSSProperties}>
            <header className="papel-postit__cabecalho">
              <h4 className="papel-postit__titulo">{editor.id ? 'Editar post-it' : 'Novo post-it'}</h4>
              <button type="button" className="nova__fechar" onClick={fechar} disabled={ocupado}>
                Fechar
              </button>
            </header>

            <div className="papel-postit__area" ref={area}>
              <textarea
                className={editor.adesivos.length > 0 ? 'papel-postit__campo papel-postit__campo--com-adesivos' : 'papel-postit__campo'}
                value={editor.texto}
                rows={6}
                autoFocus
                aria-label="Texto do post-it"
                onChange={(evento) => setEditor({ ...editor, texto: limitarCaracteres(evento.target.value, LIMITE_TEXTO) })}
              />
              <div className="papel-postit__adesivos">
                {editor.adesivos.map((item, indice) => (
                  <button
                    key={`${indice}-${item.emoji}`}
                    type="button"
                    className="papel-postit__adesivo"
                    style={{ left: `${item.x * 100}%`, top: `${item.y * 100}%` }}
                    aria-label={`Adesivo ${item.emoji}. Arraste ou use as setas para mover; Delete remove.`}
                    onPointerDown={(evento) => comecarArrasto(evento, indice)}
                    onPointerMove={arrastar}
                    onPointerUp={soltarArrasto}
                    onPointerCancel={soltarArrasto}
                    onKeyDown={(evento) => {
                      if (evento.key === 'Delete') {
                        evento.preventDefault();
                        removerAdesivo(indice);
                        return;
                      }
                      teclarAdesivo(evento, indice, item);
                    }}
                  >
                    <Adesivo emoji={item.emoji} chave={`${idBase}-${indice}`} tamanho="grande" />
                  </button>
                ))}
              </div>
            </div>
            <p className="papel-postit__contador">
              {contarCaracteres(editor.texto)} / {LIMITE_TEXTO}
            </p>

            <div className="papel-postit__adesivos-barra">
              <button
                type="button"
                className="papel-postit__adicionar"
                aria-expanded={escolhendo}
                disabled={ocupado || editor.adesivos.length >= MAXIMO_ADESIVOS_POSTIT}
                onClick={() => setEscolhendo((aberto) => !aberto)}
              >
                + adesivo
              </button>
              <span className="papel-postit__contagem-adesivos">
                {editor.adesivos.length} de {MAXIMO_ADESIVOS_POSTIT}
              </span>
              {editor.adesivos.map((item, indice) => (
                <button
                  key={`remover-${indice}-${item.emoji}`}
                  type="button"
                  className="papel-postit__remover-adesivo"
                  aria-label={`Remover adesivo ${item.emoji}`}
                  disabled={ocupado}
                  onClick={() => removerAdesivo(indice)}
                >
                  <span aria-hidden="true">{item.emoji}</span> ×
                </button>
              ))}
            </div>
            {escolhendo && <SeletorAdesivo onEscolher={adicionarAdesivo} onFechar={() => setEscolhendo(false)} />}

            <fieldset className="papel-postit__cores">
              <legend>Cor</legend>
              {CORES_POST_IT.map(({ nome, hex }) => (
                <label key={hex} className="papel-postit__cor">
                  <input
                    type="radio"
                    name={`${idBase}-cor`}
                    value={hex}
                    checked={editor.cor === hex}
                    aria-label={`Cor ${nome}`}
                    onChange={() => setEditor({ ...editor, cor: hex })}
                  />
                  <span className="papel-postit__bolinha" style={{ backgroundColor: hex }} aria-hidden="true" />
                </label>
              ))}
            </fieldset>

            {erro && (
              <p className="nova__erro" role="alert">
                {erro}
              </p>
            )}

            <footer className="papel-postit__acoes">
              {editor.id && (
                <button type="button" className="detalhe__acao detalhe__acao--perigo" onClick={() => void excluir()} disabled={ocupado}>
                  Excluir
                </button>
              )}
              <button
                type="button"
                className="nova__principal"
                onClick={() => void guardar()}
                disabled={ocupado || editor.texto.trim() === ''}
              >
                {ocupado ? 'Guardando…' : 'Guardar'}
              </button>
            </footer>
          </div>
        </Dialogo>
      )}
    </section>
  );
}
