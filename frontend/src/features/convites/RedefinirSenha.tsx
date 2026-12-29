import { useEffect, useId, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import type { LinkRedefinicao } from '../../api/types';
import { usersApi } from '../../api/users';
import { Aviso } from '../../components/ui/Aviso';
import { Botao } from '../../components/ui/Botao';
import { Campo } from '../../components/ui/Campo';
import { CampoSenha } from '../../components/ui/CampoSenha';
import { Dialogo } from '../../components/ui/Dialogo';
import { mensagemErro } from '../../lib/apiErrors';
import { copiarTexto } from '../../lib/clipboard';
import { linkDeRedefinicao } from '../../lib/linkRedefinicao';

const TEMPO_DE_COPIA_MS = 2000;
const EMAIL_VALIDO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function dataHoraCurta(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return '';
  return data.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/**
 * Admin gera um link de redefinição para um usuário, pelo e-mail. Pede a senha do próprio admin num diálogo.
 * O link fica só no estado deste componente: some ao concluir ou ao sair da tela.
 */
export function RedefinirSenha() {
  const idFormDialogo = useId();
  const [email, setEmail] = useState('');
  const [erroEmail, setErroEmail] = useState<string | undefined>(undefined);
  const [emailAlvo, setEmailAlvo] = useState('');
  const [aberto, setAberto] = useState(false);
  const [senhaAdmin, setSenhaAdmin] = useState('');
  const [erroDialogo, setErroDialogo] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<LinkRedefinicao | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [erroCopia, setErroCopia] = useState<string | null>(null);

  useEffect(() => {
    if (!copiado) return;
    const timer = window.setTimeout(() => setCopiado(false), TEMPO_DE_COPIA_MS);
    return () => window.clearTimeout(timer);
  }, [copiado]);

  const pedirConfirmacao = () => {
    const alvo = email.trim();
    if (!EMAIL_VALIDO.test(alvo)) {
      setErroEmail('Informe um e-mail válido.');
      return;
    }
    setErroEmail(undefined);
    setEmailAlvo(alvo);
    setSenhaAdmin('');
    setErroDialogo(null);
    setAberto(true);
  };

  const fecharDialogo = () => {
    if (enviando) return;
    setAberto(false);
    setSenhaAdmin('');
    setErroDialogo(null);
  };

  const confirmar = async () => {
    if (senhaAdmin === '') {
      setErroDialogo('Digite a sua senha.');
      return;
    }
    setEnviando(true);
    setErroDialogo(null);
    try {
      const link = await usersApi.gerarLinkRedefinicao({ email: emailAlvo, admin_password: senhaAdmin });
      setSenhaAdmin('');
      setAberto(false);
      setEmail('');
      setCopiado(false);
      setErroCopia(null);
      setResultado(link);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'WRONG_PASSWORD') {
        setErroDialogo('Sua senha está incorreta. Confira e tente de novo.');
      } else if (err instanceof ApiError && err.code === 'NOT_FOUND') {
        setSenhaAdmin('');
        setAberto(false);
        setErroEmail(err.message || 'Não há conta com esse e-mail.');
      } else if (err instanceof ApiError && err.code === 'VALIDATION_ERROR' && err.fields.email) {
        setSenhaAdmin('');
        setAberto(false);
        setErroEmail(err.fields.email);
      } else {
        setErroDialogo(mensagemErro(err));
      }
    } finally {
      setEnviando(false);
    }
  };

  const copiar = async () => {
    if (!resultado) return;
    if (await copiarTexto(linkDeRedefinicao(resultado.token))) {
      setErroCopia(null);
      setCopiado(true);
    } else {
      setErroCopia('Não consegui copiar. Selecione o link e copie manualmente.');
    }
  };

  const concluir = () => {
    setResultado(null);
    setCopiado(false);
    setErroCopia(null);
  };

  return (
    <section className="papel folha" aria-labelledby="redefinir-senha-titulo">
      <h2 id="redefinir-senha-titulo" className="titulo-secao titulo-secao--menor">
        Redefinir senha de um usuário
      </h2>
      <p className="texto-suave">
        A pessoa recebe um link que vale 24 horas e serve uma vez. A senha atual continua valendo até ela usar o link.
      </p>

      <form
        className="linha-acoes"
        noValidate
        onSubmit={(evento: FormEvent) => {
          evento.preventDefault();
          pedirConfirmacao();
        }}
      >
        <Campo
          rotulo="E-mail do usuário"
          type="email"
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="none"
          value={email}
          erro={erroEmail}
          onChange={(evento) => {
            setEmail(evento.target.value);
            setErroEmail(undefined);
          }}
        />
        <Botao type="submit">Gerar link</Botao>
      </form>

      {resultado ? (
        <div className="convite-novo" aria-live="polite">
          <p className="texto-suave">Link para {resultado.email}</p>
          <p className="convite-novo__codigo convite-novo__codigo--link">{linkDeRedefinicao(resultado.token)}</p>
          {erroCopia ? <Aviso tom="erro">{erroCopia}</Aviso> : null}
          <div className="linha-acoes">
            <Botao tom="papel" onClick={() => void copiar()}>
              {copiado ? 'Link copiado' : 'Copiar link'}
            </Botao>
            <Botao onClick={concluir}>Concluir</Botao>
          </div>
          <p className="texto-suave">
            Vale até {dataHoraCurta(resultado.expires_at)}. Envie só para essa pessoa: quem tiver o link pode trocar a senha dela.
          </p>
        </div>
      ) : null}

      <Dialogo
        aberto={aberto}
        titulo="Gerar o link de redefinição"
        onFechar={fecharDialogo}
        acoes={
          <>
            <Botao tom="papel" onClick={fecharDialogo} disabled={enviando}>
              Cancelar
            </Botao>
            <Botao type="submit" form={idFormDialogo} carregando={enviando}>
              Gerar link
            </Botao>
          </>
        }
      >
        <form
          id={idFormDialogo}
          noValidate
          onSubmit={(evento: FormEvent) => {
            evento.preventDefault();
            void confirmar();
          }}
        >
          <p>
            O link será para <strong>{emailAlvo}</strong>. A senha dela continua a mesma até ela usar o link.
          </p>
          <CampoSenha
            rotulo="Sua senha"
            value={senhaAdmin}
            erro={erroDialogo ?? undefined}
            onChange={(evento) => {
              setSenhaAdmin(evento.target.value);
              setErroDialogo(null);
            }}
          />
        </form>
      </Dialogo>
    </section>
  );
}
