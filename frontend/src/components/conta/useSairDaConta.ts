import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext';

/**
 * Sair da conta, usado pelo cabeçalho comum e pelo cabeçalho do caderno. Se o servidor não responder,
 * a sessão continua aberta e o erro fica em `erro` para mostrar ao usuário.
 */
export function useSairDaConta() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [erro, setErro] = useState<string | null>(null);

  const sair = async () => {
    setErro(null);
    try {
      await logout();
    } catch {
      setErro('Não consegui sair: o servidor não respondeu, então você continua conectado. Tente de novo.');
      return;
    }
    navigate('/entrar', { replace: true });
  };

  return { sair, erro, limparErro: () => setErro(null) };
}
