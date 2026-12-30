import { encerrarSessaoDeNotificacoes } from '../notificacoes/cache';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ApiError, setUnauthorizedHandler } from '../../api/client';
import { authApi } from '../../api/auth';
import { isTwoFactorChallenge, type ChangePasswordPayload, type LoginPayload, type RegisterPayload, type TwoFactorProof, type UpdateMePayload, type User } from '../../api/types';
import { obterAsserção } from '../../lib/webauthn';
import { apagarLeituraOffline, guardarUsuarioDoLogin, iniciarSessaoOffline } from '../../lib/leituraOffline';
import { apagarRascunhosDoDiario } from '../../components/caderno/diario/rascunho';
import { registrarLoginDeCena } from '../../lib/cenas';

/** 'two_factor': senha certa, falta o código da etapa 2 (loginTwoFactor). */
export type ResultadoLogin = 'done' | 'two_factor';

/** loading: consultando /auth/me. error: falha de rede ou servidor (NÃO é deslogado). */
export type AuthStatus = 'loading' | 'error' | 'anonymous' | 'authenticated';

interface AuthValue {
  status: AuthStatus;
  user: User | null;
  /** Repete a consulta de /auth/me (botão "tentar de novo"). */
  retry: () => void;
  login: (payload: LoginPayload) => Promise<ResultadoLogin>;
  /** Etapa 2 do login (código do app ou de recuperação). */
  loginTwoFactor: (prova: TwoFactorProof) => Promise<void>;
  /** Login com passkey: prompt do aparelho e verificação no servidor. */
  loginWithPasskey: () => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (payload: ChangePasswordPayload) => Promise<void>;
  updateUser: (payload: UpdateMePayload) => Promise<void>;
  /** Relê /auth/me (usado após trocar ou remover a cidade). */
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

// Telas de entrada: 401 nelas é só credencial errada, não sessão expirada.
const TELAS_PUBLICAS: ReadonlySet<string> = new Set(['/entrar', '/cadastro', '/amostra', '/redefinir-senha']);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const navigate = useNavigate();
  const location = useLocation();

  // Carga de /auth/me ao abrir e a cada "tentar de novo".
  useEffect(() => {
    let ativo = true;
    authApi.me().then(
      (usuario) => {
        if (!ativo) return;
        setUser(usuario);
        setStatus('authenticated');
      },
      (erro: unknown) => {
        if (!ativo) return;
        setUser(null);
        const naoAutenticado = erro instanceof ApiError && erro.status === 401;
        setStatus(naoAutenticado ? 'anonymous' : 'error');
      },
    );
    return () => {
      ativo = false;
    };
  }, [tentativa]);

  // Qualquer 401 depois do início leva para /entrar.
  const pathAtual = location.pathname;
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setStatus('anonymous');
      if (!TELAS_PUBLICAS.has(pathAtual)) navigate('/entrar', { replace: true });
    });
    return () => setUnauthorizedHandler(null);
  }, [navigate, pathAtual]);

  const retry = useCallback(() => {
    setStatus('loading');
    setTentativa((n) => n + 1);
  }, []);

  const login = useCallback(async (payload: LoginPayload): Promise<ResultadoLogin> => {
    const resposta = await authApi.login(payload);
    // Com 2FA a sessão só abre na etapa 2: não marca como logado aqui.
    if (isTwoFactorChallenge(resposta)) return 'two_factor';
    iniciarSessaoOffline(resposta.id);
    guardarUsuarioDoLogin(resposta);
    registrarLoginDeCena();
    setUser(resposta);
    setStatus('authenticated');
    return 'done';
  }, []);

  const loginTwoFactor = useCallback(async (prova: TwoFactorProof) => {
    const usuario = await authApi.loginTwoFactor(prova);
    iniciarSessaoOffline(usuario.id);
    guardarUsuarioDoLogin(usuario);
    registrarLoginDeCena();
    setUser(usuario);
    setStatus('authenticated');
  }, []);

  const loginWithPasskey = useCallback(async () => {
    const opcoes = await authApi.passkeyLoginOptions();
    const credencial = await obterAsserção(opcoes);
    const usuario = await authApi.passkeyLogin(credencial);
    iniciarSessaoOffline(usuario.id);
    guardarUsuarioDoLogin(usuario);
    registrarLoginDeCena();
    setUser(usuario);
    setStatus('authenticated');
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    const usuario = await authApi.register(payload);
    iniciarSessaoOffline(usuario.id);
    guardarUsuarioDoLogin(usuario);
    registrarLoginDeCena();
    setUser(usuario);
    setStatus('authenticated');
  }, []);

  // Só vira "anônimo" com sucesso ou 401 (sessão já inválida). Em falha de rede ou 5xx a sessão continua
  // válida no servidor: o erro sobe para a tela mostrar o aviso e permitir tentar de novo.
  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch (erro) {
      if (erro instanceof ApiError && erro.status === 401) {
        apagarLeituraOffline();
        apagarRascunhosDoDiario();
        encerrarSessaoDeNotificacoes();
        setUser(null);
        setStatus('anonymous');
        return;
      }
      throw erro;
    }
    apagarLeituraOffline();
    // Sair de propósito apaga os rascunhos deste aparelho (sessão expirada sozinha não passa por aqui).
    apagarRascunhosDoDiario();
    encerrarSessaoDeNotificacoes();
    setUser(null);
    setStatus('anonymous');
  }, []);

  const changePassword = useCallback(async (payload: ChangePasswordPayload) => {
    await authApi.changePassword(payload);
  }, []);

  const updateUser = useCallback(async (payload: UpdateMePayload) => {
    setUser(await authApi.updateMe(payload));
  }, []);

  const refreshUser = useCallback(async () => {
    setUser(await authApi.me());
  }, []);

  const value = useMemo<AuthValue>(
    () => ({ status, user, retry, login, loginTwoFactor, loginWithPasskey, register, logout, changePassword, updateUser, refreshUser }),
    [status, user, retry, login, loginTwoFactor, loginWithPasskey, register, logout, changePassword, updateUser, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth precisa estar dentro de AuthProvider');
  return value;
}

/** Como useAuth, mas devolve null fora do AuthProvider (ex.: página de amostra). */
export function useAuthOpcional(): AuthValue | null {
  return useContext(AuthContext);
}
