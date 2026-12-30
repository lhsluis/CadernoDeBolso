import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import { Aviso } from './ui/Aviso';
import { useSairDaConta } from './conta/useSairDaConta';
import { AvisoOffline } from './conexao/AvisoOffline';

/** Moldura das telas privadas: cabeçalho com navegação e área da página (Outlet). */
export function Layout() {
  const { user } = useAuth();
  const { sair, erro } = useSairDaConta();

  return (
    <div className="app">
      <header className="cabecalho">
        <Link to="/" className="cabecalho__marca">
          {/* alt vazio: o nome ao lado já identifica o link */}
          <img className="cabecalho__logo" src="/logo-pequena.webp" alt="" width={123} height={144} />
          <span>Caderno de Bolso</span>
        </Link>
        <nav className="cabecalho__nav" aria-label="Principal">
          <NavLink to="/perfil" className="cabecalho__link">
            Perfil
          </NavLink>
          <NavLink to="/notas" className="cabecalho__link">
            Notas
          </NavLink>
          {user?.is_admin ? (
            <NavLink to="/convites" className="cabecalho__link">
              Convites
            </NavLink>
          ) : null}
          <NavLink to="/ajuda" className="cabecalho__link">
            Ajuda
          </NavLink>
          <button type="button" className="cabecalho__link cabecalho__sair" onClick={() => void sair()}>
            Sair
          </button>
        </nav>
      </header>
      <AvisoOffline />
      {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
      <Outlet />
    </div>
  );
}
