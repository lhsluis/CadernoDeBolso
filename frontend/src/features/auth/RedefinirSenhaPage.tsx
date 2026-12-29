import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { authApi } from '../../api/auth';
import { Aviso } from '../../components/ui/Aviso';
import { Botao } from '../../components/ui/Botao';
import { CampoSenha } from '../../components/ui/CampoSenha';
import { erroDoCampo, mensagemErro } from '../../lib/apiErrors';
import { lerTokenDoFragmento } from '../../lib/linkRedefinicao';
import { validarSenha } from '../../lib/senha';
import { AuthLayout } from './AuthLayout';

const MENSAGEM_LINK_INVALIDO = 'Este link não vale mais. Peça outro a quem administra o caderno.';

interface Erros {
  nova?: string;
  repetir?: string;
}

/**
 * Página pública: a pessoa abre o link do administrador e escolhe a senha nova.
 * O token vem do fragmento, fica só na memória e some da barra de endereço. Não abre sessão.
 * Usa location.assign para a entrada: assim o estado de login de outra conta aberta não atrapalha.
 */
export function RedefinirSenhaPage() {
  const [token, setToken] = useState<string | null>(() => lerTokenDoFragmento(window.location.hash));
  const [nova, setNova] = useState('');
  const [repetir, setRepetir] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erros, setErros] = useState<Erros>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [linkInvalido, setLinkInvalido] = useState(false);
  const [concluido, setConcluido] = useState(false);

  useEffect(() => {
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
  }, []);

  const irParaEntrada = () => window.location.assign('/entrar');

  const enviar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (!token) return;
    const novos: Erros = {};
    const motivo = validarSenha(nova);
    if (motivo) novos.nova = motivo;
    if (repetir !== nova) novos.repetir = 'As senhas não são iguais.';
    setErros(novos);
    setErroGeral(null);
    if (Object.keys(novos).length > 0) return;

    setEnviando(true);
    try {
      await authApi.usarLinkRedefinicao({ token, new_password: nova });
      setToken(null);
      setNova('');
      setRepetir('');
      setConcluido(true);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'RESET_LINK_INVALID') {
        setToken(null);
        setNova('');
        setRepetir('');
        setLinkInvalido(true);
        return;
      }
      const doCampo = erroDoCampo(err, 'new_password');
      if (doCampo) setErros({ nova: doCampo });
      else setErroGeral(mensagemErro(err));
    } finally {
      setEnviando(false);
    }
  };

  if (concluido) {
    return (
      <AuthLayout titulo="Senha trocada">
        <p className="texto-suave">Agora entre com a senha nova.</p>
        <Botao type="button" className="botao--largo" onClick={irParaEntrada}>
          Entrar
        </Botao>
      </AuthLayout>
    );
  }

  if (!token || linkInvalido) {
    return (
      <AuthLayout titulo="Este link não vale mais">
        <Aviso tom="erro">{MENSAGEM_LINK_INVALIDO}</Aviso>
        <Botao type="button" tom="papel" className="botao--largo" onClick={irParaEntrada}>
          Ir para a entrada
        </Botao>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout titulo="Escolha uma senha nova" alta>
      <form className="formulario" onSubmit={(e) => void enviar(e)} noValidate>
        {erroGeral ? <Aviso tom="erro">{erroGeral}</Aviso> : null}
        <p className="texto-suave">
          Ao salvar, os aparelhos conectados à conta saem. Entre depois com a senha nova.
        </p>
        <CampoSenha
          rotulo="Senha nova"
          name="new-password"
          autoComplete="new-password"
          dica="Mínimo de 10 caracteres, com maiúscula, minúscula, número e símbolo."
          value={nova}
          onChange={(e) => setNova(e.target.value)}
          erro={erros.nova}
        />
        <CampoSenha
          rotulo="Repita a senha nova"
          name="new-password-confirm"
          autoComplete="new-password"
          value={repetir}
          onChange={(e) => setRepetir(e.target.value)}
          erro={erros.repetir}
        />
        <Botao type="submit" carregando={enviando} className="botao--largo">
          Salvar senha nova
        </Botao>
      </form>
    </AuthLayout>
  );
}
