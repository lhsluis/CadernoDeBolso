import { ROTULOS } from './rotulos';

/** Seta da sequência: horizontal quando cabe lado a lado, vertical quando a coluna é estreita (CSS escolhe). */
function Seta() {
  return (
    <>
      <svg className="etapas__seta etapas__seta--h" viewBox="0 0 40 16" width="40" height="16" aria-hidden="true">
        <path d="M2 8 H34 M28 2 L35 8 L28 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <svg className="etapas__seta etapas__seta--v" viewBox="0 0 16 32" width="16" height="32" aria-hidden="true">
        <path d="M8 2 V26 M2 20 L8 27 L14 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </>
  );
}

/**
 * Entrada em duas etapas: senha, depois o código do celular, e entra. Embaixo, o desvio pelo código de
 * recuperação (quando o celular não está com você), que também leva a entrar.
 */
export function DiagramaEtapas() {
  return (
    <figure className="figura etapas">
      <div className="etapas__linha" aria-hidden="true">
        <span className="etapas__caixa">{ROTULOS.senha}</span>
        <Seta />
        <span className="etapas__caixa">{ROTULOS.codigoDe6Digitos}</span>
        <Seta />
        <span className="etapas__caixa etapas__caixa--final">{ROTULOS.entrar}</span>
      </div>
      <div className="etapas__desvio" aria-hidden="true">
        <span className="etapas__rotulo-desvio">{ROTULOS.usarCodigoDeRecuperacao}</span>
        <div className="etapas__linha etapas__linha--desvio">
          <span className="etapas__caixa etapas__caixa--sem-celular">{ROTULOS.codigoDeRecuperacao}</span>
          <Seta />
          <span className="etapas__caixa etapas__caixa--final">{ROTULOS.entrar}</span>
        </div>
      </div>
      <figcaption className="figura__legenda">Sem o celular, o desvio é pelo código de recuperação.</figcaption>
    </figure>
  );
}
