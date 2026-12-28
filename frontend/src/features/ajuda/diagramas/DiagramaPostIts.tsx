import { ROTULOS } from './rotulos';

/**
 * Onde cada post-it aparece: o do dia fica embaixo da lista do dia (visões Dia e Mês);
 * o da semana fica embaixo das colunas da semana (visão Semana).
 */
export function DiagramaPostIts() {
  return (
    <figure className="figura postits-onde">
      <div className="postits-onde__par">
        <div className="postits-onde__tela" aria-hidden="true">
          <p className="postits-onde__titulo">{ROTULOS.dia}</p>
          <span className="postits-onde__linha" />
          <span className="postits-onde__linha postits-onde__linha--curta" />
          <span className="postits-onde__linha" />
          <div className="postits-onde__notas">
            <span className="postits-onde__nota postits-onde__nota--manteiga" />
            <span className="postits-onde__nota postits-onde__nota--rosa" />
          </div>
        </div>
        <p className="postits-onde__legenda">
          <strong>Post-it do dia</strong>: embaixo da lista, nas visões {ROTULOS.dia} e {ROTULOS.mes}.
        </p>
      </div>
      <div className="postits-onde__par">
        <div className="postits-onde__tela" aria-hidden="true">
          <p className="postits-onde__titulo">{ROTULOS.semana}</p>
          <div className="postits-onde__colunas">
            {Array.from({ length: 7 }, (_, i) => (
              <span key={i} className="postits-onde__coluna" />
            ))}
          </div>
          <div className="postits-onde__notas">
            <span className="postits-onde__nota postits-onde__nota--ceu postits-onde__nota--larga" />
          </div>
        </div>
        <p className="postits-onde__legenda">
          <strong>Post-it da semana</strong>: embaixo das colunas, na visão {ROTULOS.semana}.
        </p>
      </div>
    </figure>
  );
}
