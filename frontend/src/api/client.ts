import type { ApiErrorBody, ApiErrorFields, CsrfResponse } from './types';
import { apagarLeituraOffline, caminhoGuardavel, geracaoSessaoOffline, gravarLeitura, limparUsoOffline, lerLeitura, marcarUsoOffline } from '../lib/leituraOffline';

// Único lugar do app que chama fetch. Caminhos relativos: em dev o Vite faz o proxy de /api,
// em produção o Nginx faz o mesmo na mesma origem.
const API_PREFIX = '/api/v1';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const UNSAFE_METHODS: ReadonlySet<Method> = new Set<Method>(['POST', 'PUT', 'PATCH', 'DELETE']);
// Respostas do proxy quando o servidor não responde (sem o JSON de erro da API).
const PROXY_SEM_SERVIDOR: ReadonlySet<number> = new Set([502, 503, 504]);

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly fields: ApiErrorFields;

  constructor(code: string, message: string, status: number, fields: ApiErrorFields = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.fields = fields;
  }
}

// Rotas que devolvem 401 de forma esperada (credenciais erradas) e não encerram a sessão.
const PUBLIC_AUTH_PATHS: ReadonlySet<string> = new Set(['/auth/login', '/auth/register']);

let onUnauthorized: (() => void) | null = null;

/** Registrado pelo AuthContext: chamado quando uma rota protegida responde 401. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

let csrfToken: string | null = null;
let csrfRequest: Promise<string> | null = null;
/** Sessão em que o pedido de token começou: um token de outra sessão nunca é usado nem guardado. */
let csrfRequestGeracao = -1;

/** Descarta o token CSRF em memória e o pedido em voo (após login, cadastro e logout). */
export function clearCsrfToken(): void {
  csrfToken = null;
  csrfRequest = null;
}

async function doFetch(method: Method, path: string, body?: BodyInit, headers?: Record<string, string>): Promise<Response> {
  try {
    return await fetch(`${API_PREFIX}${path}`, {
      method,
      body,
      headers,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('NETWORK_ERROR', '', 0);
  }
}

async function parseError(res: Response): Promise<ApiError> {
  let code = 'UNKNOWN';
  let message = '';
  let fields: ApiErrorFields = {};
  let temErroDaApi = false;
  try {
    const data = (await res.json()) as Partial<ApiErrorBody>;
    if (data.error) {
      temErroDaApi = true;
      code = data.error.code || code;
      message = data.error.message ?? '';
      fields = data.error.fields ?? {};
    }
  } catch {
    // Corpo que não é JSON: usa o código padrão pelo status.
  }
  // Sem o JSON da API, 502/503/504 vêm do proxy (o container parado): o servidor não respondeu.
  if (!temErroDaApi && PROXY_SEM_SERVIDOR.has(res.status)) return new ApiError('SERVIDOR_INDISPONIVEL', '', res.status);
  if (code === 'UNKNOWN' && res.status >= 500) code = 'INTERNAL_ERROR';
  return new ApiError(code, message, res.status, fields);
}

async function getCsrfToken(): Promise<string> {
  const geracao = geracaoSessaoOffline();
  if (csrfToken) return csrfToken;
  if (!csrfRequest || csrfRequestGeracao !== geracao) {
    const pedido: Promise<string> = (async () => {
      const res = await doFetch('GET', '/auth/csrf');
      if (!res.ok) throw await parseError(res);
      const data = (await res.json()) as CsrfResponse;
      // Só guarda o token se a sessão ainda é a mesma: o de uma sessão anterior não vale para a nova.
      if (geracaoSessaoOffline() === geracao) csrfToken = data.csrf_token;
      return data.csrf_token;
    })().finally(() => {
      if (csrfRequest === pedido) csrfRequest = null;
    });
    csrfRequest = pedido;
    csrfRequestGeracao = geracao;
  }
  return csrfRequest;
}

async function request<T>(method: Method, path: string, json?: unknown): Promise<T> {
  const unsafe = UNSAFE_METHODS.has(method);
  let csrfRetried = false;
  // Sessão de quando o pedido começou: um 401 que chega depois de uma saída ou de outra entrada não é desta sessão.
  const geracaoDoPedido = geracaoSessaoOffline();
  // Sem internet, salvar fica bloqueado com explicação (o texto digitado continua na tela).
  if (unsafe && typeof navigator !== 'undefined' && navigator.onLine === false) throw new ApiError('OFFLINE', '', 0);

  for (;;) {
    const headers: Record<string, string> = {};
    let body: string | undefined;
    if (json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(json);
    }
    if (unsafe) headers['X-CSRFToken'] = await getCsrfToken();
    // Escrita de uma sessão anterior (conta trocada ou saída depois de começar) não é enviada nem repetida.
    if (unsafe && geracaoSessaoOffline() !== geracaoDoPedido) throw new ApiError('SESSAO_TROCADA', '', 0);

    const res = await doFetch(method, path, body, headers);
    if (res.ok) {
      if (res.status === 204) return undefined as T;
      return (await res.json()) as T;
    }

    const error = await parseError(res);
    if (unsafe && error.code === 'CSRF_INVALID' && !csrfRetried) {
      // Token expirado ou trocado: pega outro e repete uma única vez.
      csrfRetried = true;
      csrfToken = null;
      continue;
    }
    if (res.status === 401 && !PUBLIC_AUTH_PATHS.has(path) && geracaoDoPedido === geracaoSessaoOffline()) {
      // Sessão recusada: a leitura guardada dessa conta sai do navegador. Um 401 de pedido de outra sessão
      // (chegou depois da saída ou da entrada de outra conta) é ignorado: não derruba quem está logado agora.
      apagarLeituraOffline();
      onUnauthorized?.();
    }
    throw error;
  }
}

/**
 * Leitura. As respostas de caminhos guardáveis (ver leituraOffline.ts) são salvas; sem rede, mostra a última
 * cópia guardada da mesma conta. Sem cópia, o erro de rede segue como antes.
 */
export async function getJson<T>(path: string): Promise<T> {
  // Geração da sessão no início do pedido: se a sessão mudar até a resposta chegar, ela não é gravada.
  const geracaoInicial = geracaoSessaoOffline();
  try {
    const dados = await request<T>('GET', path);
    if (caminhoGuardavel(path)) gravarLeitura(path, dados, geracaoInicial);
    limparUsoOffline(path);
    return dados;
  } catch (erro) {
    const semServidor = erro instanceof ApiError && (erro.code === 'NETWORK_ERROR' || erro.code === 'SERVIDOR_INDISPONIVEL');
    if (semServidor && caminhoGuardavel(path)) {
      const guardado = lerLeitura(path);
      if (guardado) {
        marcarUsoOffline(path, guardado.salvoEm);
        return guardado.dados as T;
      }
    }
    throw erro;
  }
}

export function sendJson<T>(method: Exclude<Method, 'GET'>, path: string, body?: unknown): Promise<T> {
  return request<T>(method, path, body ?? {});
}
