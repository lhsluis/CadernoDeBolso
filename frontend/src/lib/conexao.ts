// Estado da conexão do aparelho. Ao voltar a internet, quem assina aoVoltarARede() relê os dados em segundo
// plano: a página NÃO recarrega, então diálogos, formulários e textos digitados continuam como estavam.
import { useSyncExternalStore } from 'react';
import { podarLeituraVencida, sincronizarComArmazenamento } from './leituraOffline';

const ouvintes = new Set<() => void>();
const ouvintesDeVolta = new Set<() => void>();

function notificar(): void {
  for (const ouvinte of ouvintes) ouvinte();
}

function assinar(ouvinte: () => void): () => void {
  ouvintes.add(ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
  };
}

function semInternet(): boolean {
  return navigator.onLine === false;
}

/** Chamado quando a internet volta. Devolve a função que cancela a assinatura. */
export function aoVoltarARede(ouvinte: () => void): () => void {
  ouvintesDeVolta.add(ouvinte);
  return () => {
    ouvintesDeVolta.delete(ouvinte);
  };
}

/**
 * Liga os eventos de rede e de armazenamento (outra aba). Chamado uma vez na entrada do app.
 * Também apaga cópias com mais de 30 dias. Devolve a função que desliga tudo.
 */
export function iniciarVigiaDeConexao(): () => void {
  podarLeituraVencida();
  const aoCair = () => notificar();
  const aoVoltar = () => {
    notificar();
    for (const ouvinte of ouvintesDeVolta) ouvinte();
  };
  const aoMudarArmazenamento = () => sincronizarComArmazenamento();
  window.addEventListener('offline', aoCair);
  window.addEventListener('online', aoVoltar);
  window.addEventListener('storage', aoMudarArmazenamento);
  return () => {
    window.removeEventListener('offline', aoCair);
    window.removeEventListener('online', aoVoltar);
    window.removeEventListener('storage', aoMudarArmazenamento);
  };
}

/** Verdadeiro enquanto o navegador diz que não há internet. */
export function useSemInternet(): boolean {
  return useSyncExternalStore(assinar, semInternet, () => false);
}
