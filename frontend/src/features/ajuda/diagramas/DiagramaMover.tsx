import { ROTULOS } from './rotulos';

const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

/**
 * Mover: o cartão sai de um dia e vai para outro. No computador, arrastando (Mês e Semana);
 * no celular, pelo campo "Mover para outro dia" no detalhe, com o botão Mover.
 */
export function DiagramaMover() {
  return (
    <figure className="figura mover">
      <div className="mover__computador" aria-hidden="true">
        <div className="mover__semana">
          {DIAS.map((dia, i) => (
            <span key={dia} className={`mover__dia${i === 1 ? ' mover__dia--de' : ''}${i === 3 ? ' mover__dia--para' : ''}`}>
              <span className="mover__nome">{dia}</span>
              {i === 1 && <span className="mover__cartao">Aula</span>}
              {i === 3 && <span className="mover__vazio" />}
            </span>
          ))}
          <svg className="mover__seta" viewBox="0 0 700 60" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
            <path d="M 150 50 C 200 6, 300 6, 346 48" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            <path d="M 341.2 32.8 L 346 48 L 330.4 44.6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
        <p className="figura__legenda">Arraste o cartão até o dia certo.</p>
      </div>
      <div className="mover__celular" aria-hidden="true">
        <div className="mover__folha">
          <span className="mover__linha" />
          <span className="mover__rotulo">{ROTULOS.moverParaOutroDia}</span>
          <span className="mover__campo">Qui, 3 de dezembro</span>
          <span className="mover__botao">{ROTULOS.mover}</span>
        </div>
        <p className="figura__legenda">Pelo detalhe da atividade: escolha a nova data e toque em Mover.</p>
      </div>
    </figure>
  );
}
