// Releitura ao voltar a rede. Relê já e, se alguma leitura ainda estiver marcada como cópia em uso (a primeira
// requisição depois da volta pode falhar na rede), relê de novo em poucos segundos, sem esperar o intervalo de 30 s.
/** Esperas entre as novas tentativas (crescentes). Depois da última, o intervalo normal da tela assume. */
export const ESPERAS_DE_VOLTA_MS: readonly number[] = [1_000, 2_000, 4_000];

/**
 * Chama `reler` agora. Enquanto `aindaComUso()` for verdadeiro ao fim de cada espera, relê de novo.
 * Devolve a função que cancela as tentativas pendentes.
 */
export function relerAteVoltar(reler: () => void, aindaComUso: () => boolean): () => void {
  let cancelado = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const passo = (indice: number): void => {
    reler();
    if (indice >= ESPERAS_DE_VOLTA_MS.length) return;
    timer = setTimeout(() => {
      if (!cancelado && aindaComUso()) passo(indice + 1);
    }, ESPERAS_DE_VOLTA_MS[indice]);
  };
  passo(0);
  return () => {
    cancelado = true;
    clearTimeout(timer);
  };
}
