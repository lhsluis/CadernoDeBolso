// Preferência "mostrar feriados", guardada por conta no aparelho (localStorage tolerante: se o navegador
// bloquear o armazenamento, vale o padrão, ligado).

const CHAVE = (idConta: number | null) => `caderno-bolso:feriados:${idConta ?? 'anonimo'}`;

export function lerPreferenciaFeriados(idConta: number | null): boolean {
  try {
    return globalThis.localStorage.getItem(CHAVE(idConta)) !== 'desligado';
  } catch {
    return true;
  }
}

export function gravarPreferenciaFeriados(idConta: number | null, ligado: boolean): void {
  try {
    globalThis.localStorage.setItem(CHAVE(idConta), ligado ? 'ligado' : 'desligado');
  } catch {
    // Sem armazenamento: a escolha vale só nesta tela.
  }
}
