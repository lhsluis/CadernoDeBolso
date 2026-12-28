import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { Aviso } from '../../components/ui/Aviso';
import { Botao } from '../../components/ui/Botao';
import { Campo } from '../../components/ui/Campo';
import { CampoSenha } from '../../components/ui/CampoSenha';
import { erroDoCampo, mensagemErro } from '../../lib/apiErrors';
import { formatInviteCode, lerConviteDoFragmento, normalizeInviteCode } from '../../lib/inviteCode';
import { validarSenha } from '../../lib/senha';
import { useAuth } from './AuthContext';
import { AuthLayout } from './AuthLayout';

type Campos = 'first_name' | 'last_name' | 'email' | 'password' | 'invite_code';
type Erros = Partial<Record<Campos, string>>;

/** Cadastro com convite. O código vem do fragmento #convite=CODIGO (não vai aos logs do servidor). */
export function CadastroPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [nome, setNome] = useState('');
  const [sobrenome, setSobrenome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [codigo, setCodigo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [erros, setErros] = useState<Erros>({});

  // Lê o convite do fragmento uma vez e limpa o fragmento da barra de endereço.
  useEffect(() => {
    const convite = lerConviteDoFragmento(window.location.hash);
    if (convite) setCodigo(convite);
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
  }, []);

  const enviar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const novos: Erros = {};
    if (nome.trim().length < 2) novos.first_name = 'Informe seu nome (mínimo de 2 letras).';
    if (!email.trim()) novos.email = 'Informe seu e-mail.';
    const motivoSenha = validarSenha(senha);
    if (motivoSenha) novos.password = motivoSenha;
    if (normalizeInviteCode(codigo).length !== 12) novos.invite_code = 'O código tem 12 letras e números.';
    setErros(novos);
    setErroGeral(null);
    if (Object.keys(novos).length > 0) return;

    setEnviando(true);
    try {
      await register({
        email: email.trim(),
        password: senha,
        invite_code: normalizeInviteCode(codigo),
        first_name: nome.trim(),
        last_name: sobrenome.trim() || undefined,
      });
      navigate('/', { replace: true });
    } catch (err) {
      setSenha('');
      const doCampo: Erros = {};
      (['email', 'password', 'invite_code', 'first_name', 'last_name'] as const).forEach((campo) => {
        const texto = erroDoCampo(err, campo);
        if (texto) doCampo[campo] = texto;
      });
      if (err instanceof ApiError && err.code === 'EMAIL_TAKEN') doCampo.email = 'Já existe uma conta com este e-mail.';
      if (err instanceof ApiError && (err.code === 'INVITE_INVALID' || err.code === 'INVITE_NOT_PENDING')) {
        doCampo.invite_code = mensagemErro(err);
      }
      setErros(doCampo);
      if (Object.keys(doCampo).length === 0) setErroGeral(mensagemErro(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <AuthLayout titulo="Criar conta" alta>
      <form className="formulario" onSubmit={(e) => void enviar(e)} noValidate>
        {erroGeral ? <Aviso tom="erro">{erroGeral}</Aviso> : null}
        <div className="grade-dois">
          <Campo
            rotulo="Nome"
            name="first_name"
            autoComplete="given-name"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            erro={erros.first_name}
          />
          <Campo
            rotulo="Sobrenome"
            dica="Opcional."
            name="last_name"
            autoComplete="family-name"
            value={sobrenome}
            onChange={(e) => setSobrenome(e.target.value)}
            erro={erros.last_name}
          />
        </div>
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
          erro={erros.email}
        />
        <CampoSenha
          rotulo="Senha"
          name="password"
          autoComplete="new-password"
          dica="Mínimo de 10 caracteres, com maiúscula, minúscula, número e símbolo."
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          erro={erros.password}
        />
        <Campo
          rotulo="Código de convite"
          name="invite_code"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="XXXX-XXXX-XXXX"
          maxLength={14}
          value={codigo}
          onChange={(e) => setCodigo(formatInviteCode(e.target.value))}
          erro={erros.invite_code}
        />
        <Botao type="submit" carregando={enviando} className="botao--largo">
          Criar meu caderno
        </Botao>
      </form>
      <p className="rodape-folha">
        Já tem conta? <Link to="/entrar">Entrar</Link>
      </p>
    </AuthLayout>
  );
}
