import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { authApi } from '../../api/auth';
import { ApiError } from '../../api/client';
import { Aviso, type TomAviso } from '../../components/ui/Aviso';
import { Botao } from '../../components/ui/Botao';
import { Campo } from '../../components/ui/Campo';
import { CampoSenha } from '../../components/ui/CampoSenha';
import { mensagemErro } from '../../lib/apiErrors';
import { navegadorSuportaPasskeys } from '../../lib/webauthn';
import { useAuth } from './AuthContext';
import { AuthLayout } from './AuthLayout';

type Etapa = 'senha' | 'codigo';

interface Mensagem {
  tom: TomAviso;
  texto: string;
}

/** Entrar no caderno. Com 2FA, a segunda etapa aparece na mesma tela. Após o login volta para a origem (state.from) ou para o início. */
export function EntradaPage() {
  const { login, loginTwoFactor, loginWithPasskey } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const origem = (location.state as { from?: string } | null)?.from ?? '/';

  const [etapa, setEtapa] = useState<Etapa>('senha');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [errosCampo, setErrosCampo] = useState<{ email?: string; senha?: string }>({});

  const [codigo, setCodigo] = useState('');
  const [modoRecuperacao, setModoRecuperacao] = useState(false);
  const [erroCodigo, setErroCodigo] = useState<string | null>(null);

  // "Esqueceu a senha?" só explica quem ajuda: não chama a API nem revela se a conta existe.
  const [ajudaSenha, setAjudaSenha] = useState(false);

  const [passkeyDisponivel, setPasskeyDisponivel] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [avisoPasskey, setAvisoPasskey] = useState<Mensagem | null>(null);

  // Só oferece passkey se o servidor tiver RP configurado e o navegador suportar WebAuthn.
  useEffect(() => {
    if (!navegadorSuportaPasskeys()) return;
    let ativo = true;
    authApi.capabilities().then(
      (caps) => {
        if (ativo) setPasskeyDisponivel(caps.passkeys);
      },
      () => {
        // Sem a consulta, o botão simplesmente não aparece.
      },
    );
    return () => {
      ativo = false;
    };
  }, []);

  const enviarSenha = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const novosErros: { email?: string; senha?: string } = {};
    if (!email.trim()) novosErros.email = 'Informe seu e-mail.';
    if (!senha) novosErros.senha = 'Informe sua senha.';
    setErrosCampo(novosErros);
    setErro(null);
    if (Object.keys(novosErros).length > 0) return;

    setEnviando(true);
    try {
      const resultado = await login({ email: email.trim(), password: senha });
      if (resultado === 'two_factor') {
        // Senha certa, mas a sessão ainda não abriu: segunda etapa na mesma tela.
        setSenha('');
        setCodigo('');
        setErroCodigo(null);
        setModoRecuperacao(false);
        setEtapa('codigo');
        return;
      }
      navigate(origem, { replace: true });
    } catch (err) {
      setSenha('');
      setErro(err instanceof ApiError && err.status === 401 ? 'E-mail ou senha incorretos.' : mensagemErro(err));
    } finally {
      setEnviando(false);
    }
  };

  const voltarParaSenha = (mensagem: string | null) => {
    setEtapa('senha');
    setSenha('');
    setCodigo('');
    setErroCodigo(null);
    setModoRecuperacao(false);
    setErro(mensagem);
  };

  const alternarModo = () => {
    setModoRecuperacao((atual) => !atual);
    setCodigo('');
    setErroCodigo(null);
  };

  const enviarCodigo = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const valor = codigo.trim();
    if (!valor) {
      setErroCodigo(modoRecuperacao ? 'Informe um código de recuperação.' : 'Informe os 6 dígitos do app.');
      return;
    }
    if (!modoRecuperacao && !/^\d{6}$/.test(valor)) {
      setErroCodigo('O código do app tem 6 dígitos.');
      return;
    }
    setErroCodigo(null);
    setErro(null);
    setEnviando(true);
    try {
      await loginTwoFactor(modoRecuperacao ? { recovery_code: valor } : { code: valor });
      navigate(origem, { replace: true });
    } catch (err) {
      // Desafio vencido: a senha precisa ser digitada de novo, com a explicação na tela de senha.
      if (err instanceof ApiError && err.code === 'TWO_FACTOR_PENDING_EXPIRED') {
        voltarParaSenha(mensagemErro(err));
        return;
      }
      // Erro da API vai para o aviso no topo, que é anunciado na hora.
      setCodigo('');
      setErro(mensagemErro(err));
    } finally {
      setEnviando(false);
    }
  };

  const entrarComPasskey = async () => {
    setAvisoPasskey(null);
    setPasskeyBusy(true);
    try {
      await loginWithPasskey();
      navigate(origem, { replace: true });
    } catch (err) {
      // Cancelar no aparelho não é erro: só explica que a senha continua disponível.
      if (err instanceof Error && err.name === 'NotAllowedError') {
        setAvisoPasskey({ tom: 'info', texto: 'Entrada por digital ou rosto cancelada. Você pode entrar com a senha.' });
      } else if (err instanceof ApiError && err.code.startsWith('PASSKEY_')) {
        setAvisoPasskey({ tom: 'erro', texto: mensagemErro(err) });
      } else if (err instanceof ApiError && err.status === 401) {
        setAvisoPasskey({ tom: 'erro', texto: 'Não reconhecemos esta passkey. Entre com a senha.' });
      } else {
        setAvisoPasskey({ tom: 'erro', texto: 'Não conseguimos entrar com a digital ou o rosto. Tente de novo ou use a senha.' });
      }
    } finally {
      setPasskeyBusy(false);
    }
  };

  if (etapa === 'codigo') {
    return (
      <AuthLayout titulo="Verificação em duas etapas">
        <form className="formulario" onSubmit={(e) => void enviarCodigo(e)} noValidate>
          {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
          <p className="texto-suave">
            {modoRecuperacao
              ? 'Digite um dos códigos de recuperação que você guardou. Cada código vale uma vez.'
              : 'Digite o código de 6 dígitos do seu app de autenticação.'}
          </p>
          <Campo
            key={modoRecuperacao ? 'recuperacao' : 'app'}
            rotulo={modoRecuperacao ? 'Código de recuperação' : 'Código de 6 dígitos'}
            name={modoRecuperacao ? 'recovery-code' : 'one-time-code'}
            autoComplete={modoRecuperacao ? 'off' : 'one-time-code'}
            inputMode={modoRecuperacao ? 'text' : 'numeric'}
            maxLength={modoRecuperacao ? undefined : 6}
            autoCapitalize="none"
            spellCheck={false}
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            erro={erroCodigo ?? undefined}
            autoFocus
          />
          <Botao type="submit" carregando={enviando} className="botao--largo">
            Confirmar
          </Botao>
          <Botao tom="papel" onClick={alternarModo} disabled={enviando}>
            {modoRecuperacao ? 'Usar código do app' : 'Usar código de recuperação'}
          </Botao>
          <Botao tom="papel" onClick={() => voltarParaSenha(null)} disabled={enviando}>
            Voltar para a senha
          </Botao>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout titulo="Entrar">
      <form className="formulario" onSubmit={(e) => void enviarSenha(e)} noValidate>
        {erro ? <Aviso tom="erro">{erro}</Aviso> : null}
        <Campo
          rotulo="E-mail"
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          erro={errosCampo.email}
        />
        <CampoSenha
          rotulo="Senha"
          name="password"
          autoComplete="current-password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          erro={errosCampo.senha}
        />
        <Botao type="submit" carregando={enviando} className="botao--largo">
          Entrar
        </Botao>
      </form>
      <button
        type="button"
        className="link-texto"
        aria-expanded={ajudaSenha}
        aria-controls="ajuda-senha"
        onClick={() => setAjudaSenha((aberto) => !aberto)}
      >
        Esqueceu a senha?
      </button>
      {ajudaSenha ? (
        <p id="ajuda-senha" className="recuperacao-senha">
          Para redefinir sua senha, fale com quem administra o seu caderno. Essa pessoa pode enviar um link de
          redefinição para você. O link vale por 24 horas e serve uma vez: ao abri-lo, você escolhe uma senha nova.
        </p>
      ) : null}
      {passkeyDisponivel ? (
        <div className="formulario entrada__passkey">
          {avisoPasskey ? <Aviso tom={avisoPasskey.tom}>{avisoPasskey.texto}</Aviso> : null}
          <Botao tom="papel" onClick={() => void entrarComPasskey()} carregando={passkeyBusy} disabled={enviando} className="botao--largo">
            Entrar com digital ou rosto
          </Botao>
        </div>
      ) : null}
      <p className="rodape-folha">
        Ainda não tem conta? <Link to="/cadastro">Use seu convite</Link>
      </p>
    </AuthLayout>
  );
}
