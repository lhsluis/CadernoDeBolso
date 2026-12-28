import { useState } from 'react';
import { usePwaInstall } from './installPrompt';

/**
 * Convite discreto "Instalar" para o menu Conta. Só aparece quando o navegador oferece a instalação
 * (Chrome, Edge, Android) ou no iPhone/iPad, onde mostra a instrução curta do Compartilhar.
 */
export function InstalarNoMenu() {
  const { canPromptInstall, showIosInstructions, promptInstall } = usePwaInstall();
  const [mostrarIos, setMostrarIos] = useState(false);

  if (canPromptInstall) {
    return (
      <li>
        <button type="button" className="conta__item" onClick={() => void promptInstall()}>
          Instalar no aparelho
        </button>
      </li>
    );
  }

  if (showIosInstructions) {
    return (
      <li>
        <button type="button" className="conta__item" aria-expanded={mostrarIos} onClick={() => setMostrarIos((v) => !v)}>
          Instalar no aparelho
        </button>
        {mostrarIos ? (
          <p className="conta__instrucao">
            No iPhone: toque em Compartilhar e depois em &ldquo;Adicionar à Tela de Início&rdquo;.
          </p>
        ) : null}
      </li>
    );
  }

  return null;
}
