// Quando o navegador troca a inscrição de push, o service worker avisa a aba. Aqui o aparelho se reinscreve
// com a conta que estiver aberta. Sem permissão ou sem sessão, não faz nada.
import { pushApi } from '../../api/push';
import { chaveParaBytes, fusoDoNavegador, nomeDoAparelho } from './navegador';

export function ouvirRenovacaoDeAparelho(): () => void {
  if (!('serviceWorker' in navigator)) return () => undefined;
  const tratar = async (evento: MessageEvent) => {
    if (evento.data?.type !== 'PUSH_SUBSCRIPTION_CHANGED' || Notification.permission !== 'granted') return;
    try {
      const cfg = await pushApi.configuracao();
      if (!cfg.enabled || !cfg.public_key) return;
      const registro = await navigator.serviceWorker.ready;
      const inscricao =
        (await registro.pushManager.getSubscription()) ??
        (await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(cfg.public_key) }));
      const json = inscricao.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return;
      await pushApi.inscrever({
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        timezone: fusoDoNavegador(),
        device_name: nomeDoAparelho(),
      });
    } catch {
      // Sem sessão ou sem rede: o usuário reativa em Perfil > Lembretes neste aparelho.
    }
  };
  navigator.serviceWorker.addEventListener('message', tratar);
  return () => navigator.serviceWorker.removeEventListener('message', tratar);
}
