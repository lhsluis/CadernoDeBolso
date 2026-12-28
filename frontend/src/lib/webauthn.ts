// WebAuthn sem biblioteca: converte as opções JSON do servidor (base64url) em ArrayBuffer e
// serializa a credencial de volta. Formato igual ao que o py-webauthn espera.

type Json = Record<string, unknown>;

/** Há suporte a passkeys neste navegador (API de credenciais e autenticador de plataforma presentes). */
export function navegadorSuportaPasskeys(): boolean {
  return typeof window !== 'undefined' && typeof window.PublicKeyCredential !== 'undefined' && typeof navigator.credentials?.create === 'function';
}

/** Passkeys exigem contexto seguro (HTTPS ou localhost). Por IP da rede em http, o navegador não as oferece. */
export function ehContextoSeguro(): boolean {
  return typeof window !== 'undefined' && window.isSecureContext === true;
}

function paraBuffer(valor: string): ArrayBuffer {
  const padrao = valor.replace(/-/g, '+').replace(/_/g, '/');
  const completo = padrao + '='.repeat((4 - (padrao.length % 4)) % 4);
  const binario = atob(completo);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i);
  return bytes.buffer;
}

function paraBase64Url(buffer: ArrayBuffer): string {
  let binario = '';
  for (const byte of new Uint8Array(buffer)) binario += String.fromCharCode(byte);
  return btoa(binario).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function listaComBuffers(lista: unknown): unknown {
  if (!Array.isArray(lista)) return undefined;
  return lista.map((item: Json) => ({ ...item, id: paraBuffer(String(item.id)) }));
}

/** Cadastro: abre o prompt do aparelho. Cancelar lança NotAllowedError (quem chama trata). */
export async function criarCredencial(opcoes: Json): Promise<Json> {
  const publicKey = {
    ...opcoes,
    challenge: paraBuffer(String(opcoes.challenge)),
    user: { ...(opcoes.user as Json), id: paraBuffer(String((opcoes.user as Json).id)) },
    excludeCredentials: listaComBuffers(opcoes.excludeCredentials),
  } as PublicKeyCredentialCreationOptions;
  const credencial = (await navigator.credentials.create({ publicKey })) as PublicKeyCredential | null;
  if (!credencial) throw new DOMException('Operação cancelada.', 'NotAllowedError');
  const resposta = credencial.response as AuthenticatorAttestationResponse;
  return {
    id: credencial.id,
    rawId: paraBase64Url(credencial.rawId),
    type: credencial.type,
    response: {
      attestationObject: paraBase64Url(resposta.attestationObject),
      clientDataJSON: paraBase64Url(resposta.clientDataJSON),
      transports: resposta.getTransports?.() ?? [],
    },
    clientExtensionResults: credencial.getClientExtensionResults(),
    authenticatorAttachment: credencial.authenticatorAttachment ?? undefined,
  };
}

/** Login com passkey: abre o prompt do aparelho e devolve a asserção. */
export async function obterAsserção(opcoes: Json): Promise<Json> {
  const publicKey = {
    ...opcoes,
    challenge: paraBuffer(String(opcoes.challenge)),
    allowCredentials: listaComBuffers(opcoes.allowCredentials),
  } as PublicKeyCredentialRequestOptions;
  const credencial = (await navigator.credentials.get({ publicKey })) as PublicKeyCredential | null;
  if (!credencial) throw new DOMException('Operação cancelada.', 'NotAllowedError');
  const resposta = credencial.response as AuthenticatorAssertionResponse;
  return {
    id: credencial.id,
    rawId: paraBase64Url(credencial.rawId),
    type: credencial.type,
    response: {
      authenticatorData: paraBase64Url(resposta.authenticatorData),
      clientDataJSON: paraBase64Url(resposta.clientDataJSON),
      signature: paraBase64Url(resposta.signature),
      userHandle: resposta.userHandle ? paraBase64Url(resposta.userHandle) : undefined,
    },
    clientExtensionResults: credencial.getClientExtensionResults(),
    authenticatorAttachment: credencial.authenticatorAttachment ?? undefined,
  };
}
