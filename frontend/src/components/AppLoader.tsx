/** Estado de carregamento da sessão: texto discreto, sem spinner pesado. */
export function AppLoader() {
  return (
    <main className="pagina-central" aria-busy="true">
      <p className="texto-suave" role="status">Abrindo seu caderno…</p>
    </main>
  );
}
