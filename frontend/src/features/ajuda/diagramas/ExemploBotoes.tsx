import { ROTULOS } from './rotulos';
import { ExemploMoldura } from './ExemploMoldura';

/** Os dois botões de criar: o "+" rosa ao lado de Hoje (atividade) e o "+ post-it" da coluna de notas. */
export function ExemploBotoes() {
  return (
    <ExemploMoldura>
      <div className="exemplo__botoes">
        <span className="exemplo__hoje">{ROTULOS.hoje}</span>
        <span className="exemplo__mais" aria-hidden="true">
          +
        </span>
        <span className="exemplo__pilula">{ROTULOS.postIt}</span>
      </div>
    </ExemploMoldura>
  );
}
