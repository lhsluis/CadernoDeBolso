// Marca no ícone do app (setAppBadge), quando o navegador suporta. Sem suporte, não faz nada.
export interface NavegadorComIcone {
  setAppBadge?: (total: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
}

export async function aplicarBadge(navegador: NavegadorComIcone, naoLidas: number): Promise<void> {
  try {
    if (naoLidas > 0) await navegador.setAppBadge?.(naoLidas);
    else await navegador.clearAppBadge?.();
  } catch {
    // o navegador recusou: o ícone fica como estava
  }
}
