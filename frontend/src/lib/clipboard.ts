// Copiar texto sem depender de contexto seguro. Em http por IP da rede o navigator.clipboard não existe:
// nesse caso usa a cópia por seleção (execCommand). Devolve false se nada deu certo: aí a tela pede a cópia manual.

/** Copia o texto. Devolve true se foi copiado. */
export async function copiarTexto(texto: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(texto);
      return true;
    } catch {
      // Sem permissão: tenta a cópia por seleção abaixo.
    }
  }
  return copiarPorSelecao(texto);
}

function copiarPorSelecao(texto: string): boolean {
  if (typeof document === 'undefined') return false;
  const area = document.createElement('textarea');
  area.value = texto;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  area.style.left = '-9999px';
  document.body.appendChild(area);
  area.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
  }
}
