import type { ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { useState } from 'react';
import { escolherDicas, grupoDoTempo, type GrupoTempo, type PrevisaoDia } from './clima';
import './caderno.css';

export interface PostItTempoProps {
  /** Cidade escolhida no perfil, ou null. */
  cidade: string | null;
  /** Previsão do dia mostrado, ou null se não há. */
  dia: PrevisaoDia | null;
  /** Verdadeiro quando a previsão guardada é antiga. */
  desatualizado: boolean;
}

/** Desenhos simples por grupo de código WMO (sol, nuvem, chuva, neve, neblina, tempestade). */
function Desenho({ grupo }: { grupo: GrupoTempo }) {
  const nuvem = (cor: string) => (
    <g fill={cor}>
      <circle cx="18" cy="26" r="7" />
      <circle cx="28" cy="22" r="9" />
      <circle cx="37" cy="27" r="6" />
      <rect x="18" y="26" width="19" height="7" rx="3.5" />
    </g>
  );
  const sol = (
    <g>
      <circle cx="24" cy="24" r="9" fill="#f2de9b" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((angulo) => (
        <line
          key={angulo}
          x1="24"
          y1="8"
          x2="24"
          y2="11"
          stroke="#e0b765"
          strokeWidth="2.2"
          strokeLinecap="round"
          transform={`rotate(${angulo} 24 24)`}
        />
      ))}
    </g>
  );
  const gotas = (cor: string, quantidade: number) => (
    <g stroke={cor} strokeWidth="2" strokeLinecap="round">
      {Array.from({ length: quantidade }, (_, i) => (
        <line key={i} x1={16 + i * 8} y1="36" x2={13 + i * 8} y2="42" />
      ))}
    </g>
  );
  const flocos = (
    <g fill="#8fb7cf">
      {[14, 24, 34].map((x) => (
        <circle key={x} cx={x} cy="40" r="2" />
      ))}
    </g>
  );

  const desenhos: Record<GrupoTempo, ReactElement> = {
    sol,
    parcial: (
      <>
        <circle cx="18" cy="18" r="8" fill="#f2de9b" />
        {nuvem('#fffef8')}
      </>
    ),
    nublado: nuvem('#fffef8'),
    neblina: (
      <g stroke="#9aa3ad" strokeWidth="2.2" strokeLinecap="round">
        <line x1="10" y1="20" x2="38" y2="20" />
        <line x1="14" y1="27" x2="42" y2="27" />
        <line x1="8" y1="34" x2="34" y2="34" />
      </g>
    ),
    chuva: (
      <>
        {nuvem('#fffef8')}
        {gotas('#7fa9c4', 3)}
      </>
    ),
    tempestade: (
      <>
        {nuvem('#c9d1da')}
        <path d="M26 30 L21 38 H26 L23 45 L31 35 H26 Z" fill="#f2de9b" />
      </>
    ),
    neve: (
      <>
        {nuvem('#fffef8')}
        {flocos}
      </>
    ),
  };

  return (
    <svg className="postit-tempo__desenho" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      {desenhos[grupo]}
    </svg>
  );
}

/** "2026-12-28" vira "28/12". */
function diaEMes(data: string): string {
  const [, mes, dia] = data.split('-');
  return `${dia}/${mes}`;
}

/** Hora "HH:MM" de um horário "AAAA-MM-DDTHH:MM". */
function horaDoDia(horario: string): string {
  return horario.slice(11, 16);
}

/**
 * Post-it do tempo: previsão do dia na cidade do perfil, com uma dica útil e uma bem-humorada.
 * Sem cidade, convida a escolher no perfil. Os dados chegam por props (sem busca aqui).
 */
export function PostItTempo({ cidade, dia, desatualizado }: PostItTempoProps) {
  // Estado do botão "outra dica": vale só para a data e a cidade em que foi clicado.
  const [pedido, setPedido] = useState({ chave: '', n: 0 });
  const chave = `${dia?.date ?? ''}|${cidade ?? ''}`;
  const variante = pedido.chave === chave ? pedido.n : 0;

  if (!cidade) {
    return (
      <aside className="postit-tempo postit-tempo--vazio" aria-label="Previsão do tempo">
        <p className="postit-tempo__convite">
          Escolha sua cidade no perfil para ver a previsão aqui.
        </p>
        <Link className="postit-tempo__link" to="/perfil">
          Ir ao perfil
        </Link>
      </aside>
    );
  }

  if (!dia) {
    return (
      <aside className="postit-tempo postit-tempo--vazio" aria-label="Previsão do tempo">
        <p className="postit-tempo__convite">Sem previsão para {cidade} neste dia.</p>
      </aside>
    );
  }

  const escolha = escolherDicas(dia, cidade, variante);
  // Só mostra o que a fonte trouxe; cópias offline antigas não têm estes campos.
  const detalhes: string[] = [];
  if (dia.humidity_min != null) detalhes.push(`Umidade ${Math.round(dia.humidity_min)}%`);
  if (dia.uv_max != null) detalhes.push(`UV ${Math.round(dia.uv_max)}`);
  if (dia.apparent_max != null) detalhes.push(`Sensação ${Math.round(dia.apparent_max)}°`);
  if (dia.sunset) detalhes.push(`Pôr do sol ${horaDoDia(dia.sunset)}`);

  return (
    <aside className="postit-tempo" aria-label={`Previsão do tempo em ${cidade}`}>
      <div className="postit-tempo__topo">
        <Desenho grupo={grupoDoTempo(dia.code)} />
        <div className="postit-tempo__titulo">
          <p className="postit-tempo__cidade">{cidade}</p>
          <p className="postit-tempo__data">{diaEMes(dia.date)}</p>
        </div>
      </div>

      <p className="postit-tempo__temperaturas">
        <span className="postit-tempo__max">{Math.round(dia.max)}°</span>
        <span className="postit-tempo__sep" aria-hidden="true">
          /
        </span>
        <span className="postit-tempo__min">{Math.round(dia.min)}°</span>
        <span className="postit-tempo__chuva">Chuva {Math.round(dia.rain_probability)}%</span>
      </p>

      <p className="postit-tempo__resumo">{dia.summary}</p>

      {detalhes.length > 0 && (
        <ul className="postit-tempo__detalhes" aria-label="Detalhes do dia">
          {detalhes.map((texto) => (
            <li key={texto}>{texto}</li>
          ))}
        </ul>
      )}

      <div className="postit-tempo__dica">
        <p className="postit-tempo__dica-tipo">Dica útil</p>
        <p className="postit-tempo__lembrete">{escolha.util.texto}</p>
      </div>

      {escolha.humor && (
        <div className="postit-tempo__dica">
          <p className="postit-tempo__dica-tipo">Para rir</p>
          <p className="postit-tempo__humor">{escolha.humor.texto}</p>
        </div>
      )}

      <button
        type="button"
        className="postit-tempo__outra"
        onClick={() => setPedido({ chave, n: variante + 1 })}
      >
        Outra dica
      </button>

      {desatualizado && <p className="postit-tempo__antiga">Previsão desatualizada</p>}

      <p className="postit-tempo__rodape">
        <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">
          Open-Meteo.com
        </a>
      </p>
    </aside>
  );
}
