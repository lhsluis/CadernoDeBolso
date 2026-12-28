import { useRegisterSW } from 'virtual:pwa-register/react';

/**
 * Aviso de versão nova. O service worker só ativa quando o usuário toca em "Atualizar" (registerType: prompt),
 * então a página nunca recarrega sozinha no meio de um formulário.
 */
export function PwaAtualizacao() {
  const {
    needRefresh: [precisaAtualizar, setPrecisaAtualizar],
    updateServiceWorker,
  } = useRegisterSW();

  if (!precisaAtualizar) return null;

  return (
    <div className="pwa-atualizacao" role="status">
      <p>Há uma versão nova.</p>
      <div className="pwa-atualizacao__acoes">
        <button type="button" className="pwa-atualizacao__atualizar" onClick={() => void updateServiceWorker(true)}>
          Atualizar
        </button>
        <button type="button" className="pwa-atualizacao__fechar" onClick={() => setPrecisaAtualizar(false)}>
          Depois
        </button>
      </div>
    </div>
  );
}
