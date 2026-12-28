// Vigia de cada página: erros de console, violações de CSP, respostas HTTP de erro e rolagem horizontal.
import { expect, type Page } from '@playwright/test';

// Respostas de erro esperadas nos roteiros (401 sem sessão, 401 de senha errada, 400 de convite já usado).
export const RESPOSTAS_ESPERADAS = ['401 /api/v1/auth/me', '401 /api/v1/auth/login', '400 /api/v1/auth/register'];

export interface Vigia {
  erros: string[];
  respostas: string[];
}

export function vigiar(page: Page): Vigia {
  const vigia: Vigia = { erros: [], respostas: [] };
  page.on('console', (mensagem) => {
    if (mensagem.type() === 'error') vigia.erros.push(mensagem.text());
  });
  page.on('pageerror', (erro) => vigia.erros.push(String(erro)));
  page.on('response', (resposta) => {
    if (resposta.status() >= 400) vigia.respostas.push(`${resposta.status()} ${new URL(resposta.url()).pathname}`);
  });
  return vigia;
}

/** Falha com erro de CSP, erro inesperado de console ou resposta HTTP de erro fora da lista esperada. */
export function conferir(vigia: Vigia, respostasPermitidas: string[] = RESPOSTAS_ESPERADAS): void {
  // "Failed to load resource" repete o status de respostas já conferidas abaixo; o resto precisa estar limpo.
  const inesperados = vigia.erros.filter((texto) => !texto.includes('Failed to load resource'));
  expect(inesperados, 'erros de console inesperados').toEqual([]);
  const csp = vigia.erros.filter((texto) => /Content Security Policy|Refused to/i.test(texto));
  expect(csp, 'violações de CSP').toEqual([]);
  const fora = vigia.respostas.filter((r) => !respostasPermitidas.includes(r));
  expect(fora, 'respostas HTTP de erro fora do roteiro').toEqual([]);
}

/** Verdadeiro se a página não tem rolagem horizontal (teste de layout em 375 px). */
export async function semRolagemHorizontal(page: Page): Promise<void> {
  const medidas = await page.evaluate(() => ({
    largura: document.documentElement.clientWidth,
    conteudo: document.documentElement.scrollWidth,
  }));
  expect(medidas.conteudo, 'rolagem horizontal').toBeLessThanOrEqual(medidas.largura);
}
