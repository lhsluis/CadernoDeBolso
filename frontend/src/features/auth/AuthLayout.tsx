import type { ReactNode } from 'react';
import './capa.css';

// Proporção real de public/logo.webp (547x640). Largura e altura definidas evitam salto de layout.
const LOGO_LARGURA = 547;
const LOGO_ALTURA = 640;

interface AuthLayoutProps {
  children: ReactNode;
  titulo: string;
  /** Cadastro tem mais campos: a capa cresce em altura, sem deformar. */
  alta?: boolean;
}

/**
 * Entrada do Caderno de Bolso: o caderno fechado sobre a mesa. A capa traz a arte e o nome gravados
 * (medalhão de papel e etiqueta), e o formulário fica numa etiqueta creme colada na capa.
 */
export function AuthLayout({ children, titulo, alta = false }: AuthLayoutProps) {
  return (
    <main className="cena">
      <div className={alta ? 'capa-cena capa-cena--alta' : 'capa-cena'}>
        <div className="caderno-fechado">
          <div className="caderno-fechado__paginas" aria-hidden="true" />
          <div className="caderno-fechado__capa">
            <span className="caderno-fechado__lombada" aria-hidden="true" />
            <span className="caderno-fechado__tira" aria-hidden="true" />
            <header className="caderno-fechado__marca">
              <div className="caderno-fechado__medalhao">
                {/* alt vazio: o nome gravado ao lado já é o texto do h1 */}
                <img src="/logo.webp" alt="" width={LOGO_LARGURA} height={LOGO_ALTURA} />
              </div>
              <h1 className="caderno-fechado__nome">Caderno de Bolso</h1>
            </header>
            <section className="caderno-fechado__etiqueta papel" aria-labelledby="titulo-entrada">
              <h2 id="titulo-entrada" className="titulo-secao">
                {titulo}
              </h2>
              {children}
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}
