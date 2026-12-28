import { ROTULOS } from './rotulos';
import { ExemploMoldura } from './ExemploMoldura';

/** Post-it do tempo: previsão do dia, uma dica útil e uma para rir, com o botão de trocar a dica. */
export function ExemploPostItTempo() {
  return (
    <ExemploMoldura>
      <div className="exemplo__postit exemplo__postit--ceu exemplo__postit--tempo">
        <p className="exemplo__tempo-titulo">{ROTULOS.previsaoDoTempo}</p>
        <p className="exemplo__temperatura">
          25° <span>/ 18°</span>
        </p>
        <p className="exemplo__dica-tipo">Dica útil</p>
        <p>Leve um casaco leve para a noite.</p>
        <span className="exemplo__pilula exemplo__pilula--tracejada">{ROTULOS.outraDica}</span>
      </div>
    </ExemploMoldura>
  );
}
