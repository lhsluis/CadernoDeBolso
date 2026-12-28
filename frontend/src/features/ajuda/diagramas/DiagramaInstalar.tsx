import type { ReactNode } from 'react';
import { ROTULOS } from './rotulos';

/** Ícone genérico do caderno (não é a logo): caderno de anéis com uma linha, para a tela inicial. */
function IconeApp() {
  return (
    <svg className="instalar__icone" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
      <rect x="6" y="4" width="20" height="24" rx="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M11 11h10M11 16h10M11 21h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Três pontos do menu do navegador (Android). */
function IconeMenu() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <circle cx="12" cy="5" r="2" fill="currentColor" />
      <circle cx="12" cy="12" r="2" fill="currentColor" />
      <circle cx="12" cy="19" r="2" fill="currentColor" />
    </svg>
  );
}

/** Caixa com seta para cima (botão Compartilhar, iPhone). */
function IconeCompartilhar() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M8 9H6v11h12V9h-2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M12 3v11M8 7l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Quadro({ numero, legenda, children }: { numero: number; legenda: string; children: ReactNode }) {
  return (
    <li className="instalar__quadro">
      <span className="instalar__aparelho" aria-hidden="true">
        {children}
      </span>
      <span className="instalar__legenda">
        <span className="instalar__numero">{numero}</span> {legenda}
      </span>
    </li>
  );
}

/**
 * Instalar como app: três quadros para Android (menu, instalar, tela inicial) e três para iPhone
 * (compartilhar, adicionar, tela inicial). Ícones genéricos, sem logo de marca.
 */
export function DiagramaInstalar() {
  return (
    <figure className="figura instalar">
      <div className="instalar__bloco">
      <p className="instalar__grupo">Android (Chrome)</p>
      <ol className="instalar__linha">
        <Quadro numero={1} legenda="Toque no menu.">
          <span className="instalar__barra">
            <IconeMenu />
          </span>
          <span className="instalar__pagina" />
        </Quadro>
        <Quadro numero={2} legenda="Escolha instalar.">
          <span className="instalar__menu-aberto">
            <span className="instalar__opcao" />
            <span className="instalar__opcao instalar__opcao--destaque" />
          </span>
        </Quadro>
        <Quadro numero={3} legenda="Abra pelo ícone.">
          <span className="instalar__grade">
            <IconeApp />
          </span>
        </Quadro>
      </ol>
      </div>

      <div className="instalar__bloco">
      <p className="instalar__grupo">iPhone (Safari)</p>
      <ol className="instalar__linha">
        <Quadro numero={1} legenda="Toque em Compartilhar.">
          <span className="instalar__barra instalar__barra--baixo">
            <IconeCompartilhar />
          </span>
          <span className="instalar__pagina" />
        </Quadro>
        <Quadro numero={2} legenda={`Toque em ${ROTULOS.adicionarNaTelaDeInicio}.`}>
          <span className="instalar__menu-aberto instalar__menu-aberto--baixo">
            <span className="instalar__opcao" />
            <span className="instalar__opcao instalar__opcao--destaque" />
          </span>
        </Quadro>
        <Quadro numero={3} legenda="Abra pelo ícone.">
          <span className="instalar__grade">
            <IconeApp />
          </span>
        </Quadro>
      </ol>
      </div>
    </figure>
  );
}
