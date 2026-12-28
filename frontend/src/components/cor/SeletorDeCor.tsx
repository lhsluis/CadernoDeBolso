import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { hexToHsv, hsvToHex, normalizeHex, textColorFor, type Hsv } from '../../lib/color';
import { CORES_PRONTAS } from './paleta';
import './cor.css';

export interface SeletorDeCorProps {
  /** Cor atual em hex. */
  value: string;
  onChange: (hex: string) => void;
  minhasCores: string[];
  onSalvarCor: (hex: string) => void;
  onRemoverCor: (hex: string) => void;
  /** Texto da prévia da tarefa. */
  textoPrevia?: string;
}

const PASSO = 0.02;
const PASSO_GRANDE = 0.1;
const PASSO_MATIZ = 3;
const PASSO_MATIZ_GRANDE = 30;
const GRADIENTE_MATIZ = 'linear-gradient(to right, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)';

function limitar(valor: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, valor));
}

/** Converte hex em HSV mantendo o matiz anterior quando a cor perde saturação ou brilho (o matiz some em cinza e preto). */
function hsvDeHex(hex: string, matizAnterior: number): Hsv {
  const atual = hexToHsv(hex);
  return { h: atual.s === 0 || atual.v === 0 ? matizAnterior : atual.h, s: atual.s, v: atual.v };
}

const percentual = (valor: number): number => Math.round(valor * 100);

/**
 * Seletor de cor do caderno: pastéis prontos, área de saturação e brilho, matiz,
 * campo hex e "minhas cores". Tudo funciona por teclado.
 */
export function SeletorDeCor({
  value,
  onChange,
  minhasCores,
  onSalvarCor,
  onRemoverCor,
  textoPrevia = 'Reunião com a equipe',
}: SeletorDeCorProps) {
  const idBase = useId();
  const idErroHex = `${idBase}-erro-hex`;
  const idCampoHex = `${idBase}-campo-hex`;

  const valorNormal = normalizeHex(value);
  const [hsv, setHsv] = useState<Hsv>(() => hsvDeHex(valorNormal ?? '#ffffff', 0));
  const [rascunho, setRascunho] = useState<string>(valorNormal ?? '#ffffff');
  const [erroHex, setErroHex] = useState<string | null>(null);
  const ultimoEmitido = useRef<string | null>(null);
  const presetsRef = useRef<(HTMLButtonElement | null)[]>([]);

  const hex = hsvToHex(hsv);

  // Sincroniza quando a cor muda por fora (por exemplo, ao abrir outra tarefa).
  useEffect(() => {
    if (valorNormal === null || valorNormal === ultimoEmitido.current) return;
    setHsv((anterior) => hsvDeHex(valorNormal, anterior.h));
    setRascunho(valorNormal);
    setErroHex(null);
  }, [valorNormal]);

  function emitir(proximo: Hsv) {
    const novoHex = hsvToHex(proximo);
    setHsv(proximo);
    setRascunho(novoHex);
    setErroHex(null);
    ultimoEmitido.current = novoHex;
    onChange(novoHex);
  }

  function emitirHex(texto: string) {
    const normal = normalizeHex(texto);
    setRascunho(texto);
    if (normal === null) {
      setErroHex('Use 3 ou 6 dígitos hexadecimais, como #a9c5a0.');
      return;
    }
    setErroHex(null);
    setHsv(hsvDeHex(normal, hsv.h));
    ultimoEmitido.current = normal;
    onChange(normal);
  }

  function posicionarArea(evento: PointerEvent<HTMLDivElement>) {
    const area = evento.currentTarget.getBoundingClientRect();
    const s = limitar((evento.clientX - area.left) / area.width, 0, 1);
    const v = limitar(1 - (evento.clientY - area.top) / area.height, 0, 1);
    emitir({ h: hsv.h, s, v });
  }

  function posicionarMatiz(evento: PointerEvent<HTMLDivElement>) {
    const faixa = evento.currentTarget.getBoundingClientRect();
    const fracao = limitar((evento.clientX - faixa.left) / faixa.width, 0, 1);
    emitir({ ...hsv, h: Math.min(359, fracao * 360) });
  }

  function teclasArea(evento: KeyboardEvent<HTMLDivElement>) {
    const passo = evento.shiftKey ? PASSO_GRANDE : PASSO;
    let { s, v } = hsv;
    if (evento.key === 'ArrowRight') s += passo;
    else if (evento.key === 'ArrowLeft') s -= passo;
    else if (evento.key === 'ArrowUp') v += passo;
    else if (evento.key === 'ArrowDown') v -= passo;
    else return;
    evento.preventDefault();
    emitir({ h: hsv.h, s: limitar(s, 0, 1), v: limitar(v, 0, 1) });
  }

  function teclasMatiz(evento: KeyboardEvent<HTMLDivElement>) {
    const passo = evento.shiftKey ? PASSO_MATIZ_GRANDE : PASSO_MATIZ;
    let h = hsv.h;
    if (evento.key === 'ArrowRight' || evento.key === 'ArrowUp') h += passo;
    else if (evento.key === 'ArrowLeft' || evento.key === 'ArrowDown') h -= passo;
    else return;
    evento.preventDefault();
    emitir({ ...hsv, h: ((h % 360) + 360) % 360 });
  }

  function teclasPresets(evento: KeyboardEvent<HTMLButtonElement>, indice: number) {
    let delta = 0;
    if (evento.key === 'ArrowRight' || evento.key === 'ArrowDown') delta = 1;
    else if (evento.key === 'ArrowLeft' || evento.key === 'ArrowUp') delta = -1;
    else return;
    evento.preventDefault();
    const proximo = (indice + delta + CORES_PRONTAS.length) % CORES_PRONTAS.length;
    emitirHex(CORES_PRONTAS[proximo].hex);
    presetsRef.current[proximo]?.focus();
  }

  const indiceSelecionado = CORES_PRONTAS.findIndex((cor) => cor.hex === hex);
  const indiceFoco = indiceSelecionado === -1 ? 0 : indiceSelecionado;
  const jaSalva = minhasCores.includes(hex);
  const matiz = Math.round(hsv.h);

  return (
    <div className="cor">
      <div className="cor__previa" style={{ backgroundColor: hex, color: textColorFor(hex) }}>
        <span className="cor__previa-texto">{textoPrevia}</span>
      </div>

      <fieldset className="cor__bloco">
        <legend className="cor__titulo">Cores prontas</legend>
        <div className="cor__prontas" role="radiogroup" aria-label="Cores prontas">
          {CORES_PRONTAS.map((cor, indice) => {
            const selecionada = indice === indiceSelecionado;
            return (
              <button
                key={cor.hex}
                ref={(el) => {
                  presetsRef.current[indice] = el;
                }}
                type="button"
                role="radio"
                aria-checked={selecionada}
                aria-label={cor.nome}
                title={cor.nome}
                tabIndex={indice === indiceFoco ? 0 : -1}
                className="cor__pronta"
                onClick={() => emitirHex(cor.hex)}
                onKeyDown={(evento) => teclasPresets(evento, indice)}
              >
                <span className="cor__pronta-bolinha" aria-hidden="true" style={{ backgroundColor: cor.hex }} />
                <span className="cor__pronta-nome">{cor.nome}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="cor__bloco">
        <legend className="cor__titulo">Minhas cores</legend>
        {minhasCores.length === 0 ? (
          <p className="cor__vazio">Nenhuma cor salva ainda.</p>
        ) : (
          <ul className="cor__minhas">
            {minhasCores.map((salva) => (
              <li key={salva} className="cor__minha">
                <button
                  type="button"
                  className="cor__minha-usar"
                  aria-label={`Usar a cor ${salva}`}
                  title={`Usar ${salva}`}
                  style={{ backgroundColor: salva }}
                  onClick={() => emitirHex(salva)}
                />
                <button
                  type="button"
                  className="cor__minha-remover"
                  aria-label={`Remover a cor ${salva}`}
                  title={`Remover ${salva}`}
                  onClick={() => onRemoverCor(salva)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          className="cor__salvar"
          disabled={jaSalva}
          onClick={() => onSalvarCor(hex)}
        >
          {jaSalva ? 'Cor já salva' : 'Salvar cor atual'}
        </button>
      </fieldset>
      <fieldset className="cor__bloco cor__livre">
        <legend className="cor__titulo">Outra cor</legend>
      <div
        className="cor__area"
        role="slider"
        tabIndex={0}
        aria-label="Saturação e brilho"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percentual(hsv.s)}
        aria-valuetext={`Saturação ${percentual(hsv.s)}%, brilho ${percentual(hsv.v)}%`}
        style={{
          backgroundImage: `linear-gradient(to top, #000000, rgb(0 0 0 / 0)), linear-gradient(to right, #ffffff, ${hsvToHex({ h: hsv.h, s: 1, v: 1 })})`,
        }}
        onPointerDown={(evento) => {
          evento.currentTarget.setPointerCapture(evento.pointerId);
          posicionarArea(evento);
        }}
        onPointerMove={(evento) => {
          if (evento.currentTarget.hasPointerCapture(evento.pointerId)) posicionarArea(evento);
        }}
        onKeyDown={teclasArea}
      >
        <span
          className="cor__alvo"
          aria-hidden="true"
          style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, backgroundColor: hex }}
        />
      </div>

      <div
        className="cor__matiz"
        role="slider"
        tabIndex={0}
        aria-label="Matiz"
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={matiz}
        aria-valuetext={`Matiz ${matiz} graus`}
        style={{ backgroundImage: GRADIENTE_MATIZ }}
        onPointerDown={(evento) => {
          evento.currentTarget.setPointerCapture(evento.pointerId);
          posicionarMatiz(evento);
        }}
        onPointerMove={(evento) => {
          if (evento.currentTarget.hasPointerCapture(evento.pointerId)) posicionarMatiz(evento);
        }}
        onKeyDown={teclasMatiz}
      >
        <span className="cor__alvo-matiz" aria-hidden="true" style={{ left: `${(hsv.h / 360) * 100}%` }} />
      </div>

      <div className="cor__linha-hex">
        <label className="cor__rotulo" htmlFor={idCampoHex}>
          Hex
        </label>
        <div className="cor__campo">
          <span className="cor__prefixo" aria-hidden="true">
            #
          </span>
          <input
            id={idCampoHex}
            className="cor__input"
            type="text"
            inputMode="text"
            autoComplete="off"
            spellCheck={false}
            value={rascunho.replace(/^#/, '')}
            aria-invalid={erroHex !== null}
            aria-describedby={erroHex ? idErroHex : undefined}
            onChange={(evento) => emitirHex(`#${evento.target.value}`)}
            onBlur={() => {
              if (erroHex !== null) {
                setRascunho(hex);
                setErroHex(null);
              }
            }}
          />
        </div>
        {erroHex && (
          <p id={idErroHex} className="cor__erro" role="alert">
            {erroHex}
          </p>
        )}
      </div>

      </fieldset>
    </div>
  );
}
