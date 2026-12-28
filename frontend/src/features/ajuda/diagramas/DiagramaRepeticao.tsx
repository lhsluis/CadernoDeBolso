import { ROTULOS } from './rotulos';

const SEMANAS = [1, 2, 3, 4, 5, 6];

/** Faixa de seis semanas com a mesma atividade repetida. Cada faixa mostra o que a escolha muda. */
function Faixa({ rotulo, mudadas, descricao }: { rotulo: string; mudadas: number[] | 'todas'; descricao: string }) {
  return (
    <div className="repeticao__faixa">
      <p className="repeticao__rotulo">
        {rotulo} <span className="repeticao__descricao">{descricao}</span>
      </p>
      <div className="repeticao__semanas" aria-hidden="true">
        {SEMANAS.map((semana) => {
          const mudou = mudadas === 'todas' || mudadas.includes(semana);
          return (
            <span key={semana} className={`repeticao__semana${mudou ? ' repeticao__semana--mudou' : ''}`}>
              <span className="repeticao__cartao" />
              <span className="repeticao__numero">{semana}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Repetição: uma atividade em seis semanas. "Só esta" muda uma semana; "Toda a série" muda todas.
 * Hachura marca o que muda; a legenda diz isso em palavras.
 */
export function DiagramaRepeticao() {
  return (
    <figure className="figura repeticao">
      <div className="repeticao__quadro">
        <Faixa rotulo={ROTULOS.soEsta} mudadas={[3]} descricao="muda só a semana 3" />
        <Faixa rotulo={ROTULOS.todaASerie} mudadas="todas" descricao="muda todas as semanas" />
      </div>
      <figcaption className="figura__legenda">
        Hachurado: muda. Sem hachura: continua igual. {ROTULOS.semana} de 1 a 6, a mesma atividade repetida.
      </figcaption>
    </figure>
  );
}
