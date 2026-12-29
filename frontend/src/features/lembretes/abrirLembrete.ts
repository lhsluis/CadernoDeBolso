// Toque na notificação com o app aberto: o service worker manda a rota por mensagem e o app navega por dentro
// (sem recarregar a página). Só aceita rotas internas.
export function ouvirAberturaDeLembrete(navegar: (url: string) => void): () => void {
  if (!('serviceWorker' in navigator)) return () => undefined;
  const tratar = (evento: MessageEvent) => {
    const dados = evento.data as { type?: unknown; url?: unknown } | null;
    if (dados?.type !== 'ABRIR_LEMBRETE' || typeof dados.url !== 'string') return;
    if (!dados.url.startsWith('/') || dados.url.startsWith('//')) return;
    navegar(dados.url);
  };
  navigator.serviceWorker.addEventListener('message', tratar);
  return () => navigator.serviceWorker.removeEventListener('message', tratar);
}
