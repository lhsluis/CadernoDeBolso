import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import { AppLoader } from './AppLoader';
import { SessaoIndisponivel } from './SessaoIndisponivel';

/**
 * Rotas privadas: sem sessão, manda para /entrar guardando a página de origem.
 * Com troca de senha obrigatória, todas as rotas levam para /trocar-senha (só ela passa com trocaSenha).
 */
export function RequireAuth({ children, trocaSenha = false }: { children: ReactNode; trocaSenha?: boolean }) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <AppLoader />;
  if (status === 'error') return <SessaoIndisponivel />;
  if (status === 'anonymous') return <Navigate to="/entrar" replace state={{ from: location.pathname }} />;
  if (user?.must_change_password && !trocaSenha) return <Navigate to="/trocar-senha" replace />;
  if (trocaSenha && user && !user.must_change_password) return <Navigate to="/" replace />;
  return <>{children}</>;
}
