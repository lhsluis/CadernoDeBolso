import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { Aviso } from '../../components/ui/Aviso';
import { Botao } from '../../components/ui/Botao';
import { CampoSenha } from '../../components/ui/CampoSenha';
import { erroDoCampo, mensagemErro } from '../../lib/apiErrors';
import { validarSenha } from '../../lib/senha';
import { useAuth } from './AuthContext';
import { AuthLayout } from './AuthLayout';

interface Erros {
  atual?: string;
  nova?: string;
  repetir?: string;
}

/**
 * Troca obrigatória depois de uma redefinição pelo administrador. A API já recusa o resto até a troca;
 * esta tela só leva a pessoa até lá. Ao concluir, segue para o caderno.
 */
export function TrocarSenhaPage() {
  const { changePassword, logout, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [repetir, setRepetir] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [saindo, setSaindo] = useState(false);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [erros, setErros] = useState<Erros>({});

  const enviar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const novos: Erros = {};
    if (!atual) novos.atual = 'Informe a senha temporária que você recebeu.';
    const motivo = validarSenha(nova);
    if (motivo) novos.nova = motivo;
    else if (nova === atual) novos.nova = 'A nova senha não pode ser igual à temporária.';
    if (repetir !== nova) novos.repetir = 'As senhas não são iguais.';
    setErros(novos);
    setErroGeral(null);
    if (Object.keys(novos).length > 0) return;

    setEnviando(true);
    try {
      await changePassword({ current_password: atual, new_password: nova });
      await refreshUser();
      navigate('/', { replace: true });
    } catch (err) {
      const doCampo: Erros = {};
      const erroNova = erroDoCampo(err, 'new_password');
      if (erroNova) doCampo.nova = erroNova;
      if (err instanceof ApiError && err.code === 'WRONG_PASSWORD') {
        doCampo.atual = mensagemErro(err);
        setAtual('');
      }
      setErros(doCampo);
      if (Object.keys(doCampo).length === 0) setErroGeral(mensagemErro(err));
    } finally {
      setEnviando(false);
    }
  };

  const sair = async () => {
    setSaindo(true);
    setErroGeral(null);
    try {
      await logout();
      navigate('/entrar', { replace: true });
    } catch (err) {
      setErroGeral(mensagemErro(err));
    } finally {
      setSaindo(false);
    }
  };

  return (
    <AuthLayout titulo="Escolha uma senha nova" alta>
      <form className="formulario" onSubmit={(e) => void enviar(e)} noValidate>
        {erroGeral ? <Aviso tom="erro">{erroGeral}</Aviso> : null}
        <p className="texto-suave">
          Sua senha foi redefinida pelo administrador. Digite a senha temporária e escolha uma senha nova para continuar.
          A senha nova não pode ser igual à temporária.
        </p>
        <CampoSenha
          rotulo="Senha temporária"
          name="current-password"
          autoComplete="current-password"
          value={atual}
          onChange={(e) => setAtual(e.target.value)}
          erro={erros.atual}
        />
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
        <Botao type="submit" carregando={enviando} disabled={saindo} className="botao--largo">
          Salvar e abrir o caderno
        </Botao>
        <Botao tom="papel" onClick={() => void sair()} carregando={saindo} disabled={enviando}>
          Sair
        </Botao>
      </form>
    </AuthLayout>
  );
}
