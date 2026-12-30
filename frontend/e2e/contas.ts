// Contas do caderno para o e2e: criadas UMA vez no global-setup (com convite reservado e IP próprio por conta).
// Os workers só leem o estado de sessão salvo; assim, um worker que reinicia não cadastra de novo.
import { request } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { BASE_URL } from './ambiente';

export const SENHA_CADERNO = 'Caderno#Teste2027';
/**
 * Uma conta por uso, para que o limite de escritas por minuto (que é por usuário) não se some entre testes:
 * 0 a 2 são os workers do caderno; as demais têm nome e são as únicas que cada suíte usa.
 */
export const CONTA = {
  ISOLAMENTO: 3,
  SINO: 4,
  SINO_CELULAR: 5,
  LEMBRETES: 6,
  LEMBRETES_CELULAR: 7,
  SINO_OUTRA: 8,
  SINO_VAZIA: 9,
} as const;
export const QUANTIDADE_CONTAS = 10;

/** Faixa de IP só das contas (10 a 19): não se mistura com os IPs dos projetos e dos testes. */
export function ipDaConta(indice: number): string {
  return `203.0.113.${10 + indice}`;
}

export function emailDaConta(indice: number): string {
  return `ana.caderno.${indice}@example.com`;
}

export function arquivoDaConta(pasta: string, indice: number): string {
  return path.join(pasta, `conta-${indice}.json`);
}

export async function criarContasDoCaderno(convites: string[], pasta: string): Promise<void> {
  if (convites.length < QUANTIDADE_CONTAS) throw new Error(`Faltam convites para o caderno: ${convites.length} de ${QUANTIDADE_CONTAS}.`);
  fs.mkdirSync(pasta, { recursive: true });
  for (let indice = 0; indice < QUANTIDADE_CONTAS; indice += 1) {
    const api = await request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { 'X-Forwarded-For': ipDaConta(indice) } });
    const csrf = (await (await api.get('/api/v1/auth/csrf')).json()) as { csrf_token: string };
    const resposta = await api.post('/api/v1/auth/register', {
      data: { first_name: `Ana${indice}`, email: emailDaConta(indice), password: SENHA_CADERNO, invite_code: convites[indice] },
      headers: { 'X-CSRFToken': csrf.csrf_token },
    });
    if (!resposta.ok()) throw new Error(`cadastro da conta ${indice} falhou: ${resposta.status()} ${await resposta.text()}`);
    await api.storageState({ path: arquivoDaConta(pasta, indice) });
    await api.dispose();
  }
}
