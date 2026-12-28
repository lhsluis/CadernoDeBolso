import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import { AppLoader } from './AppLoader';
import { SessaoIndisponivel } from './SessaoIndisponivel';

/** Rotas de entrada (entrar/cadastro): quem já está logado vai para o início. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { status } = useAuth();

  if (status === 'loading') return <AppLoader />;
  if (status === 'error') return <SessaoIndisponivel />;
  if (status === 'authenticated') return <Navigate to="/" replace />;
  return <>{children}</>;
}
