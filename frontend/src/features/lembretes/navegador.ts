// Lado do navegador dos lembretes: suporte, permissão, inscrição do aparelho e nome amigável.
// Nada aqui pede permissão sozinho: quem chama `ativarNeste` precisa estar num toque do usuário.

export type EstadoLembretes =
  | 'nao_suportado'
  | 'sem_https'
  | 'ios_fora_da_tela_inicial'
  | 'negada'
  | 'inativo'
  | 'ativo';

export function suportaPush(): boolean {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function ehIphone(ua: string = navigator.userAgent): boolean {
  return /iPhone|iPod|iPad/.test(ua);
}

export function appInstaladoNaTela(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

/** Chave pública VAPID (base64url) para os bytes que o PushManager espera. */
export function chaveParaBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padrao = base64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64url.length / 4) * 4, '=');
  const bruto = atob(padrao);
  const bytes = new Uint8Array(new ArrayBuffer(bruto.length));
  for (let i = 0; i < bruto.length; i += 1) bytes[i] = bruto.charCodeAt(i);
  return bytes;
}

const NAVEGADORES: readonly [RegExp, string][] = [
  [/Edg\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/Firefox\//, 'Firefox'],
  [/CriOS\/|Chrome\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];
const SISTEMAS: readonly [RegExp, string][] = [
  [/iPhone|iPod/, 'iPhone'],
  [/iPad/, 'iPad'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/Macintosh|Mac OS/, 'Mac'],
  [/Linux/, 'Linux'],
];

/** Nome amigável do aparelho, ex.: "Chrome no Windows". Sem dados pessoais: só navegador e sistema. */
export function nomeDoAparelho(ua: string = navigator.userAgent): string {
  const navegador = NAVEGADORES.find(([padrao]) => padrao.test(ua))?.[1] ?? 'Navegador';
  const sistema = SISTEMAS.find(([padrao]) => padrao.test(ua))?.[1];
  return sistema ? `${navegador} no ${sistema}` : navegador;
}

export function fusoDoNavegador(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Marca do endereço (mesma regra do servidor: SHA-256 em hexadecimal, 12 primeiros caracteres). */
export async function marcaDoEndereco(endereco: string): Promise<string | null> {
  // crypto.subtle só existe em contexto seguro (HTTPS ou localhost): fora dele, sem marca.
  if (!window.isSecureContext) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endereco));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, 12);
}

/**
 * Inscrição deste navegador, se houver (sem pedir permissão). Usa getRegistration (resposta imediata): esperar o
 * `ready` podia estourar sob carga e o logout deixava o aparelho na conta.
 */
export async function inscricaoDeste(): Promise<PushSubscription | null> {
  if (!suportaPush()) return null;
  const registro = await navigator.serviceWorker.getRegistration();
  if (!registro) return null;
  return registro.pushManager.getSubscription();
}

/** Estado visível: diz o que falta para o usuário conseguir ativar. */
export async function estadoDeste(): Promise<EstadoLembretes> {
  if (!suportaPush()) return 'nao_suportado';
  if (!window.isSecureContext) return 'sem_https';
  if (ehIphone() && !appInstaladoNaTela()) return 'ios_fora_da_tela_inicial';
  if (Notification.permission === 'denied') return 'negada';
  const inscricao = await inscricaoDeste();
  return inscricao && Notification.permission === 'granted' ? 'ativo' : 'inativo';
}

export interface InscricaoParaEnvio {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

function paraEnvio(inscricao: PushSubscription): InscricaoParaEnvio {
  const json = inscricao.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!json.endpoint || !p256dh || !auth) throw new Error('O navegador devolveu uma inscrição incompleta.');
  return { endpoint: json.endpoint, keys: { p256dh, auth } };
}

/** Ativa neste aparelho. Chamar só dentro de um clique. Lança erro se o usuário negar a permissão. */
export async function ativarNeste(chavePublica: string): Promise<InscricaoParaEnvio> {
  const permissao = await Notification.requestPermission();
  if (permissao !== 'granted') throw new Error('permissao-negada');
  const registro = await navigator.serviceWorker.ready;
  const existente = await registro.pushManager.getSubscription();
  const inscricao =
    existente ??
    (await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(chavePublica) }));
  return paraEnvio(inscricao);
}

/** Desativa neste aparelho e devolve o endereço que foi removido (para a API tirar a conta dele). */
export async function desativarNeste(): Promise<string | null> {
  const inscricao = await inscricaoDeste();
  if (!inscricao) return null;
  const endereco = inscricao.endpoint;
  await inscricao.unsubscribe();
  return endereco;
}

/** Endereço deste navegador, sem pedir nada. Usado no logout para tirar só este aparelho. */
export async function enderecoDeste(): Promise<string | null> {
  try {
    return (await inscricaoDeste())?.endpoint ?? null;
  } catch {
    return null;
  }
}
