import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { Aviso } from '../../components/ui/Aviso';
import { Botao } from '../../components/ui/Botao';
import { Campo } from '../../components/ui/Campo';
import { CampoSenha } from '../../components/ui/CampoSenha';
import { erroDoCampo, mensagemErro } from '../../lib/apiErrors';
import { validarSenha } from '../../lib/senha';
import { useAuth } from '../auth/AuthContext';
import { LembretesAparelho } from '../lembretes/LembretesAparelho';
import { MinhaCidade } from './MinhaCidade';
import { NotasNoPerfil } from './NotasNoPerfil';
import { SegurancaConta } from './SegurancaConta';

type Mensagem = { tom: 'sucesso' | 'erro'; texto: string } | null;

const MENSAGEM_SAIR_FALHOU = 'Não consegui sair: o servidor não respondeu, então você continua conectado. Tente de novo.';

/** Perfil: nome, início da semana, cidade, troca de senha, segurança da conta e saída. */
export function PerfilPage() {
  const { user, updateUser, changePassword, logout } = useAuth();
  const navigate = useNavigate();

  const [nome, setNome] = useState(user?.first_name ?? '');
  const [sobrenome, setSobrenome] = useState(user?.last_name ?? '');
  const [inicioSemana, setInicioSemana] = useState(user?.week_start ?? 0);
  const [salvandoPerfil, setSalvandoPerfil] = useState(false);
  const [avisoPerfil, setAvisoPerfil] = useState<Mensagem>(null);
  const [errosPerfil, setErrosPerfil] = useState<{ first_name?: string }>({});

  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [trocandoSenha, setTrocandoSenha] = useState(false);
  const [avisoSenha, setAvisoSenha] = useState<Mensagem>(null);
  const [erroSair, setErroSair] = useState<string | null>(null);
  const [errosSenha, setErrosSenha] = useState<{ atual?: string; nova?: string; confirmacao?: string }>({});

  const salvarPerfil = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    setAvisoPerfil(null);
    if (nome.trim().length < 2) {
      setErrosPerfil({ first_name: 'Informe seu nome (mínimo de 2 letras).' });
      return;
    }
    setErrosPerfil({});
    setSalvandoPerfil(true);
    try {
      await updateUser({ first_name: nome.trim(), last_name: sobrenome.trim(), week_start: inicioSemana });
      setAvisoPerfil({ tom: 'sucesso', texto: 'Perfil salvo.' });
    } catch (err) {
      setAvisoPerfil({ tom: 'erro', texto: erroDoCampo(err, 'first_name') ?? mensagemErro(err) });
    } finally {
      setSalvandoPerfil(false);
    }
  };

  const trocarSenha = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    setAvisoSenha(null);
    const novos: typeof errosSenha = {};
    if (!atual) novos.atual = 'Informe a senha atual.';
    const motivo = validarSenha(nova);
    if (motivo) novos.nova = motivo;
    if (nova !== confirmacao) novos.confirmacao = 'As senhas não são iguais.';
    setErrosSenha(novos);
    if (Object.keys(novos).length > 0) return;

    setTrocandoSenha(true);
    try {
      await changePassword({ current_password: atual, new_password: nova });
      setAtual('');
      setNova('');
      setConfirmacao('');
      setAvisoSenha({ tom: 'sucesso', texto: 'Senha trocada.' });
    } catch (err) {
      const texto = err instanceof ApiError && err.code === 'WRONG_PASSWORD' ? 'A senha atual está incorreta.' : mensagemErro(err);
      setErrosSenha({ atual: err instanceof ApiError && err.code === 'WRONG_PASSWORD' ? texto : undefined, nova: erroDoCampo(err, 'new_password') });
      setAvisoSenha({ tom: 'erro', texto });
    } finally {
      setTrocandoSenha(false);
    }
  };

  const sair = async () => {
    setErroSair(null);
    try {
      await logout();
    } catch {
      setErroSair(MENSAGEM_SAIR_FALHOU);
      return;
    }
    navigate('/entrar', { replace: true });
  };

  return (
    <main className="pagina">
      <section className="papel folha" aria-labelledby="perfil-titulo">
        <h1 id="perfil-titulo" className="titulo-secao">
          Seu perfil
        </h1>
        <p className="texto-suave">{user?.email}</p>
        <form className="formulario" onSubmit={(e) => void salvarPerfil(e)} noValidate>
          {avisoPerfil ? <Aviso tom={avisoPerfil.tom === 'erro' ? 'erro' : 'sucesso'}>{avisoPerfil.texto}</Aviso> : null}
          <div className="grade-dois">
            <Campo rotulo="Nome" name="first_name" autoComplete="given-name" value={nome} onChange={(e) => setNome(e.target.value)} erro={errosPerfil.first_name} />
            <Campo rotulo="Sobrenome" name="last_name" autoComplete="family-name" value={sobrenome} onChange={(e) => setSobrenome(e.target.value)} />
          </div>
          <fieldset className="escolha">
            <legend className="campo__rotulo">A semana começa em</legend>
            <label className="escolha__opcao">
              <input type="radio" name="week_start" value={0} checked={inicioSemana === 0} onChange={() => setInicioSemana(0)} />
              Domingo
            </label>
            <label className="escolha__opcao">
              <input type="radio" name="week_start" value={1} checked={inicioSemana === 1} onChange={() => setInicioSemana(1)} />
              Segunda
            </label>
          </fieldset>
          <Botao type="submit" carregando={salvandoPerfil}>
            Salvar perfil
          </Botao>
        </form>
      </section>

      <MinhaCidade />

      <NotasNoPerfil />

      <section className="papel folha" aria-labelledby="senha-titulo">
        <h2 id="senha-titulo" className="titulo-secao titulo-secao--menor">
          Trocar senha
        </h2>
        <form className="formulario" onSubmit={(e) => void trocarSenha(e)} noValidate>
          {avisoSenha ? <Aviso tom={avisoSenha.tom === 'erro' ? 'erro' : 'sucesso'}>{avisoSenha.texto}</Aviso> : null}
          <CampoSenha rotulo="Senha atual" name="current_password" autoComplete="current-password" value={atual} onChange={(e) => setAtual(e.target.value)} erro={errosSenha.atual} />
          <CampoSenha
            rotulo="Nova senha"
            name="new_password"
            autoComplete="new-password"
            dica="Mínimo de 10 caracteres, com maiúscula, minúscula, número e símbolo."
            value={nova}
            onChange={(e) => setNova(e.target.value)}
            erro={errosSenha.nova}
          />
          <CampoSenha rotulo="Repita a nova senha" name="confirm_password" autoComplete="new-password" value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} erro={errosSenha.confirmacao} />
          <Botao type="submit" tom="papel" carregando={trocandoSenha}>
            Trocar senha
          </Botao>
        </form>
      </section>

      <SegurancaConta />

      <LembretesAparelho />

      <section className="papel folha" aria-labelledby="sair-titulo">
        <h2 id="sair-titulo" className="titulo-secao titulo-secao--menor">
          Sair
        </h2>
        <p className="texto-suave">Encerra a sessão neste aparelho.</p>
        {erroSair ? <Aviso tom="erro">{erroSair}</Aviso> : null}
        <Botao tom="papel" onClick={() => void sair()}>
          Sair do caderno
        </Botao>
      </section>
    </main>
  );
}
