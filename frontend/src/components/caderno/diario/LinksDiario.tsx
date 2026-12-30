import { useId } from 'react';
import type { ResumoNota } from './tipos';
import { dataDaChave, ordenarCalendario, rotuloDiaCurto } from './paginacao';

export interface LinksDiarioProps {
  /** Notas do dia selecionado, ou dos sete dias na Semana. */
  notas: ResumoNota[];
  onAbrir: (id: string) => void;
}

/**
 * Notas como links entre as atividades e os post-its: data curta ("Ter 29") e título, numa lista com bolinha
 * desenhada à mão. Ordem de calendário (dia antes; no mesmo dia, a ordem de criação). Sem notas, não aparece nada.
 */
export function LinksDiario({ notas, onAbrir }: LinksDiarioProps) {
  const idTitulo = useId();
  if (notas.length === 0) return null;

  return (
    <section className="diario-links" aria-labelledby={idTitulo}>
      <h3 id={idTitulo} className="diario-links__titulo">
        Notas
      </h3>
      <ul className="diario-links__lista">
        {ordenarCalendario(notas).map((nota) => (
          <li key={nota.id} className="diario-links__item">
            <button type="button" className="diario-link" onClick={() => onAbrir(nota.id)}>
              <span className="diario-links__dia">{rotuloDiaCurto(dataDaChave(nota.chave))}</span>
              <span className="diario-link__texto">
                <span className="diario-link__traco">{nota.titulo}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
